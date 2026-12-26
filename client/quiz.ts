import {
  stations,
  type GameEvent,
  type QuizView,
  type Player,
} from "../shared.ts";
import { resolveBoss } from "../boss.ts";
import { reviewCard, signed, studentRow } from "./review.ts";
import type { Socket } from "socket.io-client";
import { finale, scene, settings, penaltySummary } from "./battle.ts";
import { countdown, setupEffects } from "./effects.ts";
import { summaryHTML, bindSummary } from "./summary.ts";
import { mapHTML, bindMap } from "./map.ts";
import { studyButton } from "./study.ts";
import { endButton } from "./room.ts";
import {
  answerFields,
  answerHTML,
  bindAnswerFields,
  readAnswer,
  standardAnswer,
  captureAnswerDraft,
  restoreAnswerDraft,
} from "./answer-fields.ts";
import {
  stationHTML,
  stationSignature,
  bindStation,
  tickStation,
} from "./station.ts";
const safe = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const names = {
  choice: "Chọn một đáp án",
  boolean: "Đúng / Sai",
  short: "Trả lời ngắn",
  number: "Tính toán",
  essay: "Tự luận",
  multi: "Chọn nhiều đáp án",
  statements: "Đúng / Sai theo từng ý",
  matching: "Ghép cặp",
  ordering: "Sắp xếp thứ tự",
  blanks: "Điền chỗ trống",
};
const solution = (q: QuizView) =>
  q.feedback?.answer && q.question
    ? '<div class="solution"><b>Đáp án chuẩn</b> · ' +
      safe(standardAnswer(q.question, q.feedback.answer)) +
      "</div>"
    : "";
export function setupQuiz(
  socket: Socket,
  role: string,
  tell: (s: string) => void,
) {
  let players: Player[] = [],
    me = "",
    current: QuizView | undefined,
    offset = 0,
    synced = false,
    signature = "";
  const host = role === "host",
    player = role === "player";
  socket.on("session", (s) => {
    me = s.id;
  });
  function sync() {
    if (!socket.connected) return;
    const before = Date.now();
    socket.timeout(3000).emit("clock", (err: unknown, server: number) => {
      if (!err) {
        offset = server - (before + Date.now()) / 2;
        synced = true;
      }
    });
  }
  socket.on("connect", sync);
  setInterval(sync, 15000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) sync();
  });
  function sendAction(data: object, q: QuizView, settled?: () => void) {
    const op = "op" in data ? String(data.op) : "";
    socket.timeout(5000).emit(
      "quiz:action",
      {
        ...data,
        ...(q.reviewing &&
        op &&
        !op.startsWith("station:") &&
        !op.startsWith("review:")
          ? { op: "review:" + op }
          : {}),
        revision: q.revision,
      },
      (err: unknown, msg: string) => {
        if (err || msg)
          tell(err ? "Chưa nhận xác nhận. Kiểm tra kết nối." : msg);
        else tell("");
        settled?.();
      },
    );
  }
  window.addEventListener("se:station-end", () => {
    if (host && current?.stationTask?.phase === "working")
      sendAction({ op: "station:close" }, current);
  });
  let edge = 0;
  function tick() {
    if (!current) return;
    if (current.stationTask) return tickStation(current, offset);
    const node = document.querySelector<HTMLElement>("#clock");
    const ms = current.expired
        ? 0
        : current.end
          ? Math.min(current.duration, current.end - Date.now() - offset)
          : current.duration,
      left = Math.max(0, Math.ceil(ms / 1000));
    // Vài giây cuối, đổi số đúng lúc sang giây mới để tiếng đếm đều nhịp.
    clearTimeout(edge);
    if (current.battle && current.step === "open" && ms > 0 && ms < 6500)
      edge = window.setTimeout(tick, (ms % 1000) + 8);
    countdown(current, left, node);
    if (!node) return;
    const fmt = (n: number) => String(n).padStart(2, "0");
    node.textContent = fmt(Math.floor(left / 60)) + ":" + fmt(left % 60);
    node.classList.toggle("urgent", left <= 60);
  }
  setInterval(tick, 250);
  setupEffects(player, () => me);
  // Sự kiện hiệu ứng (âm thanh, hoạt ảnh nghe "se:effect"); mỗi id chỉ báo một lần.
  const seen = new Set<string>();
  socket.on("game:event", (event: GameEvent) => {
    if (seen.has(event.id)) return;
    seen.add(event.id);
    window.dispatchEvent(new CustomEvent("se:effect", { detail: event }));
  });
  /** Màn hình duyệt của giáo viên: câu hỏi → đáp án → bài làm → nút xác nhận. */
  function hostReview(
    q: QuizView,
    button: (op: string, label: string, extra?: string) => string,
  ) {
    const fight = q.reviewing ? undefined : q.battle,
      card = q.question!,
      locked = q.step === "locked",
      papers = q.papers ?? {},
      people = players.filter(
        (p) => !fight?.roster || fight.roster.includes(p.id),
      );
    // Tính thử bằng đúng công thức của máy chủ để hiện kết quả dự kiến.
    let preview: ReturnType<typeof resolveBoss>["battle"] | undefined;
    if (fight && locked)
      try {
        const floor = fight.floor ?? 1;
        preview = resolveBoss(
          fight,
          papers,
          Object.fromEntries(
            (fight.roster ?? people.map((p) => p.id)).map((id) => [
              id,
              players.find((p) => p.id === id)?.length ?? floor,
            ]),
          ),
          q.index === q.total - 1,
        ).battle;
      } catch {}
    const grading = (p: Player) => {
      const a = papers[p.id];
      return a
        ? '<div class="grading">' +
            [true, false]
              .map((v) =>
                button(
                  "grade",
                  v ? "✓ Đúng" : "✕ Sai",
                  `data-id="${p.id}" data-correct="${v}" aria-pressed="${a.correct === v}"`,
                ),
              )
              .join("") +
            "</div>"
        : "";
    };
    const effect = (p: Player) => {
      const a = papers[p.id];
      if (!a || a.exempt || a.correct === null) return "";
      if (!fight) return locked || q.reviewing ? "" : signed(a.points);
      const note = locked ? "dự kiến " : "";
      if (a.correct) return `${note}gây ${fight.rules.damage} sát thương`;
      return (
        note + signed(locked ? -(preview?.last?.losses[p.id] ?? 0) : a.points)
      );
    };
    const manual = !fight
      ? !(q.step === "result" && q.reviewing)
      : locked &&
        Object.values(papers).some(
          (a) => a.correct === null || !!a.assessments?.length,
        );
    const adjust = fight
      ? `<details class="review-adjust"><summary>Điều chỉnh đặc biệt</summary>${people
          .map((p) => {
            const exempt = !!(
              papers[p.id]?.exempt || fight.exemptIds?.includes(p.id)
            );
            return studentRow(
              p.name,
              papers[p.id],
              "",
              (locked && !manual && !exempt ? grading(p) : "") +
                button(
                  "technical",
                  exempt ? "✓ Đã miễn phạt" : "Miễn phạt kỹ thuật",
                  `data-id="${p.id}" aria-pressed="${exempt}"${exempt ? " disabled" : ""}`,
                ),
              card,
            );
          })
          .join("")}</details>`
      : "";
    const hits = preview?.last?.attackers.length ?? 0;
    return reviewCard({
      label: fight
        ? `${q.stationTitle ?? stations[q.station]} · Câu hỏi Boss ${q.index - q.personal + 1}/${q.total - q.personal} · ${names[card.kind]}`
        : `${q.topic} · ${names[card.kind]}`,
      status: q.pending
        ? q.pending + " bài chờ giáo viên chấm"
        : locked
          ? (q.expired ? "Hết giờ · " : "") + "Chờ giáo viên xác nhận"
          : "Đã xác nhận",
      prompt: card,
      answer: q.feedback?.answer,
      rows: people
        .map((p) =>
          studentRow(
            p.name,
            papers[p.id],
            effect(p),
            manual ? grading(p) : "",
            card,
          ),
        )
        .join(""),
      after:
        (preview
          ? `<p class="review-preview">Dự kiến: ${hits} × ${fight!.rules.damage} = ${hits * fight!.rules.damage} sát thương · Boss còn ${preview.hp}/${fight!.initialHp ?? fight!.rules.hp} HP. Chỉ áp dụng sau khi cô xác nhận.</p>`
          : "") + adjust,
      actions: locked
        ? button(
            "publish",
            fight ? "✓ Xác nhận kết quả" : "Công bố kết quả",
            q.pending ? "disabled" : "",
          )
        : !fight && q.feedback?.answer
          ? button(
              "show",
              q.shown.includes("answer")
                ? "Ẩn đáp án với lớp"
                : "Hiện đáp án cho lớp",
              'data-field="answer" class="quiet"',
            )
          : "",
    });
  }
  socket.on("quiz", (q: QuizView) => {
    const root = document.querySelector<HTMLElement>("#quiz");
    if (!root) return;
    if (!synced) offset = q.now - Date.now();
    const strike =
      !!q.battle?.last &&
      q.step === "result" &&
      !!current &&
      (current.step === "locked" || current.step === "open");
    current = q;
    window.dispatchEvent(new CustomEvent("se:quiz", { detail: q }));
    const station =
      q.stationTitle ?? stations[q.station] ?? `Trạm ${q.station + 1}`;
    if (q.map) {
      const lobby =
        q.map.playing === false ||
        document.querySelector<HTMLElement>("main")?.dataset.roomPhase ===
          "lobby";
      const key = "map-" + JSON.stringify([q.revision, q.map, lobby]);
      if (signature !== key) {
        signature = key;
        root.innerHTML = mapHTML(q.map, role, lobby);
        bindMap(root, (data, done) => sendAction(data, current ?? q, done));
        window.dispatchEvent(
          new CustomEvent("se:quiz-rendered", { detail: q }),
        );
      }
      return;
    }
    if (
      document.querySelector<HTMLElement>("main")?.dataset.roomPhase === "lobby"
    ) {
      root.innerHTML = "";
      return;
    }
    if (q.stationTask) {
      const key = "station-" + stationSignature(q, role);
      if (signature !== key) {
        const draft = root.querySelector<HTMLFormElement>("#stationResponse");
        const saved = draft
          ? { key: draft.dataset.key, entries: captureAnswerDraft(draft) }
          : undefined;
        const editing = draft?.contains(document.activeElement);
        const focusName = editing
          ? document.activeElement?.getAttribute("name")
          : null;
        const selection =
          editing &&
          (document.activeElement instanceof HTMLTextAreaElement ||
            document.activeElement instanceof HTMLInputElement) &&
          ["textarea", "text"].includes(
            document.activeElement instanceof HTMLTextAreaElement
              ? "textarea"
              : document.activeElement.type,
          )
            ? [
                document.activeElement.selectionStart,
                document.activeElement.selectionEnd,
              ]
            : undefined;
        signature = key;
        root.innerHTML = stationHTML(q, role, players, me);
        const next = root.querySelector<HTMLFormElement>("#stationResponse");
        if (next && saved && saved.key === next.dataset.key) {
          restoreAnswerDraft(next, saved.entries);
          if (focusName) {
            const input = next.querySelector<HTMLElement>(
              `[name="${CSS.escape(focusName)}"]`,
            );
            input?.focus({ preventScroll: true });
            if (
              selection &&
              (input instanceof HTMLInputElement ||
                input instanceof HTMLTextAreaElement)
            )
              input.setSelectionRange(selection[0], selection[1]);
          }
        }
        bindStation(root, q, (data) => sendAction(data, current ?? q), tell);
        window.dispatchEvent(
          new CustomEvent("se:quiz-rendered", { detail: q }),
        );
      }
      tick();
      return;
    }
    const key = [q.revision, !!q.mine, q.station, q.index].join("-");
    if (signature === key) {
      const counter = root.querySelector("#received");
      if (counter) counter.textContent = String(q.count);
      return;
    }
    signature = key;
    tell("");
    const card = q.question,
      result = q.step === "result",
      review = q.step === "locked" || result;
    function button(op: string, label: string, extra = "") {
      return (
        '<button type="button" data-op="' +
        op +
        '" ' +
        extra +
        ">" +
        label +
        "</button>"
      );
    }
    const fight = q.battle;
    const fighting = !!fight && q.step !== "boss";
    let html =
      '<div class="qtop"><small>' +
      station +
      " • " +
      (q.step === "done"
        ? "Tổng kết"
        : q.reviewing
          ? "Củng cố cuối buổi"
          : q.step === "boss"
            ? "Boss"
            : fighting
              ? "Boss • Câu " +
                (q.index - q.personal + 1) +
                "/" +
                (q.total - q.personal)
              : "Câu " + (q.index + 1) + "/" + q.personal + " • " + q.topic) +
      "</small>" +
      (q.step === "boss" ||
      q.step === "done" ||
      ((fighting || q.reviewing) && review)
        ? ""
        : '<time id="clock"></time>') +
      "</div>";
    // Khi giáo viên đang duyệt câu Boss, câu hỏi và đáp án được ưu tiên trên cùng.
    if (fight && !q.stationResult && !(host && q.step === "locked"))
      html += scene(q, players, strike);
    if (q.stationResult && !q.reviewing) {
      const ceremony = q.stationResult;
      const winners = ceremony.players
        .filter((p) => p.warrior)
        .map((p) => safe(p.name))
        .join(", ");
      html += `<section class="station-ceremony ${ceremony.won ? "won" : "lost"}" aria-label="Vinh danh ${safe(ceremony.title)}"><div class="ceremony-heading">${strike && ceremony.won ? finale(q) : `<span aria-hidden="true">${ceremony.won ? "🏆" : "🛡️"}</span>`}<div><small>KẾT QUẢ TRẠM</small>${ceremony.won ? '<div class="party-title">CHIẾN THẮNG!</div>' : ""}<h2>${ceremony.won ? "Đã tiêu diệt được Boss!" : "Chưa tiêu diệt được Boss"}</h2><p>${safe(ceremony.title)} · ${ceremony.won ? "Chiến thắng! Cả đội đã đánh bại Boss." : (fight ? "Boss còn " + fight.hp + " HP. " : "") + "Cả lớp vẫn còn cơ hội ở trạm tiếp theo. Cố lên nhé!"}</p>${ceremony.won && fight?.last?.bonus ? `<span class="ceremony-prize">Thưởng +${fight.last.bonus} đốt mỗi em</span>` : ""}</div></div><div class="ceremony-badges"><article class="ceremony-badge warrior ${ceremony.won ? "" : "missed"}"><span aria-hidden="true">⚔️</span><h3>${safe(q.award ?? "Dũng sĩ " + ceremony.title)}</h3><p>${winners || (ceremony.won ? "Chưa có học sinh được vinh danh" : "Chưa đạt được")}</p><small>${ceremony.won ? "Đóng góp sát thương và cùng đội đánh bại Boss" : "Cần tiêu diệt Boss để nhận danh hiệu này"}</small></article></div><h3>Bảng xếp hạng của trạm</h3><div class="ceremony-ranking" role="table" aria-label="Xếp hạng trạm"><div class="ceremony-rank-head" role="row"><span role="columnheader">Hạng</span><span role="columnheader">Học sinh</span><span role="columnheader">Sát thương</span><span role="columnheader">Đốt còn lại</span></div>${ceremony.players.map((p) => `<div data-defeated="${fight?.defeated?.includes(p.id) ?? false}" class="ceremony-rank-row ${p.id === me ? "mine" : ""}" role="row"><b role="cell">${p.rank}</b><span role="cell">${safe(p.name)}${p.id === me ? " (em)" : ""}${p.warrior ? " ⚔️" : ""}${fight?.defeated?.includes(p.id) ? '<small class="ceremony-defeated">✕ Bị hạ · Trở lại ở trạm sau</small>' : ""}</span><span role="cell">${p.damage}</span><b role="cell">${p.length}</b></div>`).join("")}</div><p class="ceremony-saved">Danh hiệu và thành tích trạm được lưu trong phiên chơi này. Số đốt được giữ khi chơi tiếp sang trạm mới.</p>${host ? studyButton() : ""}`;
      if (host) {
        html += '<div class="ceremony-actions">';
        if (q.mapMode) html += button("map:home", "Về bản đồ trạm");
        else if (q.station < (q.stationCount ?? 3) - 1)
          html += button("advance", "Tiếp tục trạm kế tiếp");
        html += endButton() + "</div>";
      } else
        html +=
          '<p class="ceremony-wait">Chờ cô chọn trạm tiếp theo hoặc kết thúc game.</p>';
      if (q.feedback && q.shown.length) {
        html +=
          '<details class="ceremony-final-answer"><summary>Ôn lại câu Boss cuối</summary><p>' +
          safe(q.question?.text ?? "") +
          "</p>" +
          solution(q) +
          "</details>";
      }
      html += "</section>";
    } else if (q.step === "done") {
      if (q.report) html += summaryHTML(q.report, host, me);
    } else if (q.step === "boss") {
      html +=
        "<h2>Chuẩn bị Boss " +
        station +
        "</h2><p>Đã hoàn tất chấm bài tại trạm.</p>";
      if (host) html += settings(fight!.rules);
      else
        html +=
          "<p>Chờ giáo viên bắt đầu " +
          (q.total - q.personal) +
          " câu chiến đấu.</p>";
    } else {
      if (q.reviewing)
        html +=
          "<p>Ôn lại câu đã sai hoặc bỏ lỡ. Kết quả được lưu riêng, độ dài rắn giữ nguyên.</p>";
      else if (fight && !(host && review)) {
        const r = fight.rules;
        html +=
          '<div class="qmeta">Đúng gây ' +
          r.damage +
          " sát thương · " +
          penaltySummary(fight) +
          " · Thắng +" +
          r.bonus +
          " đốt · " +
          r.seconds +
          " giây/câu</div>";
        if (q.expired)
          html += '<p class="warn">Hết giờ câu Boss. Đã khóa nhận bài.</p>';
        if (host && q.step === "open") {
          html +=
            '<details class="technical-roster"><summary>Hỗ trợ học sinh gặp lỗi kỹ thuật</summary><p class="boss-caption">Chọn học sinh không nộp được vì lỗi kết nối để miễn phạt câu này.</p>';
          for (const p of players.filter(
            (p) => !fight.roster || fight.roster.includes(p.id),
          )) {
            const exempt = fight.exemptIds?.includes(p.id);
            html +=
              '<div class="paper"><b>' +
              safe(p.name) +
              "</b>" +
              button(
                "technical",
                exempt ? "✓ Đã miễn phạt" : "Miễn phạt kỹ thuật",
                'data-id="' +
                  p.id +
                  '" aria-pressed="' +
                  !!exempt +
                  '"' +
                  (exempt ? " disabled" : ""),
              ) +
              "</div>";
          }
          html += "</details>";
        }
      } else if (q.expired)
        html +=
          '<p class="warn">Hết giờ trạm. Đã khóa nhận bài. ' +
          (q.pending
            ? "Chấm xong các bài còn lại trước khi sang Boss."
            : "Chuẩn bị chuyển sang Boss.") +
          "</p>";
      if (q.step === "ready" && !q.expired) {
        html +=
          "<h3>" +
          (q.index === 0 ? "Sẵn sàng vào trạm" : "Chờ mở câu tiếp theo") +
          "</h3>";
        if (!q.end && !fight) html += "<p>Đồng hồ bắt đầu khi mở câu 1.</p>";
        if (host)
          html += button(
            "open",
            "Mở câu " + (fight ? q.index - q.personal + 1 : q.index + 1),
          );
      }
      if (card && host && review) html += hostReview(q, button);
      else if (card) {
        html +=
          '<section class="question-card ' +
          (fighting ? "q-boss" : q.recovery ? "q-recovery" : "q-common") +
          '"><div class="qmeta"><span>' +
          names[card.kind] +
          " · " +
          (result ? "Đã công bố" : review ? "Đã khóa" : "Đang nhận bài") +
          "</span>" +
          (player
            ? ""
            : '<span><span id="received">' +
              q.count +
              "</span>/" +
              (fight?.roster ?? players).length +
              " đã nộp</span>") +
          "</div><h3>" +
          safe(card.text) +
          "</h3>";
        if (host && q.suggested)
          html += "<small>Gợi ý " + q.suggested + " giây</small>";
        if (card.image)
          html +=
            '<img src="' +
            card.image +
            '" alt="' +
            safe(card.alt || "").replaceAll('"', "&quot;") +
            '">';
        if (q.recovery)
          html +=
            "<p>" +
            (q.eligible === false
              ? "Em đã đúng tất cả câu chung. Câu này chỉ để ôn tập."
              : "Chỉ thưởng nếu sai hoặc bỏ lỡ ít nhất 1 câu chung tại trạm này.") +
            "</p>";
        const active = player && q.step === "open" && !q.mine && !q.waiting;
        if (active)
          html += `<form id="response" data-key="${q.station}-${q.index}">`;
        html += answerFields(card, active);
        if (active) html += "<button>Nộp bài</button></form>";
        if (player && q.waiting)
          html +=
            '<p class="paper">Em xem cả lớp đánh Boss nhé. Em chơi từ trạm tiếp theo.</p>';
        else if (player) {
          if (q.mine)
            html +=
              '<p class="paper">Đã nộp · ' +
              answerHTML(card, q.mine.value) +
              "</p>";
          else if (review) html += "<p>Em chưa nộp bài.</p>";
          if (fight && q.step === "locked")
            html +=
              "<p>Giáo viên đang duyệt đáp án. Kết quả hiện sau khi cô xác nhận.</p>";
          if (result && fight && q.mine)
            html +=
              "<h3>" +
              (q.mine.exempt
                ? "Đã được miễn phạt do lỗi kỹ thuật"
                : q.mine.correct
                  ? "Đúng · Gây " + fight.rules.damage + " sát thương"
                  : q.mine.points
                    ? "Chưa đúng · Mất " + Math.abs(q.mine.points) + " đốt"
                    : "Chưa đúng · Giữ nguyên số đốt") +
              "</h3>";
          else if (result && q.mine)
            html +=
              "<h3>" +
              (q.mine.correct ? "Chính xác" : "Chưa đúng") +
              (Number(q.mine.points) >= 0 ? " · +" : " · ") +
              q.mine.points +
              " đốt</h3>";
        }
        if (host && q.step === "open")
          html += button("lock", "Khóa nhận đáp án");
        if (result) html += solution(q);
        html += "</section>";
      }
      if (
        host &&
        !q.reviewing &&
        result &&
        (!q.expired || !!fight) &&
        q.index < (fight ? q.total : q.personal) - 1
      )
        html += button(
          "next",
          fight ? "Mở câu Boss tiếp theo" : "Câu tiếp theo",
        );
      if (host && !q.reviewing && fight && result && q.index === q.total - 1)
        html += button(
          "advance",
          q.station === (q.stationCount ?? 3) - 1
            ? "Xem tổng kết"
            : "Trạm tiếp theo · " + stations[q.station + 1],
        );
      if (
        host &&
        !q.reviewing &&
        !fight &&
        ((result && (q.index === q.personal - 1 || q.expired)) ||
          (q.expired && q.step === "ready"))
      )
        html += button("boss", "Chuẩn bị Boss");
    }
    if (host && q.reviewing && result)
      html += button("finish", "Trở về tổng kết");
    // Màn hình vẽ lại (bạn khác thoát, miễn phạt…) không làm mất bài đang làm.
    const draft = root.querySelector<HTMLFormElement>("#response"),
      kept = draft && captureAnswerDraft(draft);
    root.innerHTML = html;
    const again = root.querySelector<HTMLFormElement>("#response");
    if (again && kept && again.dataset.key === draft.dataset.key)
      restoreAnswerDraft(again, kept);
    if (host && fight && !q.reviewing) {
      const primary = root.querySelector<HTMLButtonElement>(
        '[data-op="next"],[data-op="advance"],[data-op="lock"]',
      );
      if (primary) {
        primary.classList.add("boss-main-action");
        root
          .querySelector(".battle")
          ?.insertAdjacentElement("afterend", primary);
      }
    }
    if (strike && host) root.scrollIntoView({ block: "start" });
    tick();
    const send = (data: object) => sendAction(data, current ?? q);
    root.querySelectorAll<HTMLButtonElement>("[data-op]").forEach(
      (b) =>
        (b.onclick = () => {
          const { op, id, correct, field } = b.dataset;
          // Bấm liên tục chỉ gửi một lần; nút mở lại nếu máy chủ từ chối.
          if (op === "publish") {
            b.disabled = true;
            return sendAction({ op }, current ?? q, () => (b.disabled = false));
          }
          send({ op, id, correct: correct === "true", field });
        }),
    );
    if (q.step === "done" && q.report) bindSummary(root, q.report, host, send);
    const config = root.querySelector<HTMLFormElement>("#battle-settings");
    if (config)
      config.onsubmit = (e) => {
        e.preventDefault();
        const rules = Object.fromEntries(
          Array.from(new FormData(config), ([k, v]) => [k, Number(v)]),
        );
        send({ op: "begin", rules: { ...rules, autoHP: rules.autoHP === 1 } });
      };
    const form = root.querySelector<HTMLFormElement>("#response");
    if (form && card) {
      bindAnswerFields(form, card);
      form.onsubmit = (e) => {
        e.preventDefault();
        let value: string;
        try {
          value = readAnswer(form, card);
        } catch (error) {
          return tell(
            error instanceof Error ? error.message : "Hãy kiểm tra bài làm.",
          );
        }
        send({ op: "submit", value });
      };
    }
    window.dispatchEvent(new CustomEvent("se:quiz-rendered", { detail: q }));
  });
  return (list: Player[]) => {
    players = list;
    const length = document.querySelector("#mySnakeLength");
    const own = list.find((p) => p.id === me);
    if (length && own) length.textContent = String(own.length);
  };
}
