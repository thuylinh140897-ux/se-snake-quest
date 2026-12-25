// Phát nhạc nền, nhạc hiệu và hiệu ứng theo danh mục ở sounds.ts.
// Có file thì phát file; chưa có hoặc file hỏng thì tự tổng hợp bằng Web Audio.
import "./audio.css";
import {
  sounds,
  type EffectId,
  type LoopId,
  type Phrase,
  type SoundId,
  type ThemeId,
  type Track,
} from "./sounds.ts";

type Settings = {
  music: boolean;
  fx: boolean;
  musicVolume: number;
  fxVolume: number;
};
const place =
  { "/host": "host", "/display": "display", "/play": "play", "/bank": "bank" }[
    location.pathname
  ] ?? "home";
const teacher = place === "host" || place === "bank";
// Only one device should lead the room; pupils and the projector can opt in.
const loud = teacher || place === "home";
const storageKey = "se-sound-" + place;
const settings: Settings = {
  music: loud,
  fx: loud,
  musicVolume: 40,
  fxVolume: 65,
};
try {
  const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");
  for (const name of ["music", "fx"] as const)
    if (typeof saved[name] === "boolean") settings[name] = saved[name];
  for (const name of ["musicVolume", "fxVolume"] as const)
    if (Number.isFinite(saved[name]))
      settings[name] = Math.min(100, Math.max(0, saved[name]));
} catch {
  // Storage may be blocked; defaults still work.
}

/** File thật trong client/sounds, theo tên không kèm đuôi; thư mục trống vẫn chạy bình thường. */
const files: Record<string, string> = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>("./sounds/*.{mp3,ogg,m4a,wav}", {
      eager: true,
      query: "?url",
      import: "default",
    }),
  ).map(([name, url]) => [name.split("/").at(-1)!.split(".")[0], url]),
);

const semitones: Record<string, number> = {
  C: 0,
  "C#": 1,
  D: 2,
  "D#": 3,
  E: 4,
  F: 5,
  "F#": 6,
  G: 7,
  "G#": 8,
  A: 9,
  "A#": 10,
  B: 11,
};
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
const midi = (note: string) =>
  12 * (Number(note.at(-1)) + 1) + semitones[note.slice(0, -1)];
function chord(name: string) {
  const minor = name.endsWith("m");
  const root = semitones[minor ? name.slice(0, -1) : name];
  return [root, root + (minor ? 3 : 4), root + 7];
}

let ctx: AudioContext | undefined,
  musicBus: GainNode,
  fxBus: GainNode,
  noise: AudioBuffer;
let wanted: LoopId | undefined;
type Loop = {
  id: LoopId;
  out: GainNode;
  /** Bản tạm đang chạy theo từng bước; file thật chạy bằng `source`. */
  track?: Track;
  source?: AudioBufferSourceNode;
  step: number;
  next: number;
};
let playing: Loop | undefined;
/** Nhạc hiệu đang vang: nhạc nền chờ cho đến khi hết. */
let theme: { id: ThemeId; out: GainNode; until: number } | undefined;
let ducked = false;
/** Khi đổi trạng thái, nhạc nền mới chờ một nhịp để nhường nhạc hiệu (nếu có). */
let holdUntil = 0;

/** Âm thanh thực sự dùng được: có file, có bản tạm, hoặc bản thay thế. */
function resolve(id: SoundId): SoundId | undefined {
  for (let at: SoundId | undefined = id, i = 0; at && i < 4; i++) {
    if (files[sounds[at].file] || sounds[at].temp) return at;
    at = sounds[at].fallback;
  }
  return undefined;
}
// Chỉ tải mỗi file một lần. Nhạc nền giải mã khi cần rồi thả ra vì tốn bộ nhớ.
const bytes = new Map<string, Promise<ArrayBuffer>>(),
  decoded = new Map<SoundId, Promise<AudioBuffer | undefined>>();
function load(id: SoundId): Promise<AudioBuffer | undefined> {
  const url = files[sounds[id].file];
  if (!url || !ctx) return Promise.resolve(undefined);
  const ready = decoded.get(id);
  if (ready) return ready;
  let raw = bytes.get(url);
  if (!raw) {
    raw = fetch(url).then((res) => {
      if (!res.ok) throw Error(url + " " + res.status);
      return res.arrayBuffer();
    });
    bytes.set(url, raw);
  }
  const buffer = raw
    .then((data) => ctx!.decodeAudioData(data.slice(0)))
    .catch(() => {
      // File lỗi hoặc mất mạng: dùng bản tạm, không làm gián đoạn game.
      console.warn("Không phát được file âm thanh: " + sounds[id].file);
      delete files[sounds[id].file];
      return undefined;
    });
  if (sounds[id].mode === "once") decoded.set(id, buffer);
  return buffer;
}
/** Báo âm thanh vừa phát, để theo dõi và kiểm thử. */
const announce = (id: SoundId) =>
  window.dispatchEvent(new CustomEvent("se:sound", { detail: id }));
const curve = (volume: number) => volume ** 1.5;
/** Nối một file đã giải mã vào `out`. */
function start(buffer: AudioBuffer, out: AudioNode, at: number, loop = false) {
  const source = ctx!.createBufferSource();
  source.buffer = buffer;
  source.loop = loop;
  source.connect(out);
  source.start(at);
  return source;
}

function tone(
  out: AudioNode,
  at: number,
  frequency: number,
  length: number,
  level: number,
  wave: OscillatorType = "triangle",
  slideTo?: number,
  cutoff?: number,
) {
  const osc = ctx!.createOscillator(),
    gain = ctx!.createGain();
  osc.type = wave;
  osc.frequency.setValueAtTime(frequency, at);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, at + length);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(level, at + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  if (cutoff) {
    const filter = ctx!.createBiquadFilter();
    filter.frequency.value = cutoff;
    osc.connect(filter).connect(gain);
  } else osc.connect(gain);
  gain.connect(out);
  osc.start(at);
  osc.stop(at + length + 0.03);
}
function hiss(
  out: AudioNode,
  at: number,
  length: number,
  level: number,
  type: BiquadFilterType,
  frequency: number,
) {
  const source = ctx!.createBufferSource(),
    filter = ctx!.createBiquadFilter(),
    gain = ctx!.createGain();
  source.buffer = noise;
  filter.type = type;
  filter.frequency.value = frequency;
  gain.gain.setValueAtTime(level, at);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  source.connect(filter).connect(gain).connect(out);
  source.start(at, Math.random() * 0.5, length + 0.02);
}

function playStep(track: Track, step: number, at: number, out: AudioNode) {
  const bar = Math.floor(step / 16) % track.chords.length,
    beat = step % 16,
    unit = 15 / track.bpm,
    heavy = !!track.heavy;
  const notes = chord(track.chords[bar]);
  if (beat % 2 === 0) {
    const note = track.lead[bar].split(" ")[beat / 2];
    if (note !== ".")
      tone(
        out,
        at,
        hz(midi(note)),
        unit * track.leadLength,
        track.leadLevel,
        track.leadWave,
        undefined,
        heavy ? 2400 : undefined,
      );
  }
  if (track.bass.includes(beat))
    tone(
      out,
      at,
      hz(36 + notes[0]),
      unit * (heavy ? 1.8 : 3.5),
      heavy ? 0.24 : 0.28,
      heavy ? "sawtooth" : "triangle",
      undefined,
      heavy ? 620 : undefined,
    );
  if (track.arp.includes(beat))
    tone(
      out,
      at,
      hz(60 + notes[(beat >> 1) % 3]),
      unit * 2,
      track.arpLevel ?? 0.06,
    );
  if (beat === 0)
    for (const note of notes)
      tone(out, at, hz(48 + note), unit * 15, 0.045, "sine");
  if (track.kick.includes(beat))
    tone(out, at, 125, 0.16, heavy ? 0.5 : 0.28, "sine", 42);
  if (track.snare.includes(beat))
    hiss(out, at, 0.13, heavy ? 0.2 : 0.09, "bandpass", 1900);
  if (track.hat.includes(beat))
    hiss(out, at, 0.04, heavy ? 0.07 : 0.035, "highpass", 7000);
}
function playPhrase(
  { notes, wave, level, cutoff }: Phrase,
  out: AudioNode,
  at: number,
) {
  for (const [note, delay, length] of notes)
    tone(
      out,
      at + delay,
      hz(midi(note)),
      length,
      level,
      wave,
      undefined,
      cutoff,
    );
  return Math.max(...notes.map(([, delay, length]) => delay + length));
}

/** Tắt dần rồi giải phóng một nhánh âm thanh. */
function release(out: GainNode, source?: AudioScheduledSourceNode) {
  out.gain.cancelScheduledValues(ctx!.currentTime);
  out.gain.setTargetAtTime(0, ctx!.currentTime, 0.15);
  setTimeout(() => {
    source?.stop();
    out.disconnect();
  }, 1200);
}
function stopLoop() {
  if (!playing || !ctx) return;
  release(playing.out, playing.source);
  playing = undefined;
}
const loopGain = (id: LoopId) => curve(sounds[id].volume * (ducked ? 0.5 : 1));
function startLoop(id: LoopId) {
  const real = resolve(id);
  const out = ctx!.createGain();
  out.gain.setValueAtTime(0.0001, ctx!.currentTime);
  out.gain.linearRampToValueAtTime(loopGain(id), ctx!.currentTime + 0.5);
  out.connect(musicBus);
  const loop: Loop = { id, out, step: 0, next: ctx!.currentTime + 0.12 };
  playing = loop;
  announce(id);
  if (!real) return;
  const temp = sounds[real].temp,
    fallback = () => {
      if (temp && "track" in temp) loop.track = temp.track;
      loop.next = ctx!.currentTime + 0.05;
    };
  if (!files[sounds[real].file]) return fallback();
  void load(real).then((buffer) => {
    if (playing !== loop) return;
    if (buffer) loop.source = start(buffer, out, ctx!.currentTime, true);
    else fallback();
  });
}
function pump() {
  if (ctx?.state !== "running") return;
  if (theme && ctx.currentTime >= theme.until) {
    theme.out.disconnect();
    theme = undefined;
  }
  const next = settings.music && !theme ? wanted : undefined;
  if (playing && playing.id !== next) stopLoop();
  if (!next) return;
  if (!playing) {
    if (ctx.currentTime < holdUntil) return;
    startLoop(next);
  }
  const loop = playing!;
  if (!loop.track) return;
  // Hidden tabs run timers about once a second, so schedule further ahead.
  const until = ctx.currentTime + (document.hidden ? 1.6 : 0.3);
  if (loop.next < ctx.currentTime) loop.next = ctx.currentTime + 0.05;
  while (loop.next < until) {
    playStep(loop.track, loop.step++, loop.next, loop.out);
    loop.next += 15 / loop.track.bpm;
  }
}

function levels() {
  if (!ctx) return;
  musicBus.gain.setTargetAtTime(
    curve(settings.musicVolume / 100),
    ctx.currentTime,
    0.03,
  );
  fxBus.gain.setTargetAtTime(
    curve(settings.fxVolume / 100),
    ctx.currentTime,
    0.03,
  );
}
function unlock() {
  if (!settings.music && !settings.fx) return;
  if (!ctx) {
    if (!("AudioContext" in window)) return;
    ctx = new AudioContext();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.connect(ctx.destination);
    musicBus = ctx.createGain();
    fxBus = ctx.createGain();
    musicBus.gain.value = fxBus.gain.value = 0;
    musicBus.connect(limiter);
    fxBus.connect(limiter);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    levels();
    ctx.onstatechange = pump;
    setInterval(pump, 100);
    if (settings.fx)
      for (const id of Object.keys(sounds) as SoundId[])
        if (sounds[id].mode === "once") void load(id);
  }
  // Pupils' phones stay quiet when the page is in the background.
  if (ctx.state !== "running" && !(document.hidden && place === "play"))
    ctx.resume().catch(() => {});
}
const ready = () => settings.fx && ctx?.state === "running";

/** Nhạc nền cho trạng thái hiện tại; gọi lại cùng trạng thái không phát lại từ đầu. */
export function setMusic(id: LoopId) {
  if (wanted === id) return;
  wanted = id;
  ducked = false;
  holdUntil = ctx ? ctx.currentTime + 0.3 : 0;
  document.documentElement.dataset.music = id;
  // Nhạc hiệu của trạng thái trước không còn phù hợp.
  if (theme && ctx) {
    release(theme.out);
    theme = undefined;
  }
  pump();
}
/** Giảm nhẹ nhạc nền để nghe rõ tiếng đếm ngược. */
export function duck(on: boolean) {
  if (ducked === on) return;
  ducked = on;
  if (playing && ctx)
    playing.out.gain.setTargetAtTime(
      loopGain(playing.id),
      ctx.currentTime,
      0.1,
    );
}
/** Nhạc hiệu phát một lần rồi trả lại nhạc nền. Máy học sinh chỉ nghe khi tự bật nhạc. */
export function playTheme(id: ThemeId, delay = 0) {
  const real = resolve(id),
    bus = settings.music
      ? musicBus
      : settings.fx && place !== "play"
        ? fxBus
        : undefined;
  if (!real || !bus || ctx?.state !== "running") return;
  if (theme) release(theme.out);
  stopLoop();
  const out = ctx.createGain();
  out.gain.value = curve(sounds[real].volume);
  out.connect(bus);
  const at = ctx.currentTime + delay + 0.05;
  const current = { id, out, until: at + 6 };
  theme = current;
  announce(id);
  const temp = sounds[real].temp;
  void load(real).then((buffer) => {
    if (theme !== current) return;
    if (buffer) {
      const from = Math.max(at, ctx!.currentTime);
      start(buffer, out, from);
      current.until = from + buffer.duration + 0.2;
    } else if (temp && "phrase" in temp)
      current.until = at + playPhrase(temp.phrase, out, at) + 0.25;
    else current.until = 0;
  });
}
const voices = new Map<EffectId, GainNode>();
/** Hiệu ứng ngắn. `amount` là số đốt hoặc số em gây sát thương. */
export function playEffect(id: EffectId, amount = 1, delay = 0) {
  const real = resolve(id);
  if (!real || !ready()) return;
  announce(id);
  const asked = ctx!.currentTime,
    temp = sounds[real].temp,
    out = ctx!.createGain();
  out.gain.value = curve(sounds[real].volume);
  out.connect(fxBus);
  voices.get(id)?.disconnect();
  voices.set(id, out);
  const synth = () => {
    if (temp && "phrase" in temp) playPhrase(temp.phrase, out, asked + delay);
    else if (temp && "effect" in temp)
      ({ grow, hit })[temp.effect](out, asked + delay, amount);
  };
  if (!files[sounds[real].file]) return synth();
  void load(real).then((buffer) => {
    if (voices.get(id) !== out) return;
    if (!buffer) synth();
    // Tải quá chậm thì bỏ qua, tránh kêu lệch với hình.
    else if (ctx!.currentTime - asked < 0.6)
      start(buffer, out, Math.max(asked + delay, ctx!.currentTime));
  });
}
export function stopEffect(id: EffectId) {
  voices.get(id)?.disconnect();
  voices.delete(id);
}
let clickedAt = 0;
function click() {
  const now = performance.now();
  if (!ready() || now - clickedAt < 70) return;
  clickedAt = now;
  const at = ctx!.currentTime;
  tone(fxBus, at, 1250, 0.05, 0.3, "triangle", 620);
  hiss(fxBus, at, 0.018, 0.2, "highpass", 3500);
}
/** A rising "pop" for each new segment, up to four. */
function grow(out: AudioNode, at: number, segments: number) {
  const scale = [0, 4, 7, 12, 16];
  for (let i = 0; i < Math.min(4, Math.max(1, segments)); i++) {
    const pitch = hz(72 + scale[i]);
    tone(out, at + i * 0.085, pitch * 0.75, 0.17, 0.38, "triangle", pitch);
  }
}
/** The Boss lost HP: one thud per attacker, up to three. */
function hit(out: AudioNode, at: number, attackers: number) {
  for (let i = 0; i < Math.min(3, attackers); i++) {
    const t = at + i * 0.13;
    tone(out, t, 210 - i * 25, 0.3, 0.75, "sine", 45);
    tone(out, t, 520, 0.16, 0.2, "sawtooth", 90, 1500);
    hiss(out, t, 0.16, 0.45, "bandpass", 900);
  }
}

const panel = document.createElement("details");
panel.className = "sound";
panel.innerHTML = `<summary></summary><div>
<label><input type="checkbox" name="music">Nhạc nền</label><input type="range" name="musicVolume" min="0" max="100" step="5" aria-label="Âm lượng nhạc nền">
<label><input type="checkbox" name="fx">Hiệu ứng</label><input type="range" name="fxVolume" min="0" max="100" step="5" aria-label="Âm lượng hiệu ứng">
</div>`;
document.querySelector("header")?.append(panel);
const field = (name: string) =>
  panel.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
function showPanel() {
  panel.querySelector("summary")!.textContent =
    settings.music || settings.fx ? "🔊 Âm thanh" : "🔇 Bật âm thanh";
  for (const name of ["music", "fx"] as const) {
    field(name).checked = settings[name];
    field(name + "Volume").disabled = !settings[name];
    field(name + "Volume").value = String(
      settings[(name + "Volume") as "musicVolume" | "fxVolume"],
    );
  }
}
panel.oninput = (event) => {
  const input = event.target as HTMLInputElement;
  if (input.name === "music" || input.name === "fx")
    settings[input.name] = input.checked;
  else if (input.name === "musicVolume" || input.name === "fxVolume")
    settings[input.name] = input.valueAsNumber;
  try {
    localStorage.setItem(storageKey, JSON.stringify(settings));
  } catch {
    // The choice still applies until the page is closed.
  }
  showPanel();
  unlock();
  levels();
  pump();
  if (input.name === "fx" || input.name === "fxVolume") click();
};
showPanel();

// Browsers only allow sound after the user has interacted with the page.
for (const type of ["pointerup", "keydown", "click"])
  document.addEventListener(type, unlock, { capture: true, passive: true });
document.addEventListener(
  "click",
  (event) => {
    const target = event.target as Element;
    if (!panel.contains(target)) panel.open = false;
    if (
      teacher &&
      target.closest?.("button,summary,a,label,select,input:not([type=range])")
    )
      click();
  },
  { capture: true },
);
document.addEventListener("visibilitychange", () => {
  if (place !== "play" || !ctx) return;
  if (document.hidden) ctx.suspend().catch(() => {});
  else unlock();
});
