// Ô trả lời dùng chung cho mọi câu hỏi của KHTN 7, KHTN 9 và Boss.
// Mọi lựa chọn nằm trong ô nhập có tên, nên bài đang làm được giữ khi màn hình vẽ lại.
import type { Field, Prompt } from "../shared.ts";
import { slots } from "../answers.ts";
import "./answer-fields.css";

const esc = (v: unknown) =>
  String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const letter = (i: number) => String.fromCharCode(65 + i);
const TF = ["Đúng", "Sai"];
/** Cách trả lời của câu không có `fields`, suy ra từ loại câu. */
function legacyField(card: Prompt): Field {
  const { options = [], parts = [] } = card;
  switch (card.kind) {
    case "choice":
    case "boolean":
      return { type: "pick", options };
    case "multi":
      return { type: "pick", options, count: 0 };
    case "statements":
      return { type: "group", rows: parts, options: TF };
    case "matching":
      return parts.length > 1
        ? { type: "match", rows: parts, options }
        : { type: "pick", label: parts[0], options };
    case "ordering":
      return { type: "order", options };
    case "blanks":
      return { type: "text", rows: parts };
    case "number":
      return { type: "number", unit: parts[0] };
    case "short":
      return { type: "text" };
    default:
      return { type: "essay", lines: 5 };
  }
}
const fieldsOf = (card: Prompt) => card.fields ?? [legacyField(card)];
/** Tên ô nhập: phần thứ j, dòng thứ i. */
const nameOf = (card: Prompt, j: number, i?: number) =>
  card.fields
    ? `f${j}` + (i === undefined ? "" : `_${i}`)
    : i === undefined
      ? "value"
      : `a${i}`;

function readOnly(card: Prompt) {
  if (card.fields) return "";
  const { options = [], parts = [] } = card;
  if (["choice", "boolean", "multi"].includes(card.kind))
    return `${card.kind === "multi" ? '<p class="answer-help">Chọn tất cả phương án em cho là đúng.</p>' : ""}<div class="choices">${options.map((v, i) => `<label><b>${letter(i)}</b><span>${esc(v)}</span></label>`).join("")}</div>`;
  if (["statements", "matching", "blanks"].includes(card.kind))
    return `<div class="answer-parts">${parts.map((part, i) => `<label class="answer-part"><span><b>${i + 1}.</b> ${esc(part || `Chỗ trống ${i + 1}`)}</span><em>${card.kind === "statements" ? "Đúng / Sai" : card.kind === "blanks" ? "________________" : "Ghép với ý phù hợp"}</em></label>`).join("")}</div>${card.kind === "matching" ? `<div class="answer-read-options">${options.map((v, i) => `<p><b>${letter(i)}.</b> ${esc(v)}</p>`).join("")}</div>` : ""}`;
  if (card.kind === "ordering")
    return `<p class="answer-help">Sắp xếp các mục sau theo thứ tự đúng.</p><div class="answer-parts">${options.map((v, i) => `<label class="answer-part"><span><b>${letter(i)}.</b> ${esc(v)}</span></label>`).join("")}</div>`;
  return "";
}
const radios = (name: string, options: string[], label: string) =>
  `<div class="answer-picks" role="radiogroup" aria-label="${esc(label)}">${options.map((v, i) => `<label><input type="radio" name="${name}" value="${i}"><span>${esc(v)}</span></label>`).join("")}</div>`;
const hidden = (name: string) =>
  `<input type="hidden" name="${name}" value="">`;
const reset = `<button type="button" class="answer-reset quiet" data-answer-reset>↺ Làm lại phần này</button>`;

function control(card: Prompt, f: Field, j: number) {
  const { options = [], rows = [] } = f,
    name = (i?: number) => nameOf(card, j, i);
  if (f.type === "pick") {
    const count = f.count ?? 1,
      many = count !== 1,
      lettered = ["choice", "boolean", "multi"].includes(card.kind);
    return `${many ? `<p class="answer-help">${count ? `Chọn đúng ${count} phương án · <b data-answer-count></b>` : "Chọn tất cả phương án em cho là đúng."}</p>` : ""}<div class="choices ${lettered ? "" : options.every((v) => v.length < 5) ? "answer-chips" : "answer-tiles"}">${options.map((v, i) => `<label><input type="${many ? "checkbox" : "radio"}" name="${name()}" value="${i}">${lettered ? `<b>${letter(i)}</b>` : ""}<span>${esc(v)}</span></label>`).join("")}</div>`;
  }
  if (f.type === "group")
    return `<div class="answer-parts">${rows.map((row, i) => `<div class="answer-part answer-row"><span>${card.fields ? "" : `<b>${i + 1}.</b> `}${esc(row)}</span>${radios(name(i), options, row)}</div>`).join("")}</div>`;
  if (f.type === "table")
    return `<table class="answer-table"><thead><tr><td></td>${f.cols!.map((c) => `<th scope="col">${esc(c)}</th>`).join("")}</tr></thead><tbody>${rows.map((row, r) => `<tr><th scope="row">${esc(row)}</th>${f.cols!.map((c, k) => `<td>${radios(name(r * f.cols!.length + k), options, row + ", " + c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  if (f.type === "match")
    return `<p class="answer-help">Chạm một ý bên trái, rồi chạm ý phù hợp bên phải. Chạm lại cặp đã ghép để bỏ. · <b data-answer-count></b></p><div class="answer-match" ${f.reuse ? "data-reuse" : ""}><div>${rows.map((v, i) => `<button type="button" class="answer-tile" data-left="${i}"><b></b><span>${esc(v)}</span></button>${hidden(name(i))}`).join("")}</div><div>${options.map((v, i) => `<button type="button" class="answer-tile" data-right="${i}"><b></b><span>${esc(v)}</span></button>`).join("")}</div></div>${reset}`;
  if (f.type === "order")
    return `<p class="answer-help">Chạm các mục theo đúng thứ tự. Chạm lại để bỏ chọn. · <b data-answer-count></b></p><div class="answer-order">${options.map((v, i) => `<button type="button" class="answer-tile" data-order="${i}"><b></b><span>${esc(v)}</span></button>${hidden(name(i))}`).join("")}</div>${reset}`;
  if (f.type === "number")
    return `<div class="answer-unit"><input name="${name()}" type="text" inputmode="decimal" maxlength="40" aria-label="${esc(f.label ?? "Bài làm")}" autocomplete="off" placeholder="Nhập số…"><button type="button" class="answer-sign quiet" data-answer-sign aria-label="Đổi dấu âm, dương">±</button>${f.unit ? `<b>${esc(f.unit)}</b>` : ""}</div>`;
  const line = (n: string, label: string) =>
    `<input name="${n}" type="text" maxlength="200" aria-label="${esc(label)}" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Nhập câu trả lời…">`;
  if (f.type === "text")
    return rows.length
      ? `<div class="answer-parts">${rows.map((row, i) => `<label class="answer-part"><span>${card.fields ? "" : `<b>${i + 1}.</b> `}${esc(row || `Chỗ trống ${i + 1}`)}</span>${line(name(i), row || `Chỗ trống ${i + 1}`)}</label>`).join("")}</div>`
      : `<div class="answer-line">${line(name(), f.label ?? "Bài làm")}</div>`;
  return `<textarea name="${name()}" maxlength="1200" rows="${f.lines ?? 3}" aria-label="${esc(f.label ?? "Bài làm")}" placeholder="Nhập câu trả lời của em…"></textarea>`;
}
export function answerFields(card: Prompt, active = true) {
  if (!active) return readOnly(card);
  return fieldsOf(card)
    .map(
      (f, j) =>
        `<section class="answer-field" data-field="${j}" data-type="${f.type}">${f.label ? `<p class="answer-label">${esc(f.label)}</p>` : ""}${f.hint ? `<p class="answer-help">${esc(f.hint)}</p>` : ""}${control(card, f, j)}<p class="answer-alert" role="alert" hidden></p></section>`,
    )
    .join("");
}

/** Gắn thao tác chạm; trạng thái luôn đọc lại từ các ô nhập ẩn. */
export function bindAnswerFields(form: HTMLFormElement, card: Prompt) {
  form.noValidate = true;
  fieldsOf(card).forEach((f, j) => {
    const box = form.querySelector<HTMLElement>(`[data-field="${j}"]`);
    if (!box) return;
    const inputs = [
        ...box.querySelectorAll<HTMLInputElement>("input[type=hidden]"),
      ],
      tiles = [...box.querySelectorAll<HTMLButtonElement>(".answer-tile")],
      left = tiles.filter((b) => b.dataset.left),
      right = tiles.filter((b) => b.dataset.right),
      note = box.querySelector("[data-answer-count]");
    let from = -1,
      to = -1;
    const mark = (b: HTMLButtonElement, n: number, picked: boolean) => {
      b.querySelector("b")!.textContent = n ? String(n) : "";
      b.dataset.pair = n ? String(n) : "";
      b.classList.toggle("active", picked);
      b.setAttribute("aria-pressed", String(!!n || picked));
    };
    const paint = () => {
      const done = inputs.filter((i) => i.value).length;
      if (f.type === "match") {
        left.forEach((b, i) =>
          mark(b, inputs[i].value ? i + 1 : 0, from === i),
        );
        right.forEach((b, i) => {
          const pairs = inputs.flatMap((one, k) =>
            one.value === String(i) ? [k + 1] : [],
          );
          mark(b, pairs[0] ?? 0, to === i);
          if (pairs.length > 1)
            b.querySelector("b")!.textContent = pairs.join(", ");
        });
        note!.textContent = `Đã ghép ${done}/${left.length} cặp`;
      }
      if (f.type === "order") {
        tiles.forEach((b, i) => mark(b, Number(inputs[i].value), false));
        note!.textContent = `Đã xếp ${done}/${tiles.length} mục`;
      }
      if (f.type === "pick" && note)
        note.textContent = `Đã chọn ${box.querySelectorAll("input:checked").length}/${f.count}`;
    };
    const changed = () => {
      box.classList.remove("missing");
      box.querySelector<HTMLElement>(".answer-alert")!.hidden = true;
      paint();
    };
    const join = () => {
      if (from < 0 || to < 0) return;
      if (!f.reuse)
        inputs.forEach((one) => {
          if (one.value === String(to)) one.value = "";
        });
      inputs[from].value = String(to);
      from = to = -1;
    };
    left.forEach(
      (b, i) =>
        (b.onclick = () => {
          // Chạm lại cặp đã ghép thì tách ra; ý bên trái vẫn đang chọn để ghép lại.
          const paired = !!inputs[i].value;
          inputs[i].value = "";
          from = from === i && !paired ? -1 : i;
          join();
          changed();
        }),
    );
    right.forEach(
      (b, i) =>
        (b.onclick = () => {
          const used = inputs.some((one) => one.value === String(i));
          if (from < 0 && used && !f.reuse) {
            inputs.forEach((one) => {
              if (one.value === String(i)) one.value = "";
            });
            to = -1;
          } else to = to === i ? -1 : i;
          join();
          changed();
        }),
    );
    if (f.type === "order")
      tiles.forEach(
        (b, i) =>
          (b.onclick = () => {
            const at = Number(inputs[i].value);
            if (at) {
              inputs[i].value = "";
              for (const one of inputs)
                if (Number(one.value) > at)
                  one.value = String(Number(one.value) - 1);
            } else
              inputs[i].value = String(
                inputs.filter((one) => one.value).length + 1,
              );
            changed();
          }),
      );
    const again = box.querySelector<HTMLButtonElement>("[data-answer-reset]");
    if (again)
      again.onclick = () => {
        for (const one of inputs) one.value = "";
        from = to = -1;
        changed();
      };
    const sign = box.querySelector<HTMLButtonElement>("[data-answer-sign]");
    if (sign)
      sign.onclick = () => {
        const input = box.querySelector<HTMLInputElement>("input")!,
          v = input.value.trim();
        input.value = /^[-−–]/.test(v)
          ? v.slice(1)
          : "-" + v.replace(/^\+/, "");
        input.focus();
        changed();
      };
    box.addEventListener("input", (e) => {
      const target = e.target as HTMLInputElement;
      if (
        f.type === "pick" &&
        f.count &&
        target.checked &&
        box.querySelectorAll("input:checked").length > f.count &&
        f.count > 1
      ) {
        target.checked = false;
        changed();
        return warn(
          box,
          `Chỉ chọn ${f.count} phương án. Em bỏ một phương án trước khi chọn lại.`,
        );
      }
      changed();
    });
    paint();
  });
}
function warn(box: HTMLElement, message: string) {
  const alert = box.querySelector<HTMLElement>(".answer-alert")!;
  box.classList.add("missing");
  alert.textContent = message;
  alert.hidden = false;
}

function readField(
  card: Prompt,
  f: Field,
  j: number,
  data: FormData,
): string[] {
  const { options = [] } = f,
    get = (i?: number) => String(data.get(nameOf(card, j, i)) ?? "").trim(),
    each = Array.from({ length: slots(f) }, (_, i) => i);
  if (f.type === "pick") {
    const values = data
      .getAll(nameOf(card, j))
      .map((v) => options[Number(v)])
      .filter((v): v is string => typeof v === "string");
    if (f.count === 0) {
      if (!values.length) throw Error("Hãy chọn ít nhất một phương án.");
    } else if (values.length !== slots(f))
      throw Error(
        slots(f) > 1
          ? `Hãy chọn đúng ${slots(f)} phương án.`
          : "Hãy chọn câu trả lời.",
      );
    return values;
  }
  if (f.type === "order") {
    const at = each.map((i) => Number(get(i)));
    if (at.some((n) => !n)) throw Error("Hãy xếp thứ tự cho tất cả các mục.");
    return options
      .map((v, i) => ({ v, at: at[i] }))
      .sort((a, b) => a.at - b.at)
      .map((o) => o.v);
  }
  if (["match", "group", "table"].includes(f.type)) {
    const values = each.map((i) => get(i));
    if (values.some((v) => !v))
      throw Error(
        f.type === "match"
          ? "Hãy ghép hết các cặp trước khi nộp."
          : "Hãy hoàn thành tất cả các ý trước khi nộp.",
      );
    return values.map((v) => options[Number(v)]);
  }
  if (f.type === "number") {
    const value = get().replace(/\s/g, "").replace(/^[−–]/, "-");
    if (!value) throw Error("Hãy nhập câu trả lời.");
    if (!/^[+-]?\d+(?:[.,]\d+)?$/.test(value))
      throw Error("Ô này chỉ nhập số, ví dụ 12 hoặc 1,5.");
    return [value];
  }
  const values = f.rows?.length ? each.map((i) => get(i)) : [get()];
  if (values.some((v) => !v))
    throw Error(
      values.length > 1
        ? "Hãy hoàn thành tất cả các ý trước khi nộp."
        : "Hãy nhập câu trả lời.",
    );
  return values;
}
export function readAnswer(form: HTMLFormElement, card: Prompt) {
  const data = new FormData(form);
  const values = fieldsOf(card).map((f, j) => {
    try {
      return readField(card, f, j, data);
    } catch (error) {
      const box = form.querySelector<HTMLElement>(`[data-field="${j}"]`);
      if (box) {
        warn(box, error instanceof Error ? error.message : "Hãy kiểm tra.");
        box.scrollIntoView({ block: "center" });
      }
      throw error;
    }
  });
  const value = card.fields
    ? JSON.stringify(values)
    : ["multi", "statements", "matching", "ordering", "blanks"].includes(
          card.kind,
        )
      ? JSON.stringify(values[0])
      : values[0][0];
  if (value.length > (card.fields ? 2000 : 1200))
    throw Error("Bài làm quá dài. Em hãy trả lời ngắn gọn hơn.");
  return value;
}

/* ---------- Hiện bài làm và đáp án theo từng phần, không hiện dữ liệu thô ---------- */
function rowsText(rows: string[], values: string[]) {
  // Ý dài đã có số thứ tự ở câu hỏi nên chỉ nhắc lại số.
  const name = (row: string, i: number) =>
    row.length <= 26 ? row : (/^(\w{1,2})[.)]\s/.exec(row)?.[1] ?? `${i + 1}`);
  const lines = rows.map((row, i) => `${name(row, i)} → ${values[i] ?? "…"}`);
  return lines.join(lines.join("").length < 48 ? " · " : "\n");
}
function partText(f: Field, values: string[]) {
  const long = values.some((v) => v.length > 34);
  switch (f.type) {
    case "pick":
      return long && values.length > 1
        ? values.map((v) => "• " + v).join("\n")
        : values.join(" · ");
    case "order":
      return long
        ? values.map((v, i) => `${i + 1}. ${v}`).join("\n")
        : values.join(" → ");
    case "group":
    case "match":
      return rowsText(f.rows!, values);
    case "table":
      return f
        .rows!.map(
          (row, r) =>
            `${row}: ${f.cols!.map((c, k) => `${c} ${values[r * f.cols!.length + k]}`).join(", ")}`,
        )
        .join("\n");
    case "number":
      return (values[0] + " " + (f.unit ?? "")).trim();
    case "text":
      return f.rows?.length ? rowsText(f.rows, values) : values[0];
    default:
      return values[0];
  }
}
function split(card: Prompt, value: string): string[][] | undefined {
  const structured =
    !!card.fields ||
    ["multi", "statements", "matching", "ordering", "blanks"].includes(
      card.kind,
    );
  if (!structured) return [[value]];
  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) return;
    if (!card.fields)
      return parsed.every((v) => typeof v === "string") ? [parsed] : undefined;
    return parsed.length === card.fields.length && parsed.every(Array.isArray)
      ? parsed
      : undefined;
  } catch {}
}
/** Bài làm dạng chữ, dùng cho bảng tổng kết và tệp xuất. */
export function answerText(card: Prompt, value: unknown) {
  if (typeof value !== "string") return String(value ?? "");
  const values = split(card, value);
  if (!values) return value;
  const fields = fieldsOf(card);
  return fields
    .map(
      (f, j) =>
        (fields.length > 1 && f.label ? f.label + ": " : "") +
        partText(f, values[j]),
    )
    .join("\n");
}
/** Bài làm trên màn hình duyệt: mỗi phần một dòng, kèm dấu của phần đã chấm tự động. */
export function answerHTML(
  card: Prompt,
  value: unknown,
  checks?: (boolean | null)[],
) {
  const values =
    typeof value === "string" && card.fields && card.fields.length > 1
      ? split(card, value)
      : undefined;
  if (!values) return esc(answerText(card, value));
  return card
    .fields!.map((f, j) => {
      const mark = checks?.[j];
      return `<span class="answer-said">${f.label ? `<small>${esc(f.label)}${mark === true ? ' <i class="ok">✔ đúng</i>' : mark === false ? ' <i class="no">✘ sai</i>' : ""}</small>` : ""}${
        f.type === "table"
          ? `<span class="answer-cells" style="--cols:${f.cols!.length}"><span></span>${f.cols!.map((c) => `<b>${esc(c)}</b>`).join("")}${f.rows!.map((row, r) => `<b>${esc(row)}</b>${f.cols!.map((_, k) => `<span>${esc(values[j][r * f.cols!.length + k])}</span>`).join("")}`).join("")}</span>`
          : `<span>${esc(partText(f, values[j]))}</span>`
      }</span>`;
    })
    .join("");
}
/** Đáp án chuẩn giữ nguyên lời trong ngân hàng, chỉ thêm đơn vị đề đã cho. */
export function standardAnswer(card: Prompt, answer: string) {
  const at = ["choice", "boolean"].includes(card.kind)
      ? (card.options ?? []).indexOf(answer)
      : -1,
    unit =
      card.kind === "number" && !card.parts?.[0] && card.fields?.[0]?.unit
        ? " " + card.fields[0].unit
        : "";
  return (
    (at < 0 ? "" : letter(at) + ". ") +
    answerText({ ...card, fields: undefined }, answer) +
    unit
  );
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
    HTMLInputElement | HTMLTextAreaElement
  >("input[name],textarea[name]")) {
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
