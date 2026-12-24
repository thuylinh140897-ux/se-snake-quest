import type { Prompt } from "./shared.ts";
import type { Card } from "./questions.ts";
export const structuredKinds = [
  "multi",
  "statements",
  "matching",
  "ordering",
  "blanks",
];
function list(value: string): string[] | undefined {
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed) && parsed.every((v) => typeof v === "string"))
      return parsed;
  } catch {}
}
export function validAnswer(card: Prompt, value: string) {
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
export function gradeAnswer(card: Card, value: string): boolean | null {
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
    return (
      /^[+-]?\d+(?:[.,]\d+)?$/.test(value) &&
      Number(value.replace(",", ".")) === Number(card.answer.replace(",", "."))
    );
  if (card.accepted?.length)
    return (
      value === card.answer ||
      card.accepted.map(normalize).includes(normalize(value))
    );
  return value === card.answer;
}
