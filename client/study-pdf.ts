// Turns the room's questions into a revision sheet (PDF) in the teacher's browser.
import type { Content, TDocumentDefinitions } from "pdfmake/interfaces.js";
import type { StudySet } from "../shared.ts";
import type { Item } from "../bank.ts";
import regular from "dejavu-fonts-ttf/ttf/DejaVuSansCondensed.ttf?url";
import bold from "dejavu-fonts-ttf/ttf/DejaVuSansCondensed-Bold.ttf?url";

type Picture = { data: string; width: number; height: number };
const roles = {
  common: "Bắt buộc",
  challenge: "Thử thách",
  recovery: "Phục hồi",
  boss: "Boss",
};
const kinds = {
  choice: "Chọn một đáp án",
  boolean: "Đúng / Sai",
  short: "Trả lời ngắn",
  number: "Tính toán",
  essay: "Tự luận",
  multi: "Chọn nhiều đáp án",
  statements: "Đúng / Sai từng ý",
  matching: "Ghép cặp",
  ordering: "Sắp xếp thứ tự",
  blanks: "Điền chỗ trống",
};
const letter = (i: number) => String.fromCharCode(65 + i);
/** The PDF font has no colour emoji; keep everything else as written. */
const clean = (s: unknown) =>
  String(s ?? "")
    .normalize("NFC")
    .replace(/[\u{10000}-\u{10ffff}\ufe0f\u200d]/gu, "")
    .trim();
/** Some banks already write "A. …" inside the options; do not letter them twice. */
function bare(options: string[]) {
  const own = options.every((v, i) =>
    new RegExp("^\\s*" + letter(i) + "[.)]\\s").test(v),
  );
  return own ? options.map((v) => v.trim().slice(2)) : options;
}
const page = { width: 595, margin: 44 };
const inner = page.width - 2 * page.margin;

/** Any picture the game can show becomes a PNG the PDF can hold. */
async function picture(src: string): Promise<Picture | undefined> {
  try {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = src;
    await img.decode();
    const vector = /\.svg$|^data:image\/svg/.test(src);
    const scale = vector
      ? 1400 / img.naturalWidth
      : Math.min(1, 1400 / img.naturalWidth);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const g = canvas.getContext("2d")!;
    g.fillStyle = "white";
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.drawImage(img, 0, 0, canvas.width, canvas.height);
    const data = vector
      ? canvas.toDataURL("image/png")
      : canvas.toDataURL("image/jpeg", 0.9);
    const fit = Math.min(
      340 / canvas.width,
      195 / canvas.height,
      vector ? Infinity : 0.75,
    );
    return { data, width: canvas.width * fit, height: canvas.height * fit };
  } catch {
    return undefined;
  }
}
const lines = (n: number): Content => ({
  margin: [0, 4, 0, 0],
  canvas: Array.from({ length: n }, (_, i) => ({
    type: "line" as const,
    x1: 0,
    x2: inner,
    y1: 18 * (i + 1),
    y2: 18 * (i + 1),
    lineWidth: 0.6,
    lineColor: "#9aa5bd",
    dash: { length: 1.5, space: 2.5 },
  })),
});
const row = (label: string, text: string): Content => ({
  columns: [
    { width: 20, text: label, bold: true },
    { width: "*", text: clean(text) },
  ],
  margin: [6, 3, 0, 0],
});
function fields(c: Item): Content[] {
  const options = c.options ?? [],
    parts = c.parts ?? [];
  const lettered = bare(options).map((v, i) => row(letter(i) + ".", v));
  switch (c.kind) {
    case "choice":
    case "boolean":
    case "multi":
      return lettered;
    case "statements":
      return parts.map((v, i) => ({
        columns: [
          { width: 20, text: i + 1 + ".", bold: true },
          { width: "*", text: clean(v) },
          { width: 92, text: "☐ Đúng   ☐ Sai", alignment: "right" },
        ],
        columnGap: 6,
        margin: [6, 3, 0, 0],
      }));
    case "matching":
      return [
        {
          columns: [
            { width: "58%", stack: parts.map((v, i) => row(i + 1 + ".", v)) },
            { width: "*", stack: lettered },
          ],
          columnGap: 14,
        },
        {
          text:
            "Trả lời:  " +
            parts.map((_, i) => i + 1 + " – ......").join("        "),
          margin: [6, 8, 0, 0],
        },
      ];
    case "ordering":
      return [
        ...lettered,
        {
          text: "Thứ tự đúng:  " + options.map(() => "......").join("  →  "),
          margin: [6, 8, 0, 0],
        },
      ];
    case "blanks":
      return parts.map((v, i) => ({
        columns: [
          { width: 20, text: i + 1 + ".", bold: true },
          { width: "*", text: clean(v) },
          { width: 150, text: ".".repeat(48), color: "#75809a" },
        ],
        columnGap: 6,
        margin: [6, 5, 0, 0],
      }));
    case "number":
      return [
        {
          text: "Đáp số:  ............................  " + clean(parts[0]),
          margin: [6, 8, 0, 0],
        },
      ];
    case "essay":
      return [lines(4)];
    default:
      return [lines(1)];
  }
}
/** One readable line (or a few) for the answer key. */
export function answerLines(c: Item): string[] {
  const options = c.options ?? [];
  const named = (v: string) => {
    const i = options.indexOf(v);
    return i < 0 ? clean(v) : letter(i) + ". " + clean(bare(options)[i]);
  };
  if (c.kind === "choice") return [named(c.answer)];
  if (
    ["multi", "statements", "matching", "ordering", "blanks"].includes(c.kind)
  ) {
    let list: string[] = [];
    try {
      list = JSON.parse(c.answer);
    } catch {
      return [clean(c.answer)];
    }
    if (c.kind === "multi")
      return list
        .slice()
        .sort((a, b) => options.indexOf(a) - options.indexOf(b))
        .map(named);
    if (c.kind === "ordering")
      return [
        list.map((v) => letter(options.indexOf(v))).join("  →  "),
        ...list.map(named),
      ];
    if (c.kind === "matching")
      return list.map((v, i) => i + 1 + " – " + named(v));
    const short = list.map((v, i) => i + 1 + ". " + clean(v));
    return short.join("").length < 80 ? [short.join("     ")] : short;
  }
  if (c.kind === "number")
    return [
      (clean(c.answer).replace(".", ",") + " " + clean(c.parts?.[0])).trim(),
    ];
  return [clean(c.answer)];
}
const banner = (title: string, note: string): Content => ({
  table: {
    widths: ["*"],
    body: [
      [
        {
          columns: [
            {
              width: "*",
              text: clean(title),
              bold: true,
              fontSize: 13,
              color: "white",
            },
            {
              width: 70,
              text: note,
              color: "#dbe5ff",
              alignment: "right",
              margin: [0, 2],
            },
          ],
        },
      ],
    ],
  },
  layout: {
    fillColor: () => "#26376b",
    hLineWidth: () => 0,
    vLineWidth: () => 0,
    paddingLeft: () => 10,
    paddingRight: () => 10,
    paddingTop: () => 6,
    paddingBottom: () => 6,
  },
  margin: [0, 14, 0, 4],
});

export async function studyPdf(set: StudySet, withAnswers: boolean) {
  const stations = set.stations.map((s) => ({
    ...s,
    note: ["Vật lí", "Hóa học", "Sinh học"][s.subject] ?? "",
  }));
  const pictures = new Map<string, Picture | undefined>();
  await Promise.all(
    [...new Set(stations.flatMap((s) => s.items.map((c) => c.image)))].map(
      async (src) => {
        if (src) pictures.set(src, await picture(src));
      },
    ),
  );
  const grades = [
    ...new Set(stations.flatMap((s) => s.items.map((c) => c.grade))),
  ].sort();
  const name = "KHTN " + grades.join(", "),
    count = stations.reduce((n, s) => n + s.items.length, 0);
  const content: Content[] = [
    {
      text: "Phiếu ôn tập " + name,
      bold: true,
      fontSize: 20,
      color: "#26376b",
    },
    {
      text: `SE Snake Quest · ${stations.length} trạm · ${count} câu hỏi`,
      color: "#5b6785",
      margin: [0, 2, 0, 10],
    },
    {
      columns: [
        { width: "*", text: "Họ và tên: " + ".".repeat(62) },
        { width: 130, text: "Lớp: " + ".".repeat(28) },
      ],
      columnGap: 12,
    },
  ];
  let missing = 0;
  for (const s of stations) {
    s.items.forEach((c, i) => {
      const image = c.image ? pictures.get(c.image) : undefined;
      if (c.image && !image) missing++;
      const card: Content[] = [
        {
          text: [
            { text: `Câu ${i + 1}. `, bold: true, color: "#26376b" },
            { text: clean(c.text) },
          ],
        },
        {
          text: roles[c.role] + " · " + kinds[c.kind],
          fontSize: 8,
          color: "#75809a",
          margin: [0, 1, 0, 2],
        },
      ];
      if (image)
        card.push({
          image: image.data,
          width: image.width,
          alignment: "center",
          margin: [0, 5, 0, 5],
        });
      else if (c.image)
        card.push({
          text: "[Hình: " + clean(c.alt || "xem trong game") + "]",
          color: "#75809a",
          margin: [0, 4, 0, 4],
        });
      card.push(...fields(c));
      const block: Content = {
        stack: card,
        unbreakable: true,
        margin: [0, 9, 0, 3],
      };
      // Keep the station title with its first question.
      content.push(
        i
          ? block
          : { stack: [banner(s.title, s.note), block], unbreakable: true },
      );
    });
  }
  if (withAnswers) {
    content.push({
      text: "Đáp án và giải thích",
      bold: true,
      fontSize: 18,
      color: "#26376b",
      pageBreak: "before",
    });
    for (const s of stations)
      s.items.forEach((c, i) => {
        const answer = answerLines(c);
        const block: Content = {
          unbreakable: true,
          margin: [0, 7, 0, 2],
          stack: [
            {
              text: [
                { text: `Câu ${i + 1}. `, bold: true, color: "#26376b" },
                { text: answer[0], bold: true },
              ],
            },
            ...answer.slice(1).map((v): Content => ({
              text: v,
              bold: c.kind !== "ordering",
              margin: [38, 1, 0, 0],
            })),
            { text: clean(c.explanation), margin: [0, 2, 0, 0] },
            ...(clean(c.focus) && clean(c.focus) !== clean(c.topic)
              ? [
                  {
                    text: [
                      { text: "Ghi nhớ: ", bold: true },
                      { text: clean(c.focus) },
                    ],
                    color: "#4a5674",
                    margin: [0, 2, 0, 0],
                  } as Content,
                ]
              : []),
          ],
        };
        content.push(
          i
            ? block
            : { stack: [banner(s.title, s.note), block], unbreakable: true },
        );
      });
  }
  const definition: TDocumentDefinitions = {
    info: { title: "Phiếu ôn tập " + name, creator: "SE Snake Quest" },
    pageSize: "A4",
    pageMargins: [page.margin, 40, page.margin, 46],
    defaultStyle: { font: "DejaVu", fontSize: 10, lineHeight: 1.2 },
    content,
    footer: (current, total) => ({
      columns: [
        { text: "Phiếu ôn tập " + name + " · SE Snake Quest" },
        { text: "Trang " + current + "/" + total, alignment: "right" },
      ],
      fontSize: 8,
      color: "#75809a",
      margin: [page.margin, 16, page.margin, 0],
    }),
  };
  const pdfMake = (await import("pdfmake/build/pdfmake.min.js")).default;
  const font = (path: string) => new URL(path, location.href).href;
  pdfMake.addFonts({
    DejaVu: {
      normal: font(regular),
      bold: font(bold),
      italics: font(regular),
      bolditalics: font(bold),
    },
  });
  const blob: Blob = await pdfMake.createPdf(definition).getBlob();
  return { blob, count, missing, grade: grades.join("-") };
}
