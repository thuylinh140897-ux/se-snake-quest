// "Cách chơi": one dialog, opened by any [data-howto] button on the page.
import "./howto.css";

/** Mỗi thẻ: biểu tượng, tiêu đề, nội dung, màu nhận diện. Số liệu theo luật đang chạy. */
const points = (...lines: string[]) =>
  '<div class="howto-points">' +
  lines.map((line) => "<span>" + line + "</span>").join("") +
  "</div>";
const steps: [string, string, string, string][] = [
  [
    "🗺️",
    "Mỗi trạm có gì?",
    `<p><b>Tích lũy sức mạnh</b> (15 phút): 3 câu chung, 2 câu thử thách, 1 câu phục hồi.</p><p><b>Chiến đấu:</b> 3 câu Boss. Sau đó công bố kết quả và danh hiệu riêng của trạm.</p>`,
    "wide",
  ],
  [
    "📝",
    "Câu hỏi chung",
    "<p>Tích lũy sức mạnh bằng kiến thức nền tảng. Tất cả cùng làm.</p>" +
      points("✔ Đúng: <b>+1 đốt</b>", "✘ Sai hoặc hết giờ: không mất đốt"),
    "",
  ],
  [
    "⚡",
    "Câu hỏi thử thách",
    "<p>Tự chọn. Thử sức với câu khó hơn để kiếm thêm đốt.</p>" +
      points(
        "✔ Đúng: <b>+1 đốt</b>",
        "✘ Sai, hết giờ hoặc bỏ qua: không mất đốt",
      ),
    "challenge",
  ],
  [
    "🌱",
    "Câu hỏi phục hồi",
    `<p>Tự chọn, ai cũng được làm. Rắn càng ít đốt, thưởng càng lớn.</p><table><thead><tr><th scope="col">Đốt đang có</th><th scope="col">Trả lời đúng</th></tr></thead><tbody><tr><td>0 đốt</td><td><b>+3 đốt</b></td></tr><tr><td>1–2 đốt</td><td><b>+2 đốt</b></td></tr><tr><td>Từ 3 đốt</td><td><b>+1 đốt</b></td></tr></tbody></table>` +
      points("✘ Sai, hết giờ hoặc bỏ qua: không mất đốt"),
    "recovery",
  ],
  [
    "⚔️",
    "Đánh Boss",
    "<p>Cả lớp cùng hạ Boss và chinh phục danh hiệu của trạm. Cô xác nhận đáp án rồi mới tính sát thương.</p>" +
      points(
        "✔ Đúng: gây <b>10 sát thương</b>",
        "✘ Sai lần 1, 2, 3: mất <b>1, 2, 3 đốt</b>. Sai lần 3 rắn bị hạ, trở lại ở trạm sau",
        "Bỏ trống: không mất đốt, không gây sát thương",
        "🏆 Thắng Boss: mỗi bạn <b>+2 đốt</b>",
      ),
    "boss",
  ],
  [
    "🐍",
    "Đốt khởi đầu và chuyển trạm",
    points(
      "Cô chọn <b>1 hoặc 3 đốt</b> khởi đầu",
      "Còn đốt: giữ nguyên khi chuyển trạm",
      "Hết đốt: được cấp <b>1 đốt</b> khi bắt đầu trạm mới",
    ),
    "",
  ],
  [
    "🚪",
    "Thoát và vào lại",
    points(
      "Mất mạng hoặc tắt trang: vào lại phòng, chơi tiếp với số đốt đã lưu",
      "Không nhận lại đốt khởi đầu",
      "Bấm <b>Thoát lượt chơi</b> là kết thúc lượt của em, không giúp có thêm đốt",
    ),
    "",
  ],
  [
    "👑",
    "Danh hiệu",
    points(
      "<b>Danh hiệu trạm:</b> bạn đã gây sát thương trong trận cả lớp thắng Boss",
      "<b>Vua rắn:</b> nhiều đốt nhất khi cô kết thúc game. Bằng nhau thì cùng nhận",
    ),
    "king wide",
  ],
];

const dialog = document.createElement("dialog");
dialog.className = "sheet howto";
dialog.setAttribute("aria-labelledby", "howto-title");
dialog.innerHTML = `<div class="sheet-body"><div class="sheet-top"><h2 id="howto-title">Thể lệ game</h2><button type="button" class="sheet-close" aria-label="Đóng">✕</button></div>
<ol>${steps.map(([icon, title, body, look]) => `<li class="${look}"><span class="howto-icon" aria-hidden="true">${icon}</span><div><h3>${title}</h3>${body}</div></li>`).join("")}</ol>
<button type="button" class="sheet-done">Đã hiểu</button></div>`;
document.body.append(dialog);
bindSheet(dialog);

/** Close a dialog from its buttons or by tapping the dark area around it. */
export function bindSheet(sheet: HTMLDialogElement) {
  sheet.addEventListener("click", (event) => {
    const target = event.target as Element;
    if (target === sheet || target.closest(".sheet-close, .sheet-done"))
      sheet.close();
  });
}

const opener = document.createElement("button");
opener.type = "button";
opener.className = "howto-open";
opener.dataset.howto = "";
opener.innerHTML = '<span aria-hidden="true">📖 </span>Cách chơi';
document.querySelector("header #role")?.after(opener);

document.addEventListener("click", (event) => {
  if (!(event.target as Element).closest?.("[data-howto]") || dialog.open)
    return;
  dialog.showModal();
  dialog.scrollTop = 0;
});
