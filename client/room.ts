// Teacher's room tools: "Mời tham gia" (QR, code, link) and "Kết thúc game".
import QRCode from "qrcode";
import type { QuizView } from "../shared.ts";
import { bindSheet } from "./howto.ts";
import "./room.css";

export const inviteButton = () =>
  '<button type="button" class="invite-open" data-invite>📱 Mời tham gia</button>';
export const endButton = (label = "Kết thúc game", cls = "") =>
  `<button type="button" class="${cls}" data-end-game>${label}</button>`;

export function drawInvite(canvas: HTMLCanvasElement, url: string) {
  QRCode.toCanvas(canvas, url, { width: 192, margin: 2 });
}

function sheet(name: string, title: string, body: string) {
  const dialog = document.createElement("dialog");
  dialog.className = "sheet " + name;
  dialog.setAttribute("aria-labelledby", name + "-title");
  dialog.innerHTML = `<div class="sheet-body"><div class="sheet-top"><h2 id="${name}-title">${title}</h2><button type="button" class="sheet-close" aria-label="Đóng">✕</button></div>${body}</div>`;
  document.body.append(dialog);
  bindSheet(dialog);
  return dialog;
}

export function setupRoom(room: {
  code: string;
  url: () => string;
  /** `skip` is how many ungraded answers the teacher agreed to leave out. */
  end: (skip: number, done: (error: string) => void) => void;
  close: () => void;
}) {
  let quiz: QuizView | undefined,
    playing = false;
  const invite = sheet(
      "invite",
      "Mời tham gia",
      `<canvas></canvas><b class="invite-code">${room.code}</b><p class="invite-url"></p><p>Bạn vào muộn nhận 3 đốt và chơi từ câu hoặc trạm tiếp theo.</p>`,
    ),
    end = sheet(
      "end-game",
      "Kết thúc game?",
      '<div class="end-text"></div><p class="end-error" role="alert"></p><div class="end-actions"><button type="button" class="sheet-done"></button><button type="button" class="end-confirm"></button></div>',
    );
  const opener = document.createElement("button");
  opener.type = "button";
  opener.className = "end-open";
  opener.dataset.endGame = "";
  opener.textContent = "Kết thúc game";
  document.querySelector("header")!.append(opener);
  document.body.classList.add("teaching");

  const cancel = end.querySelector<HTMLButtonElement>(".sheet-done")!,
    confirm = end.querySelector<HTMLButtonElement>(".end-confirm")!,
    text = end.querySelector<HTMLElement>(".end-text")!,
    error = end.querySelector<HTMLElement>(".end-error")!;
  function describe() {
    const pending = playing ? (quiz?.pending ?? 0) : 0,
      notes: string[] = [];
    if (!playing)
      notes.push("Game chưa bắt đầu. Kết thúc lúc này sẽ đóng phòng.");
    else {
      if (pending)
        notes.push(
          `<b class="end-warning">Còn ${pending} bài chưa duyệt.</b> Nếu bỏ qua, các bài này không được cộng đốt hay sát thương.`,
        );
      if (quiz?.stationTask?.phase === "working")
        notes.push("Cả lớp đang làm bài. Bài chưa nộp sẽ không được tính.");
      if (quiz?.battle && ["open", "locked"].includes(quiz.step))
        notes.push("Câu Boss đang mở chưa chốt nên sẽ không được tính.");
      notes.push(
        "Kết thúc game sẽ dừng đồng hồ, khóa trả lời, khóa tham gia phòng và công bố Vua rắn. Số đốt đã cộng được giữ nguyên.",
      );
    }
    text.innerHTML = notes.map((note) => `<p>${note}</p>`).join("");
    cancel.textContent = pending ? "Quay lại duyệt bài" : "Tiếp tục chơi";
    confirm.textContent = !playing
      ? "Kết thúc và đóng phòng"
      : pending
        ? `Bỏ qua ${pending} bài và kết thúc`
        : "Kết thúc game";
    confirm.dataset.skip = String(pending);
  }
  confirm.onclick = () => {
    if (!playing) {
      end.close();
      return room.close();
    }
    confirm.disabled = true;
    room.end(Number(confirm.dataset.skip), (message) => {
      confirm.disabled = false;
      error.textContent = message;
      if (!message) end.close();
    });
  };
  document.addEventListener("click", (event) => {
    const target = event.target as Element;
    if (target.closest?.("[data-invite]") && !invite.open) {
      const url = room.url();
      invite.querySelector(".invite-url")!.textContent = url;
      drawInvite(invite.querySelector("canvas")!, url);
      invite.showModal();
    }
    if (target.closest?.("[data-end-game]") && !end.open) {
      error.textContent = "";
      describe();
      end.showModal();
    }
  });
  return (state: { quiz?: QuizView; playing: boolean; closed?: boolean }) => {
    quiz = state.quiz;
    playing = state.playing;
    const over = !!state.closed || quiz?.step === "done" || !!quiz?.reviewing;
    opener.hidden = over;
    document.body.classList.toggle("game-over", over);
    if (over) {
      invite.close();
      end.close();
    } else if (end.open) describe();
  };
}
