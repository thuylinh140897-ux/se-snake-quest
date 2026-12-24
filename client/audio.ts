// Music and effects are synthesised with Web Audio: no sound files, no licences.
import "./audio.css";

export type Scene = "home" | "station" | "boss";
type Settings = {
  music: boolean;
  fx: boolean;
  musicVolume: number;
  fxVolume: number;
};
type Track = {
  bpm: number;
  chords: string[];
  lead: string[];
  leadWave: OscillatorType;
  leadLevel: number;
  bass: number[];
  arp: number[];
  kick: number[];
  snare: number[];
  hat: number[];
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
  musicVolume: 45,
  fxVolume: 75,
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

const every = (step: number, from = 0) =>
  Array.from({ length: 16 }, (_, i) => i).filter((i) => i % step === from);
// One chord and eight eighth-notes of melody per bar; numbers are sixteenths.
const tracks: Record<Scene, Track> = {
  home: {
    bpm: 108,
    chords: ["C", "Am", "F", "G", "C", "Em", "F", "G"],
    lead: [
      "E5 . G5 . C6 . G5 .",
      "A5 . E5 . C5 . E5 .",
      "F5 . A5 . C6 . A5 .",
      "G5 . D5 . B4 . D5 .",
      "E5 G5 C6 . B5 . G5 .",
      "E5 . B5 . G5 . E5 .",
      "F5 . A5 G5 F5 . E5 .",
      "D5 . G5 . . . . .",
    ],
    leadWave: "triangle",
    leadLevel: 0.2,
    bass: [0, 6, 8, 14],
    arp: every(4, 2),
    kick: [0, 8],
    snare: [4, 12],
    hat: every(4, 2),
  },
  station: {
    bpm: 86,
    chords: ["Am", "F", "C", "G", "Am", "F", "Dm", "E"],
    lead: [
      "E5 . . . C5 . . .",
      "A4 . . C5 . . . .",
      "G4 . . . E5 . D5 .",
      "B4 . . . . . . .",
      "C5 . . . E5 . . .",
      "F5 . . E5 . . C5 .",
      "D5 . . . A4 . . .",
      "B4 . . . . . . .",
    ],
    leadWave: "sine",
    leadLevel: 0.17,
    bass: [0, 8],
    arp: every(2),
    kick: [0],
    snare: [],
    hat: [4, 12],
  },
  boss: {
    bpm: 148,
    chords: ["Em", "Em", "C", "D", "Em", "Em", "Am", "B"],
    lead: [
      "E5 . E5 G5 . E5 B5 .",
      "A5 G5 E5 . D5 . E5 .",
      "C5 . C5 E5 . G5 . E5",
      "F#5 . D5 . A5 . F#5 .",
      "E5 . E5 G5 . B5 E6 .",
      "D6 B5 G5 . E5 . G5 .",
      "A5 . C6 . A5 . E5 .",
      "D#5 . F#5 . B5 . . .",
    ],
    leadWave: "sawtooth",
    leadLevel: 0.1,
    bass: every(2),
    arp: [],
    kick: every(4),
    snare: [4, 12],
    hat: every(2),
  },
};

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
let scene: Scene | undefined;
let playing:
  { scene: Scene; step: number; next: number; out: GainNode } | undefined;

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

function playStep(name: Scene, step: number, at: number, out: AudioNode) {
  const track = tracks[name],
    bar = Math.floor(step / 16) % track.chords.length,
    beat = step % 16,
    unit = 15 / track.bpm;
  const notes = chord(track.chords[bar]);
  if (beat % 2 === 0) {
    const note = track.lead[bar].split(" ")[beat / 2];
    if (note !== ".")
      tone(
        out,
        at,
        hz(midi(note)),
        unit * (name === "station" ? 7 : 3),
        track.leadLevel,
        track.leadWave,
        undefined,
        name === "boss" ? 2400 : undefined,
      );
  }
  if (track.bass.includes(beat))
    tone(
      out,
      at,
      hz(36 + notes[0]),
      unit * (name === "boss" ? 1.8 : 3.5),
      name === "boss" ? 0.24 : 0.28,
      name === "boss" ? "sawtooth" : "triangle",
      undefined,
      name === "boss" ? 620 : undefined,
    );
  if (track.arp.includes(beat))
    tone(
      out,
      at,
      hz(60 + notes[(beat >> 1) % 3]),
      unit * 2,
      name === "home" ? 0.07 : 0.055,
    );
  if (beat === 0)
    for (const note of notes)
      tone(out, at, hz(48 + note), unit * 15, 0.045, "sine");
  if (track.kick.includes(beat))
    tone(out, at, 125, 0.16, name === "boss" ? 0.5 : 0.28, "sine", 42);
  if (track.snare.includes(beat))
    hiss(out, at, 0.13, name === "boss" ? 0.2 : 0.09, "bandpass", 1900);
  if (track.hat.includes(beat))
    hiss(out, at, 0.04, name === "boss" ? 0.07 : 0.035, "highpass", 7000);
}

function stopTrack() {
  if (!playing || !ctx) return;
  const { out } = playing;
  out.gain.cancelScheduledValues(ctx.currentTime);
  out.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
  setTimeout(() => out.disconnect(), 2500);
  playing = undefined;
}
function pump() {
  if (ctx?.state !== "running") return;
  const wanted = settings.music ? scene : undefined;
  if (playing && playing.scene !== wanted) stopTrack();
  if (!wanted) return;
  if (!playing) {
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, ctx.currentTime);
    out.gain.linearRampToValueAtTime(1, ctx.currentTime + 0.5);
    out.connect(musicBus);
    playing = { scene: wanted, step: 0, next: ctx.currentTime + 0.12, out };
  }
  // Hidden tabs run timers about once a second, so schedule further ahead.
  const until = ctx.currentTime + (document.hidden ? 1.6 : 0.3);
  if (playing.next < ctx.currentTime) playing.next = ctx.currentTime + 0.05;
  while (playing.next < until) {
    playStep(wanted, playing.step++, playing.next, playing.out);
    playing.next += 15 / tracks[wanted].bpm;
  }
}

function levels() {
  if (!ctx) return;
  musicBus.gain.setTargetAtTime(
    (settings.musicVolume / 100) ** 1.5,
    ctx.currentTime,
    0.03,
  );
  fxBus.gain.setTargetAtTime(
    (settings.fxVolume / 100) ** 1.5,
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
  }
  // Pupils' phones stay quiet when the page is in the background.
  if (ctx.state !== "running" && !(document.hidden && place === "play"))
    ctx.resume().catch(() => {});
}
const ready = () => settings.fx && ctx?.state === "running";

export function setScene(next: Scene) {
  scene = next;
  document.documentElement.dataset.music = next;
  pump();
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
let grownAt = 0,
  growIndex = 0;
/** A snake gained segments: a rising "pop" for each one, up to four. */
export function playGrow(segments: number) {
  const now = performance.now();
  // Many snakes often grow together; climb in pitch instead of piling up.
  if (!ready() || now - grownAt < 90) return;
  growIndex = now - grownAt < 900 ? (growIndex + 1) % 5 : 0;
  grownAt = now;
  const scale = [0, 4, 7, 12, 16];
  for (let i = 0; i < Math.min(4, Math.max(1, segments)); i++) {
    const pitch = hz(72 + growIndex * 2 + scale[i]);
    tone(
      fxBus,
      ctx!.currentTime + i * 0.085,
      pitch * 0.75,
      0.17,
      0.38,
      "triangle",
      pitch,
    );
  }
}
/** The Boss lost HP; the delay matches the lunge animation. */
export function playBossHit(attackers: number) {
  if (!ready()) return;
  const at = ctx!.currentTime + 0.34;
  for (let i = 0; i < Math.min(3, attackers); i++) {
    const t = at + i * 0.13;
    tone(fxBus, t, 210 - i * 25, 0.3, 0.75, "sine", 45);
    tone(fxBus, t, 520, 0.16, 0.2, "sawtooth", 90, 1500);
    hiss(fxBus, t, 0.16, 0.45, "bandpass", 900);
  }
}
/** Fanfare when the Boss is beaten, a soft falling phrase when it survives. */
export function playResult(won: boolean) {
  if (!ready()) return;
  const at = ctx!.currentTime + 0.95;
  const phrase: [string, number, number][] = won
    ? [
        ["G4", 0, 0.16],
        ["C5", 0.15, 0.16],
        ["E5", 0.3, 0.16],
        ["G5", 0.45, 0.4],
        ["E5", 0.78, 0.18],
        ["G5", 0.95, 1.1],
        ["C6", 0.95, 1.1],
        ["E5", 0.95, 1.1],
      ]
    : [
        ["E4", 0, 0.42],
        ["D#4", 0.4, 0.42],
        ["D4", 0.8, 0.42],
        ["C#4", 1.2, 1.1],
      ];
  for (const [note, delay, length] of phrase)
    tone(
      fxBus,
      at + delay,
      hz(midi(note)),
      length,
      won ? 0.26 : 0.34,
      won ? "square" : "triangle",
      undefined,
      won ? 2600 : undefined,
    );
  // Leave room for the phrase, then bring the music back.
  musicBus.gain.setTargetAtTime(0, at - 0.3, 0.12);
  musicBus.gain.setTargetAtTime(
    (settings.musicVolume / 100) ** 1.5,
    at + 2.4,
    0.4,
  );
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
