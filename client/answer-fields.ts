import type { Prompt } from "../shared.ts";
import "./answer-fields.css";

const esc = (v: unknown) =>
  String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const structured = new Set([
  "multi",
  "statements",
  "matching",
  "ordering",
  "blanks",
]);
export function answerFields(card: Prompt, active = true) {
  const options = card.options ?? [],
    parts = card.parts ?? [];
  if (
    card.kind === "choice" ||
    card.kind === "boolean" ||
    card.kind === "multi"
  ) {
    const multi = card.kind === "multi";
    return `${multi ? '<p class="answer-help">Chọn tất cả phương án em cho là đúng.</p>' : ""}<div class="choices ${multi ? "answer-multi" : ""}">${options.map((v, i) => `<label>${active ? `<input type="${multi ? "checkbox" : "radio"}" name="value" value="${i}" ${multi ? "" : "required"}>` : ""}<b>${String.fromCharCode(65 + i)}</b><span>${esc(v)}</span></label>`).join("")}</div>`;
  }
  if (
    card.kind === "statements" ||
    card.kind === "matching" ||
    card.kind === "blanks"
  ) {
    const choices = card.kind === "statements" ? ["Đúng", "Sai"] : options;
    return `<div class="answer-parts">${parts.map((part, i) => `<label class="answer-part"><span><b>${i + 1}.</b> ${esc(part || `Chỗ trống ${i + 1}`)}</span>${active ? (card.kind === "blanks" ? `<input name="a${i}" type="text" maxlength="500" required aria-label="Chỗ trống ${i + 1}" autocomplete="off">` : `<select name="a${i}" required aria-label="${card.kind === "matching" ? "Ghép ý" : "Nhận định"} ${i + 1}"><option value="">Chọn ${card.kind === "matching" ? "ý phù hợp" : "đúng hoặc sai"}…</option>${choices.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join("")}</select>`) : `<em>${card.kind === "statements" ? "Đúng / Sai" : card.kind === "blanks" ? "________________" : "Ghép với ý phù hợp"}</em>`}</label>`).join("")}</div>${card.kind === "matching" && !active ? `<div class="answer-read-options">${options.map((v, i) => `<p><b>${String.fromCharCode(65 + i)}.</b> ${esc(v)}</p>`).join("")}</div>` : ""}`;
  }
  if (card.kind === "ordering")
    return `<p class="answer-help">${active ? "Chọn thứ tự cho từng mục, mỗi vị trí dùng một lần." : "Sắp xếp các mục sau theo thứ tự đúng."}</p><div class="answer-parts">${options.map((v, i) => `<label class="answer-part"><span><b>${String.fromCharCode(65 + i)}.</b> ${esc(v)}</span>${active ? `<select name="a${i}" required aria-label="Thứ tự mục ${i + 1}"><option value="">Vị trí…</option>${options.map((_, j) => `<option value="${j + 1}">${j + 1}</option>`).join("")}</select>` : ""}</label>`).join("")}</div>`;
  if (card.kind === "number" && parts[0])
    return active
      ? `<div class="answer-unit"><input name="value" type="text" inputmode="decimal" maxlength="40" required aria-label="Bài làm" autocomplete="off" placeholder="Nhập số…"><b>${esc(parts[0])}</b></div>`
      : "";
  return active
    ? `<textarea name="value" maxlength="1200" required rows="${card.kind === "essay" ? 5 : 2}" aria-label="Bài làm" placeholder="Nhập câu trả lời của em…"></textarea>`
    : "";
}
export function readAnswer(form: HTMLFormElement, card: Prompt) {
  const data = new FormData(form),
    options = card.options ?? [],
    parts = card.parts ?? [];
  if (card.kind === "choice" || card.kind === "boolean") {
    const raw = data.get("value");
    if (raw === null) throw Error("Hãy chọn câu trả lời.");
    return options[Number(raw)] ?? "";
  }
  if (!structured.has(card.kind)) {
    const raw = String(data.get("value") ?? "").trim();
    if (!raw) throw Error("Hãy nhập câu trả lời.");
    return raw;
  }
  let values: string[] = [];
  if (card.kind === "multi") {
    values = data
      .getAll("value")
      .map((v) => options[Number(v)])
      .filter((v): v is string => typeof v === "string");
    if (!values.length) throw Error("Hãy chọn ít nhất một phương án.");
  } else if (card.kind === "ordering") {
    const positions = options.map((_, i) => Number(data.get("a" + i)));
    if (
      positions.some(
        (n) => !Number.isInteger(n) || n < 1 || n > options.length,
      ) ||
      new Set(positions).size !== options.length
    )
      throw Error("Mỗi mục cần một vị trí khác nhau.");
    values = options
      .map((v, i) => ({ v, position: positions[i] }))
      .sort((a, b) => a.position - b.position)
      .map((p) => p.v);
  } else {
    values = parts.map((_, i) => String(data.get("a" + i) ?? "").trim());
    if (!values.length || values.some((v) => !v))
      throw Error("Hãy hoàn thành tất cả các ý trước khi nộp.");
    if (card.kind === "matching" && new Set(values).size !== values.length)
      throw Error("Mỗi ý ghép cần một phương án khác nhau.");
  }
  const value = JSON.stringify(values);
  if (value.length > 1200)
    throw Error("Bài làm quá dài. Em hãy trả lời ngắn gọn hơn.");
  return value;
}
export function formatAnswer(value: unknown) {
  if (typeof value !== "string") return String(value ?? "");
  try {
    const items = JSON.parse(value);
    if (Array.isArray(items) && items.every((v) => typeof v === "string"))
      return items.map((v, i) => `${i + 1}. ${v}`).join(" · ");
  } catch {}
  return value;
}
export function captureAnswerDraft(form: HTMLFormElement) {
  return [...new FormData(form)].flatMap(([k, v]) =>
    typeof v === "string" ? [[k, v] as [string, string]] : [],
  );
}
export function restoreAnswerDraft(
  form: HTMLFormElement,
  entries: [string, string][],
) {
  for (const field of form.querySelectorAll<
    HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
  >("input[name],select[name],textarea[name]")) {
    const values = entries
      .filter(([name]) => name === field.name)
      .map(([, value]) => value);
    if (
      field instanceof HTMLInputElement &&
      (field.type === "radio" || field.type === "checkbox")
    )
      field.checked = values.includes(field.value);
    else if (values.length) field.value = values[0];
  }
}
