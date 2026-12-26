import {
  stations,
  type QuizView,
  type Player,
  type Feedback,
  type Prompt,
} from "../shared.ts";
import "./station.css";
import {
  answerFields,
  answerHTML,
  bindAnswerFields,
  readAnswer,
  standardAnswer,
} from "./answer-fields.ts";
import { answerStatus, reviewCard, signed, studentRow } from "./review.ts";

const esc = (v: unknown) =>
  String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const roles: Record<string, string> = {
  common: "Câu bắt buộc",
  challenge: "Thử thách",
  recovery: "Câu hỏi phục hồi",
};
/** Câu giáo viên đang chữa trên máy này; đổi câu không gửi gì lên máy chủ. */
const reviewing = { key: "", at: 0 };
function reviewParts(item: unknown) {
  const prompt = (item as { prompt?: Prompt }).prompt;
  return prompt
    ? (prompt.image
        ? `<img src="${esc(prompt.image)}" alt="${esc(prompt.alt || "Hình minh họa câu hỏi")}">`
        : "") + answerFields(prompt, false)
    : "";
}
const action = (op: string, label: string, extra = "", cls = "") =>
  `<button type="button" class="${cls}" data-station="${op}" ${extra}>${label}</button>`;
const solution = (item: Partial<Feedback> & { prompt?: Prompt }) =>
  item.answer
    ? `<p class="station-solution"><b>Đáp án chuẩn</b><span>${esc(item.prompt ? standardAnswer(item.prompt, item.answer) : item.answer)}</span></p>`
    : "";
/** Ý nghĩa của câu tự chọn, hiện trước khi học sinh quyết định. */
const purposes: Record<string, string> = {
  challenge: "Thử sức với câu khó hơn để kiếm thêm đốt.",
  recovery:
    "Bổ sung sức mạnh trước khi đấu Boss. Rắn càng ít đốt, thưởng càng lớn.",
};
const launch = (icon: string, title: string, note: string) =>
  `<span aria-hidden="true">${icon}</span><h3>${esc(title)}</h3><ol class="station-steps"><li>3 câu chung</li><li class="challenge">2 thử thách</li><li class="recovery">1 phục hồi</li><li class="boss">Boss</li></ol>${note}`;
/** Chỉ hiện đồng hồ riêng khi câu có hạn trước lúc hết giờ trạm. */
const ownClock = (t: NonNullable<QuizView["stationTask"]>) =>
  t.mandatoryDone < t.mandatoryTotal || (t.taskEnd ?? t.end) < t.end;
/** Đốt vừa nhận sau khi nộp; không tiết lộ đáp án của câu. */
function gain(t: NonNullable<QuizView["stationTask"]>) {
  if (!t.last) return "";
  const { correct, points } = t.last;
  return `<p class="station-gain" role="status">${correct === null ? "✓ Đã nhận bài vừa nộp · Chờ giáo viên chấm" : `Câu vừa nộp: ${correct ? "Đúng" : "Chưa đúng"} · ${points > 0 ? "+" : ""}${points} đốt`}</p>`;
}
export function stationSignature(q: QuizView, role: string) {
  const t = q.stationTask!;
  return JSON.stringify([
    q.station,
    q.stationTitle,
    q.stationCount,
    t.phase,
    t.revealed,
    t.active,
    t.activeKey,
    // Cộng giờ chỉ đổi đồng hồ, không vẽ lại bài em đang làm.
    ownClock(t),
    t.mandatoryDone,
    q.waiting,
    t.last,
    t.options,
    t.options.some((o) => o.role === "recovery") && t.segments,
    q.mine,
    q.shown,
    t.items,
    role === "host" ? t.papers : null,
    role === "player" ? null : t.roster,
  ]);
}
export function stationHTML(
  q: QuizView,
  role: string,
  players: Player[],
  me: string,
) {
  const t = q.stationTask!,
    host = role === "host",
    player = role === "player",
    card = q.question,
    title = q.stationTitle ?? stations[q.station] ?? `Trạm ${q.station + 1}`;
  const icon = ["⚡", "⚗️", "🌱"][q.stationSubject ?? q.station] ?? "🔬";
  let html = `<div class="station-top"><div><small>TRẠM ${q.station + 1} / ${q.stationCount ?? 3}</small><h2>${icon} ${esc(title)}</h2></div><div class="station-time"><small>Thời gian trạm</small><time id="stationClock">--:--</time></div></div>`;
  if (player && q.waiting)
    return (
      html +
      '<div class="station-wait"><h3>Em đã vào phòng!</h3><p>Trạm này đã qua phần làm bài. Em chơi cùng cả lớp từ trạm tiếp theo nhé.</p></div>'
    );
  if (player) {
    html += `<div class="station-progress" aria-label="Tiến độ câu bắt buộc">${Array.from({ length: t.mandatoryTotal }, (_, i) => `<span class="${i < t.mandatoryDone ? "done" : t.active === i ? "current" : ""}">${t.late && i < t.late.length ? "–" : i < t.mandatoryDone ? "✓" : i + 1}</span>`).join("")}<p>${Math.min(t.mandatoryDone, t.mandatoryTotal)}/${t.mandatoryTotal} câu bắt buộc</p></div>`;
    if (t.phase === "ready")
      html += `<div class="station-wait station-launch">${launch(icon, title, "<p>Chờ cô bắt đầu trạm…</p>")}</div>`;
    if (t.phase === "working") {
      html += gain(t);
      if (card && t.active !== undefined) {
        const optional = t.mandatoryDone >= t.mandatoryTotal,
          chosen = t.options.find((o) => o.index === t.active),
          kind = optional ? (chosen?.role ?? "challenge") : "common";
        html += `<section class="student-question q-${kind}"><div class="station-question-meta"><b>${optional ? roles[kind] : `Câu bắt buộc ${t.active + 1}/${t.mandatoryTotal}`}</b>${optional && chosen?.reward ? `<span class="question-reward">Đúng +${chosen.reward} đốt</span>` : ""}${ownClock(t) ? '<time id="taskClock">--:--</time>' : ""}</div><h3>${esc(card.text)}</h3>`;
        if (card.image)
          html += `<img src="${esc(card.image)}" alt="${esc(card.alt || "Hình minh họa câu hỏi")}">`;
        if (!q.mine) {
          html += `<form id="stationResponse" data-key="${t.activeKey ?? t.active}">`;
          html += answerFields(card);
          html += `<button id="stationSubmit" class="primary">Nộp bài</button></form>`;
          if (optional && t.options.some((o) => o.index === t.active))
            html += action(
              "skip",
              "Bỏ qua câu này",
              `data-target="${t.active}"`,
              "quiet",
            );
        } else
          html += `<div class="station-receipt"><b>✓ Đã nhận bài</b><p>${answerHTML(card, q.mine.value)}</p><small>Kết quả hiện khi kết thúc trạm.</small></div>`;
        html += `</section>`;
      } else if (t.mandatoryDone < t.mandatoryTotal)
        html += `<p class="station-wait">Đang chuyển sang câu bắt buộc tiếp theo…</p>`;
      if (t.mandatoryDone >= t.mandatoryTotal) {
        html += `<div class="station-choice-heading"><h3>Chọn nhiệm vụ tiếp theo</h3><p>Em tự chọn Tham gia hoặc Bỏ qua. Trả lời sai hoặc bỏ qua không mất đốt.</p></div><div class="station-options">`;
        for (const o of t.options) {
          const available = o.status === "available",
            selected = t.active === o.index;
          const label = {
            available: selected ? "Đang làm" : "Chưa làm",
            locked: "Mở sau khi làm hoặc bỏ qua các câu thử thách",
            submitted: "✓ Đã nộp",
            skipped: "Đã bỏ qua",
            expired: "Hết giờ",
          }[o.status];
          const base = t.segments ?? players.find((p) => p.id === me)?.length;
          const reward =
            o.reward === undefined
              ? o.role === "recovery"
                ? "Chỉ thưởng khi em sai hoặc bỏ lỡ câu bắt buộc"
                : ""
              : `Trả lời đúng +${o.reward} đốt`;
          html += `<article class="station-option ${o.role} ${selected ? "selected" : ""}"><span class="station-option-icon">${o.role === "recovery" ? "🌱" : "⚡"}</span><small>${roles[o.role]}</small>${available && !selected ? `<p>${purposes[o.role]}</p>` : ""}<h4>${esc(o.text)}</h4>${available && !selected ? `<p>Rắn của em có <b>${base} đốt</b></p>` : ""}${reward && (available || o.status === "locked") ? `<p class="station-reward">${reward}</p>` : ""}<p>${available && !selected ? "Trả lời sai không mất đốt" : label}</p>${available ? `<div>${action("choose", selected ? "Đang làm câu này" : "Tham gia", `data-target="${o.index}" ${selected ? "disabled" : ""}`)}${action("skip", "Bỏ qua", `data-target="${o.index}"`, "quiet")}</div>` : ""}</article>`;
        }
        html += `</div>`;
        if (!card && t.options.every((o) => o.status !== "available"))
          html += `<div class="station-wait"><h3>Em đã hoàn thành lượt làm bài!</h3><p>Các bạn vẫn đang làm bài. Rắn của em tiếp tục khám phá trong sân.</p></div>`;
      }
    }
    if (t.phase === "review" || t.phase === "scored") {
      if (!t.revealed)
        html += `<div class="station-wait"><h3>Đã kết thúc trạm</h3><p>Chờ cô mở kết quả và chữa bài.</p></div>`;
      else {
        const p = players.find((p) => p.id === me);
        html += `<div class="station-myresult"><span>🐍</span><div><h3>${t.phase === "scored" ? "Đã chốt điểm" : "Cùng chữa bài"}</h3><p>Rắn của em có <b><span id="mySnakeLength">${p?.length ?? "…"}</span> đốt</b>${t.phase === "review" ? " · Cô đang kiểm tra kết quả." : ""}</p></div></div><div class="station-results">`;
        for (const item of t.items ?? []) {
          const a = item.mine;
          html += `<details class="station-result ${a?.correct ? "correct" : a?.correct === false && !a.skipped ? "wrong" : ""}"><summary><span>${roles[item.role] || item.role} · ${esc(item.text)}</span><b>${!a && t.late?.includes(item.index) ? "Trước khi em vào" : answerStatus(a)}</b></summary>${reviewParts(item)}<p><b>Bài của em:</b> ${a?.value ? answerHTML(item.prompt ?? { kind: "essay", text: item.text }, a.value) : a?.skipped ? "Đã bỏ qua" : "Chưa nộp"}</p>${solution(item)}${a && a.correct !== null ? `<small>${a.points > 0 ? "+" : ""}${a.points} đốt${item.role === "recovery" && a.correct && !a.points ? " · Ôn tập, không nhận thưởng" : ""}</small>` : ""}</details>`;
        }
        html += `</div>`;
      }
    }
    return html;
  }
  if (t.phase === "ready") {
    html += `<div class="station-intro station-launch">${launch(icon, title, host ? action("start", "▶ Bắt đầu trạm", "", "primary station-main") : "<p>Chờ giáo viên bắt đầu.</p>")}</div>`;
  } else if (t.phase === "working") {
    html += `<div class="station-intro"><h3>Cả lớp đang làm bài</h3><p>Các câu bắt buộc tự chuyển theo đồng hồ. Học sinh tự chọn các nhiệm vụ còn lại. Câu chấm tự động cộng đốt ngay khi nộp, câu tự luận cộng sau khi cô duyệt. Đáp án mở khi kết thúc trạm.</p>${host ? `<div class="station-extend" role="group" aria-label="Cộng thêm thời gian cho câu đang làm">${[30, 60].map((n) => action("extend", `+${n} giây`, `data-seconds="${n}" ${t.roster?.every((p) => p.completed >= p.total) ? "disabled" : ""}`)).join("")}</div>${action("close", "Kết thúc trạm & chữa bài", "", "primary station-main")}` : ""}</div>`;
  }
  if (t.roster?.length && (t.phase === "ready" || t.phase === "working"))
    html += `<div class="station-roster">${t.roster.map((p) => `<div><b>${esc(players.find((person) => person.id === p.id)?.name || p.name)}</b><progress value="${p.completed}" max="${p.total}"></progress><span>${p.completed}/${p.total}</span></div>`).join("")}</div>`;
  if (t.phase === "review" || t.phase === "scored") {
    if (!t.revealed)
      html += host
        ? action("reveal", "Chữa bài", "", "primary station-main")
        : "<p>Chờ giáo viên công bố kết quả.</p>";
    else {
      const papers = t.papers ?? [],
        scored = t.phase === "scored",
        finish = (cls: string, extra = "") =>
          scored
            ? action("boss", "Bắt đầu Boss", extra, cls)
            : action(
                "score",
                "Hoàn tất chữa bài",
                extra + (q.pending ? " disabled" : ""),
                cls,
              );
      const waiting = (paper: (typeof papers)[number]) =>
        Object.values(paper.answers).filter(
          (a) => a.correct === null && !a.skipped && !a.exempt,
        ).length;
      if (host)
        html += `<div class="station-review-actions"><div><h3>${scored ? "Đã hoàn tất chữa bài" : "Cùng chữa bài"}</h3><p>${q.pending ? `${q.pending} bài chờ giáo viên chấm. Số đốt chỉ cập nhật sau khi cô chọn Đúng hoặc Sai.` : scored ? "Sẵn sàng cùng cả lớp đấu Boss." : "Các câu đã chấm xong và đã cập nhật số đốt. Cô chỉ cần đối chiếu cùng lớp."}</p></div>${finish("primary station-main")}</div><label class="station-reveal"><input id="stationReveal" type="checkbox" ${q.shown.length ? "checked" : ""}><span>Hiện đáp án cho cả lớp <small>· Bỏ chọn nếu cô muốn giữ kín lúc chấm</small></span></label><nav class="review-steps" aria-label="Chọn câu để chữa">${papers.map((paper, i) => `<button type="button" data-review-step="${i}" class="${waiting(paper) ? "needs-grade" : ""}">Câu ${i + 1}${waiting(paper) ? " · chờ chấm" : ""}</button>`).join("")}</nav>`;
      else if (!papers.length) html += "<p>Cô đang chữa bài cùng cả lớp.</p>";
      papers.forEach((paper, i) => {
        const pending = waiting(paper),
          // Câu tự luận giữ nút chấm ngay cạnh từng bài.
          manual = Object.values(paper.answers).some(
            (a) =>
              !a.exempt &&
              !a.skipped &&
              (a.correct === null || !!a.assessments?.length),
          ),
          people = players.filter(
            (p) => !t.roster || t.roster.some((one) => one.id === p.id),
          ),
          grading = (p: Player) => {
            const a = paper.answers[p.id];
            return a && !a.skipped && !a.exempt
              ? `<div class="grading" aria-label="Chấm bài ${esc(p.name)}">${[true, false].map((correct) => action("grade", correct ? "✓ Đúng" : "✕ Sai", `data-target="${paper.index}" data-id="${esc(p.id)}" data-correct="${correct}" aria-pressed="${a.correct === correct}"`)).join("")}</div>`
              : "";
          },
          row = (p: Player, controls: string) => {
            const a = paper.answers[p.id];
            return studentRow(
              p.name,
              a,
              a && !a.skipped && a.correct !== null ? signed(a.points) : "",
              controls,
              paper.prompt,
            );
          },
          adjustable = people.filter((p) => grading(p));
        html += reviewCard({
          label: `${title} · Câu ${i + 1}/${papers.length} · ${roles[paper.role] || paper.role}`,
          status: pending
            ? pending + " bài chờ giáo viên chấm"
            : manual
              ? "Giáo viên đã chấm"
              : "Đã chấm tự động",
          prompt: paper.prompt ?? { kind: "essay", text: paper.text },
          answer: paper.answer,
          rows: host
            ? people.map((p) => row(p, manual ? grading(p) : "")).join("")
            : "",
          after:
            host && !manual && adjustable.length
              ? `<details class="review-adjust"><summary>Điều chỉnh đặc biệt</summary>${adjustable.map((p) => row(p, grading(p))).join("")}</details>`
              : "",
          actions: host
            ? (i
                ? `<button type="button" class="quiet" data-review-step="${i - 1}">← Câu trước</button>`
                : "") +
              (i < papers.length - 1
                ? `<button type="button" data-review-step="${i + 1}" ${pending ? "disabled" : ""}>${pending ? "Chấm xong để tiếp tục" : "Tiếp tục →"}</button>`
                : `<button type="button" data-review-finish ${!scored && q.pending ? "disabled" : ""}>${scored ? "Bắt đầu Boss" : "Hoàn tất chữa bài"}</button>`)
            : "",
          attributes: `data-review-card="${i}" data-manual="${manual}"`,
        });
      });
    }
  }
  return html;
}
export function bindStation(
  root: HTMLElement,
  q: QuizView,
  send: (data: object) => void,
  tell: (s: string) => void,
) {
  root.querySelectorAll<HTMLButtonElement>("[data-station]").forEach(
    (b) =>
      (b.onclick = () => {
        const { station, target, id, correct, seconds } = b.dataset;
        send({
          op: "station:" + station,
          ...(target === undefined ? {} : { target: Number(target) }),
          ...(id ? { id } : {}),
          ...(seconds ? { seconds: Number(seconds) } : {}),
          ...(correct === undefined ? {} : { correct: correct === "true" }),
        });
      }),
  );
  const cards = root.querySelectorAll<HTMLElement>("[data-review-card]"),
    steps = root.querySelectorAll<HTMLButtonElement>("[data-review-step]");
  if (steps.length) {
    const key = String(q.station);
    if (reviewing.key !== key) Object.assign(reviewing, { key, at: 0 });
    const show = () => {
      cards.forEach((card, i) => (card.hidden = i !== reviewing.at));
      root
        .querySelectorAll<HTMLElement>(".review-steps button")
        .forEach((b, i) =>
          b.setAttribute("aria-current", String(i === reviewing.at)),
        );
    };
    show();
    steps.forEach(
      (b) =>
        (b.onclick = () => {
          reviewing.at = Number(b.dataset.reviewStep);
          show();
          root
            .querySelector(".review-steps")
            ?.scrollIntoView({ block: "center" });
        }),
    );
  }
  // Nút cuối bấm hộ nút chính, vì nút chính được đưa lên đầu sân rắn.
  const last = root.querySelector<HTMLButtonElement>("[data-review-finish]");
  if (last)
    last.onclick = () =>
      document
        .querySelector<HTMLButtonElement>(".station-main[data-station]")
        ?.click();
  const reveal = root.querySelector<HTMLInputElement>("#stationReveal");
  if (reveal)
    reveal.onchange = () => send({ op: "station:show", field: "all" });
  const form = root.querySelector<HTMLFormElement>("#stationResponse");
  if (form && q.question) {
    bindAnswerFields(form, q.question);
    form.onsubmit = (e) => {
      e.preventDefault();
      let value: string;
      try {
        if (!q.question) return;
        value = readAnswer(form, q.question);
      } catch (error) {
        return tell(
          error instanceof Error ? error.message : "Hãy kiểm tra bài làm.",
        );
      }
      const submit = form.querySelector<HTMLButtonElement>("#stationSubmit");
      if (submit) submit.disabled = true;
      send({ op: "station:submit", target: q.stationTask!.active, value });
      // The authoritative receipt arrives over the socket. A retry remains possible after a lost acknowledgement.
      setTimeout(() => {
        if (submit?.isConnected) submit.disabled = false;
      }, 5000);
    };
  }
}
export function tickStation(q: QuizView, offset: number) {
  const t = q.stationTask!;
  const now = Date.now() + offset;
  const timer = (id: string, end: number | undefined, fallback: number) => {
    const el = document.getElementById(id);
    if (!el) return;
    const seconds = Math.max(0, Math.ceil((end ? end - now : fallback) / 1000));
    el.textContent = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  };
  timer(
    "stationClock",
    t.phase === "working" ? t.end : undefined,
    t.phase === "ready" ? q.duration : 0,
  );
  timer("taskClock", t.taskEnd, 0);
  if (
    t.phase === "working" &&
    ((t.end && now >= t.end) || (t.taskEnd && now >= t.taskEnd))
  ) {
    const submit = document.querySelector<HTMLButtonElement>("#stationSubmit");
    if (submit) submit.disabled = true;
  }
}
