// Thẻ duyệt đáp án của giáo viên, dùng chung cho câu trong trạm, câu Boss và lượt củng cố.
import type { Prompt, Submission } from "../shared.ts";
import { answerFields, formatAnswer } from "./answer-fields.ts";
import "./review.css";

const esc = (v: unknown) =>
  String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
export const signed = (n: number) =>
  (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n) + " đốt";

export function answerStatus(a?: Partial<Submission>, reviewer = "giáo viên") {
  return !a
    ? "Chưa trả lời"
    : a.skipped
      ? "Bỏ qua"
      : a.exempt
        ? "Miễn phạt kỹ thuật"
        : a.correct === null || a.correct === undefined
          ? `Chờ ${reviewer} chấm`
          : a.correct
            ? "Đúng"
            : "Chưa đúng";
}
/** Một học sinh: tên, bài làm, trạng thái và số đốt thực tế (hoặc dự kiến). */
export function studentRow(
  name: string,
  a: Partial<Submission> | undefined,
  effect: string,
  controls = "",
) {
  const state = !a
    ? "none"
    : a.skipped
      ? "skipped"
      : a.exempt
        ? "none"
        : a.correct === null || a.correct === undefined
          ? "pending"
          : a.correct
            ? "right"
            : "wrong";
  return `<div class="review-row" data-state="${state}"><b>${esc(name)}</b><p>${esc(a && !a.skipped ? formatAnswer(a.value) : "—")}</p><span class="review-mark">${answerStatus(a)}${effect ? ` · ${effect}` : ""}</span>${controls}</div>`;
}
function standardAnswer(prompt: Prompt, answer: string) {
  const at = ["choice", "boolean"].includes(prompt.kind)
    ? (prompt.options ?? []).indexOf(answer)
    : -1;
  return (
    (at < 0 ? "" : String.fromCharCode(65 + at) + ". ") + formatAnswer(answer)
  );
}
export function reviewCard(card: {
  label: string;
  status: string;
  prompt: Prompt;
  /** Bỏ trống khi giáo viên đang ẩn đáp án. */
  answer?: string;
  rows: string;
  after?: string;
  actions?: string;
  attributes?: string;
}) {
  const { prompt } = card;
  return `<section class="review-card" ${card.attributes ?? ""}><div class="review-head"><small>${esc(card.label)}</small><span class="review-status">${esc(card.status)}</span></div>
<div class="review-question"><h3>${esc(prompt.text)}</h3>${prompt.image ? `<img src="${esc(prompt.image)}" alt="${esc(prompt.alt || "Hình minh họa câu hỏi")}">` : ""}${answerFields(prompt, false)}</div>
<div class="review-answer"><small>ĐÁP ÁN CHUẨN</small><p>${card.answer === undefined ? "Đang ẩn" : esc(standardAnswer(prompt, card.answer))}</p></div>
${card.rows ? `<div class="review-students"><small>CÂU TRẢ LỜI CỦA HỌC SINH</small>${card.rows}</div>` : ""}${card.after ?? ""}${card.actions ? `<div class="review-actions">${card.actions}</div>` : ""}</section>`;
}
