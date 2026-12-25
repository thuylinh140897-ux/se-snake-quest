// Teacher's "Xuất PDF ôn tập" dialog, opened by any [data-study-pdf] button.
import type { Socket } from "socket.io-client";
import type { StudySet } from "../shared.ts";
import { download } from "./sheets.ts";
import { bindSheet } from "./howto.ts";
import "./study.css";

export const studyButton = (extra = "") =>
  `<button type="button" class="study-open ${extra}" data-study-pdf>📄 Xuất PDF ôn tập</button>`;

export function setupStudy(socket: Socket, code: string) {
  const dialog = document.createElement("dialog");
  dialog.className = "sheet study";
  dialog.setAttribute("aria-labelledby", "study-title");
  dialog.innerHTML = `<div class="sheet-body"><div class="sheet-top"><h2 id="study-title">Xuất PDF ôn tập</h2><button type="button" class="sheet-close" aria-label="Đóng">✕</button></div>
<div class="study-form"><fieldset><legend>Lấy câu hỏi của</legend>
<label><input type="radio" name="study-range" value="played"><span></span></label>
<label><input type="radio" name="study-range" value="all"><span></span></label></fieldset>
<label><input type="checkbox" name="study-answers" checked><span>Kèm đáp án và giải thích ở cuối file</span></label>
<p class="study-status" role="status"></p><button type="button" class="study-save">Tải file PDF</button></div></div>`;
  document.body.append(dialog);
  bindSheet(dialog);
  const pick = <T extends HTMLElement>(s: string) =>
    dialog.querySelector<T>(s)!;
  const played = pick<HTMLInputElement>('[value="played"]'),
    all = pick<HTMLInputElement>('[value="all"]'),
    answers = pick<HTMLInputElement>('[name="study-answers"]'),
    status = pick(".study-status"),
    save = pick<HTMLButtonElement>(".study-save");
  let set: StudySet | undefined;

  const describe = (stations: StudySet["stations"]) =>
    `${stations.length} trạm, ${stations.reduce((n, s) => n + s.items.length, 0)} câu`;
  function open() {
    set = undefined;
    save.disabled = true;
    status.textContent = "Đang lấy câu hỏi…";
    if (!dialog.open) dialog.showModal();
    socket
      .timeout(15000)
      .emit(
        "study:questions",
        (err: Error | null, out: StudySet & { error?: string }) => {
          if (err || out.error) {
            status.textContent =
              out?.error || "Chưa lấy được câu hỏi. Kiểm tra mạng rồi mở lại.";
            return;
          }
          set = out;
          const done = out.stations.filter((s) => s.played);
          played.nextElementSibling!.textContent = done.length
            ? `Các trạm đã chơi (${describe(done)})`
            : "Các trạm đã chơi (chưa có trạm nào)";
          all.nextElementSibling!.textContent = `Tất cả các trạm (${describe(out.stations)})`;
          played.disabled = !done.length;
          played.checked = !!done.length;
          all.checked = !done.length;
          status.textContent = "";
          save.disabled = false;
        },
      );
  }
  save.onclick = async () => {
    if (!set) return;
    save.disabled = true;
    status.textContent = "Đang tạo file, chờ một chút nhé…";
    try {
      const { studyPdf } = await import("./study-pdf.ts");
      const out = await studyPdf(
        {
          stations: played.checked
            ? set.stations.filter((s) => s.played)
            : set.stations,
        },
        answers.checked,
      );
      download(
        `On-tap-KHTN-${out.grade}-${code}${answers.checked ? "" : "-chi-cau-hoi"}.pdf`,
        out.blob,
      );
      status.textContent =
        `Đã tải file ${out.count} câu. Mở mục Tải xuống của trình duyệt để lấy file.` +
        (out.missing ? ` Có ${out.missing} hình chưa đưa được vào file.` : "");
    } catch (error) {
      console.error(error);
      status.textContent = "Chưa tạo được file. Hãy thử lại.";
    } finally {
      save.disabled = false;
    }
  };
  document.addEventListener("click", (event) => {
    if ((event.target as Element).closest?.("[data-study-pdf]")) open();
  });
}
