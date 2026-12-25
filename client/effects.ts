// Nối trạng thái phòng và sự kiện của máy chủ với âm thanh, hoạt ảnh.
// Chỉ hiển thị số liệu máy chủ gửi; không tính điểm, đốt, HP hay sát thương ở đây.
import { stations, type GameEvent, type QuizView } from "../shared.ts";
import { duck, playEffect, playTheme, setMusic, stopEffect } from "./audio.ts";
import type { LoopId } from "./sounds.ts";
import "./effects.css";

const bossFight = (q?: QuizView) =>
  !!q?.battle && !q.stationTask && !q.reviewing;

export function musicFor(q: QuizView): LoopId {
  if (q.map || q.stationResult || q.step === "done") return "lobby";
  if (q.stationTask)
    return q.stationTask.phase === "working"
      ? "gameplay"
      : q.stationTask.phase === "ready"
        ? "lobby"
        : "review";
  const answering = q.step === "open" || q.step === "ready";
  return !answering ? "review" : bossFight(q) ? "boss-battle" : "gameplay";
}

let before: QuizView | undefined;
/** Sau khi mất kết nối, trạng thái nhận lại chỉ là mốc mới, không phát lại nhạc hiệu. */
export function rebase() {
  before = undefined;
}
/** Theo trạng thái mới nhất: đổi nhạc nền, và phát nhạc hiệu đúng lúc chuyển trạng thái. */
export function follow(q: QuizView) {
  const last = before;
  before = q;
  setMusic(musicFor(q));
  // Giáo viên có thể khóa câu rất nhanh: không để lời báo Boss còn sót lại.
  if (root.dataset.show === "boss-intro" && q.step !== "open")
    delete root.dataset.show;
  if (!last || last === q) return;
  const same = last.station === q.station;
  if (
    q.stationTask?.phase === "working" &&
    !(same && last.stationTask?.phase === "working")
  ) {
    playTheme("station-start");
    // Tên trạm hiện lớn trên máy giáo viên và màn chiếu, không che bài của học sinh.
    if (!document.querySelector("main.player")) {
      const title = q.stationTitle ?? stations[q.station] ?? "";
      put(
        '<small>BẮT ĐẦU TRẠM</small><div class="party-title"></div>',
        "fx-station",
        2200,
      ).lastElementChild!.textContent = title;
    }
  } else if (
    bossFight(q) &&
    q.step === "open" &&
    q.index === q.personal &&
    !(same && bossFight(last) && last.step !== "boss")
  ) {
    playTheme("boss-intro");
    show("boss-intro", 2200);
  }
}

let counting: { key: string; last: number } | undefined;
/** Năm giây cuối của câu Boss; `left` lấy từ chính đồng hồ phòng đang hiển thị. */
export function countdown(q: QuizView, left: number, clock?: Element | null) {
  const open = bossFight(q) && q.step === "open" && !!q.end,
    key = q.station + "-" + q.index;
  clock?.classList.toggle("final", open && left <= 5);
  if (!open || left > 5) {
    if (!counting) return;
    stopEffect("countdown");
    // Máy chủ có thể khóa câu ngay trước khi đồng hồ trên máy kịp về 0.
    if (!open && q.expired && counting.last > 0 && counting.key === key)
      playEffect("time-up");
    counting = undefined;
    duck(false);
    return;
  }
  if (counting?.key !== key) {
    if (left < 1) return;
    counting = { key, last: 6 };
    duck(true);
  }
  if (left >= counting.last) return;
  counting.last = left;
  playEffect(left ? "countdown" : "time-up");
}

const root = document.documentElement;
let showing = 0;
/** Bật một cảnh ngắn cho CSS qua thuộc tính data-show. */
function show(name: string, ms: number) {
  root.dataset.show = name;
  clearTimeout(showing);
  showing = window.setTimeout(() => delete root.dataset.show, ms);
}
const layer = document.createElement("div");
layer.id = "fx-layer";
layer.setAttribute("aria-hidden", "true");
document.body.append(layer);
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
function put(html: string, className: string, ms: number) {
  const node = document.createElement("div");
  node.className = className;
  node.innerHTML = html;
  layer.append(node);
  setTimeout(() => node.remove(), ms);
  return node;
}
function confetti() {
  if (calm()) return;
  const colours = ["#59f0ad", "#ffcb58", "#70baff", "#ff91c9", "#b798ff"];
  put(
    Array.from(
      { length: 36 },
      (_, i) =>
        `<i style="left:${(i * 37) % 100}%;background:${colours[i % 5]};--turn:${((i * 53) % 9) - 4};animation-delay:${((i * 7) % 12) * 0.07}s"></i>`,
    ).join(""),
    "fx-confetti",
    3400,
  );
}
const signed = (n: number) => (n > 0 ? "+" : "−") + Math.abs(n);
/** Chữ +N ĐỐT nổi lên cạnh rắn của em, kèm đốt mới (hoặc đốt rời đi) và ngôi sao. */
function floatSegments(delta: number) {
  const self = document.querySelector<HTMLElement>("#self"),
    box = self?.getBoundingClientRect(),
    gain = delta > 0;
  const node = put(
    `<b>${signed(delta)} ĐỐT</b><span>${"<i></i>".repeat(Math.min(6, Math.abs(delta)))}</span>${gain ? Array.from({ length: 6 }, (_, i) => `<em style="--a:${i * 60}deg">★</em>`).join("") : ""}`,
    "fx-segments " + (gain ? "gain" : "loss"),
    1000,
  );
  // Em có thể đang cuộn xuống câu hỏi: giữ hiệu ứng trong màn hình.
  const width = node.offsetWidth / 2 + 8,
    clamp = (n: number, min: number, max: number) =>
      Math.min(max, Math.max(min, n));
  node.style.left =
    clamp(
      box?.width ? box.left + box.width / 2 : innerWidth / 2,
      width,
      innerWidth - width,
    ) + "px";
  node.style.top =
    clamp(box?.height ? box.bottom + 46 : 0, 120, innerHeight * 0.55) + "px";
  if (!self) return;
  self.dataset.change = gain ? "gain" : "loss";
  setTimeout(() => delete self.dataset.change, 900);
}
function bumpCard(id: string, delta: number) {
  const card = document.getElementById("card-" + id);
  if (!card) return;
  card.dataset.change = signed(delta);
  card.dataset.changed = delta > 0 ? "gain" : "loss";
  setTimeout(() => {
    delete card.dataset.change;
    delete card.dataset.changed;
  }, 950);
}

export function setupEffects(player: boolean, me: () => string) {
  let batch: GameEvent[] = [],
    timer = 0;
  /** Các sự kiện của cùng một lần xác nhận đến liền nhau: gộp lại, chỉ kêu một tiếng. */
  function flush() {
    const events = batch;
    batch = [];
    timer = 0;
    const steps = new Map<string, number>();
    let gained = 0,
      lost = 0;
    for (const event of events) {
      if (event.type !== "segments" || !event.delta) continue;
      const own = event.playerId === me(),
        wait = (steps.get(event.playerId) ?? 0) * 700;
      steps.set(event.playerId, (steps.get(event.playerId) ?? 0) + 1);
      setTimeout(() => {
        bumpCard(event.playerId, event.delta);
        if (own) floatSegments(event.delta);
      }, wait);
      if (player && !own) continue;
      if (event.delta > 0) gained = Math.max(gained, event.delta);
      else lost = Math.max(lost, -event.delta);
    }
    const mine = events.find(
        (e) => player && e.type === "answer" && e.playerId === me(),
      ),
      damage = events.find((e) => e.type === "boss:damage"),
      end = events.find((e) => e.type === "battle:end"),
      awards = events.find((e) => e.type === "game:end");
    // Đòn đánh rơi đúng lúc rắn lao tới Boss.
    if (damage?.type === "boss:damage")
      playEffect("boss-hit", damage.attackers.length, 0.34);
    else if (gained) playEffect("segment-gain", gained);
    else if (lost) playEffect("segment-loss");
    else if (mine?.type === "answer")
      playEffect(mine.correct ? "correct" : "incorrect");
    if (end?.type === "battle:end") {
      playTheme(end.won ? "victory" : "defeat", damage ? 0.9 : 0.2);
      show(end.won ? "victory" : "defeat", 4000);
      if (end.won) setTimeout(confetti, 700);
    }
    if (awards) {
      playTheme("game-awards");
      show("awards", 6000);
      confetti();
    }
  }
  window.addEventListener("se:effect", (event) => {
    batch.push((event as CustomEvent<GameEvent>).detail);
    timer ||= window.setTimeout(flush, 60);
  });
}
