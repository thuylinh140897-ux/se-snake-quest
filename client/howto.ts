// "Cách chơi": one dialog, opened by any [data-howto] button on the page.
import "./howto.css";

const steps: [string, string, string][] = [
  [
    "🐍",
    "Bắt đầu",
    "<p>Mỗi bạn có một con rắn dài <b>5 đốt</b>. Cô chọn một trạm trên bản đồ, cả lớp cùng chơi trạm đó. Hết trạm, rắn giữ nguyên số đốt để đi tiếp.</p>",
  ],
  [
    "📝",
    "Làm bài tại trạm",
    `<p>Mỗi trạm có <b>15 phút</b>. Làm 3 câu bắt buộc trước, sau đó tự chọn các câu còn lại.</p>
<table><thead><tr><th scope="col">Loại câu</th><th scope="col">Số câu</th><th scope="col">Trả lời đúng</th></tr></thead><tbody>
<tr><td>Bắt buộc</td><td>3</td><td><b>+1 đốt</b> mỗi câu</td></tr>
<tr><td>Thử thách</td><td>2</td><td><b>+2 đốt</b> mỗi câu</td></tr>
<tr><td>Phục hồi</td><td>1</td><td><b>+1 đốt</b>, chỉ khi em có câu bắt buộc sai hoặc bỏ lỡ</td></tr>
</tbody></table>
<p>Câu bắt buộc có đồng hồ riêng, hết giờ sẽ tự chuyển câu. Sai hoặc bỏ trống ở trạm <b>không bị trừ đốt</b>. Hết giờ, cô chữa bài cùng cả lớp.</p>`,
  ],
  [
    "⚔️",
    "Đánh Boss",
    "<p>Cả lớp cùng trả lời <b>3 câu</b>, xem đồng hồ của từng câu. Mỗi bạn trả lời đúng gây <b>10 sát thương</b>. Boss hết HP là cả lớp thắng, nhưng vẫn chơi đủ 3 câu.</p>",
  ],
  [
    "💥",
    "Trả lời sai khi đánh Boss",
    "<p>Sai lần 1 mất <b>1 đốt</b>, lần 2 mất <b>2 đốt</b>, lần 3 mất <b>3 đốt</b> và rắn bị hạ. Rắn luôn còn ít nhất 1 đốt và trở lại ở trạm sau. Bỏ trống thì không mất đốt, nhưng cũng không gây sát thương.</p>",
  ],
  ["🏆", "Thắng Boss", "<p>Mỗi bạn được thưởng thêm <b>2 đốt</b>.</p>"],
  [
    "👑",
    "Danh hiệu",
    "<p><b>Dũng sĩ:</b> bạn đã gây sát thương trong trận cả lớp thắng Boss.<br><b>Vua rắn:</b> bạn có rắn dài nhất khi kết thúc trạm. Bằng nhau thì cùng nhận.</p>",
  ],
];

const dialog = document.createElement("dialog");
dialog.className = "sheet howto";
dialog.setAttribute("aria-labelledby", "howto-title");
dialog.innerHTML = `<div class="sheet-body"><div class="sheet-top"><h2 id="howto-title">Cách chơi</h2><button type="button" class="sheet-close" aria-label="Đóng">✕</button></div>
<ol>${steps.map(([icon, title, body]) => `<li><span class="howto-icon" aria-hidden="true">${icon}</span><div><h3>${title}</h3>${body}</div></li>`).join("")}</ol>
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
