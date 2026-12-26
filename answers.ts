import type { Field, Prompt, Submission } from "./shared.ts";
import type { Card } from "./questions.ts";
export const structuredKinds = [
  "multi",
  "statements",
  "matching",
  "ordering",
  "blanks",
];
const numeric = /^[+-]?\d+(?:[.,]\d+)?$/;
const toNumber = (s: string) => Number(s.replace(",", "."));
function list(value: string): string[] | undefined {
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed) && parsed.every((v) => typeof v === "string"))
      return parsed;
  } catch {}
}
/** Phần câu hỏi được phép gửi cho học sinh; không bao giờ kèm đáp án hay `key`. */
export const promptOf = ({
  kind,
  text,
  parts,
  options,
  image,
  alt,
  fields,
}: Prompt): Prompt => ({ kind, text, parts, options, image, alt, fields });

/** Số ô phải trả lời trong một phần. */
export const slots = (f: Field) =>
  f.type === "pick"
    ? (f.count ?? 1)
    : f.type === "order"
      ? f.options!.length
      : f.type === "table"
        ? f.rows!.length * f.cols!.length
        : (f.rows?.length ?? 1);
function validPart(f: Field, values: string[]) {
  if (values.length !== slots(f)) return false;
  if (f.type === "number") return numeric.test(values[0]);
  if (f.type === "text" || f.type === "essay")
    return values.every((v) => v.trim() && v.length <= 1200);
  if (values.some((v) => !f.options!.includes(v))) return false;
  return (
    f.type === "group" ||
    f.type === "table" ||
    !!f.reuse ||
    new Set(values).size === values.length
  );
}
/** Bài làm của câu nhiều phần: mỗi phần là một danh sách giá trị. */
export function partValues(card: Prompt, value: string) {
  if (!card.fields || !value || value.length > 2000) return;
  try {
    const parsed = JSON.parse(value);
    if (
      Array.isArray(parsed) &&
      parsed.length === card.fields.length &&
      parsed.every(
        (v, i) =>
          Array.isArray(v) &&
          v.every((s) => typeof s === "string") &&
          validPart(card.fields![i], v),
      )
    )
      return parsed as string[][];
  } catch {}
}
export function validAnswer(card: Prompt, value: string) {
  if (card.fields) return !!partValues(card, value);
  if (!value || value.length > 1200) return false;
  if (!structuredKinds.includes(card.kind))
    return !card.options || card.options.includes(value);
  const values = list(value);
  if (!values?.length || values.some((v) => !v.trim() || v.length > 500))
    return false;
  if (card.kind === "statements")
    return (
      values.length === card.parts?.length &&
      values.every((v) => v === "Đúng" || v === "Sai")
    );
  if (card.kind === "blanks") return values.length === card.parts?.length;
  if (
    values.some((v) => !card.options?.includes(v)) ||
    new Set(values).size !== values.length
  )
    return false;
  if (card.kind === "multi")
    return values.length <= (card.options?.length ?? 0);
  return (
    values.length ===
    (card.kind === "matching" ? card.parts?.length : card.options?.length)
  );
}
const normalize = (value: string) =>
  value.normalize("NFC").trim().toLocaleLowerCase("vi").replace(/\s+/g, " ");
/** P₂O₅ và P2O5 là một; mỗi ô có thể có nhiều cách viết, ngăn bằng |. */
const plain = (value: string) => normalize(value.normalize("NFKC"));
function checkPart(f: Field, key: string[] | null, values: string[]) {
  if (!key) return null;
  if (f.type === "number") return toNumber(values[0]) === toNumber(key[0]);
  if (f.type === "pick") return key.every((v) => values.includes(v));
  if (f.type !== "text") return key.every((v, i) => v === values[i]);
  const fits = (accepted: string, v: string) =>
    accepted.split("|").map(plain).includes(plain(v));
  if (!f.swap) return key.every((v, i) => fits(v, values[i]));
  const rest = [...values];
  return key.every((v) => {
    const at = rest.findIndex((one) => fits(v, one));
    if (at >= 0) rest.splice(at, 1);
    return at >= 0;
  });
}
/** Kết quả từng phần: đúng, sai, hoặc null khi phần đó cần giáo viên chấm. */
export function partChecks(card: Card, value: string) {
  return partValues(card, value)?.map((values, i) =>
    checkPart(card.fields![i], card.key?.[i] ?? null, values),
  );
}
/** Kèm kết quả từng phần cho màn hình giáo viên; không dùng cho học sinh. */
export const withChecks = (card: Card, papers: Record<string, Submission>) =>
  card.fields && card.fields.length > 1
    ? Object.fromEntries(
        Object.entries(papers).map(([id, a]) => [
          id,
          { ...a, checks: partChecks(card, a.value) },
        ]),
      )
    : papers;
export function gradeAnswer(card: Card, value: string): boolean | null {
  if (card.fields) {
    const checks = partChecks(card, value);
    // Câu có phần tự luận chờ giáo viên quyết định cho cả câu.
    return !checks
      ? false
      : checks.includes(null)
        ? null
        : checks.every(Boolean);
  }
  if (card.kind === "essay") return null;
  if (structuredKinds.includes(card.kind)) {
    const actual = list(value),
      expected = list(card.answer);
    if (
      !actual ||
      !expected ||
      !validAnswer(card, value) ||
      actual.length !== expected.length
    )
      return false;
    if (card.kind === "multi") return expected.every((v) => actual.includes(v));
    if (card.kind === "blanks")
      return expected.every((v, i) => normalize(v) === normalize(actual[i]));
    return expected.every((v, i) => v === actual[i]);
  }
  if (card.kind === "number")
    return numeric.test(value) && toNumber(value) === toNumber(card.answer);
  if (card.accepted?.length)
    return (
      value === card.answer ||
      card.accepted.map(normalize).includes(normalize(value))
    );
  return value === card.answer;
}
/** Lỗi trong dữ liệu tương tác của một câu, hoặc chuỗi rỗng. */
export function fieldIssue(card: Card) {
  const { fields, key } = card;
  if (fields === undefined) return key === undefined ? "" : "Thiếu ô trả lời.";
  const texts = (v: unknown, min: number) =>
    Array.isArray(v) &&
    v.length >= min &&
    v.length <= 10 &&
    v.every((s) => typeof s === "string" && s.trim() && s.length <= 500) &&
    new Set(v).size === v.length;
  if (
    !Array.isArray(fields) ||
    !fields.length ||
    fields.length > 8 ||
    !Array.isArray(key) ||
    key.length !== fields.length
  )
    return "Dữ liệu tương tác chưa đủ.";
  for (const [i, f] of fields.entries()) {
    const choosing = ["pick", "order", "match", "group", "table"].includes(
        f?.type,
      ),
      rows = ["match", "group", "table"].includes(f?.type);
    if (
      !f ||
      (!choosing && !["number", "text", "essay"].includes(f.type)) ||
      (choosing && !texts(f.options, 2)) ||
      ((rows || f.rows !== undefined) && !texts(f.rows, 1)) ||
      (f.type === "table" && !texts(f.cols, 1)) ||
      (f.type === "pick" &&
        (!Number.isInteger(slots(f)) ||
          slots(f) < 1 ||
          slots(f) >= f.options!.length)) ||
      (key[i] === null
        ? !["essay", "text"].includes(f.type)
        : f.type === "essay" || !texts([...new Set(key[i])], 1)) ||
      (key[i] && !validPart(f, key[i]!))
    )
      return "Dữ liệu tương tác không hợp lệ ở phần " + (i + 1) + ".";
  }
  return "";
}
