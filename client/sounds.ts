// Danh mục âm thanh của game: chỉ dữ liệu, không có logic.
// Thay nhạc: đặt file đúng tên `file` (.mp3, .ogg, .m4a hoặc .wav) vào client/sounds
// rồi chạy `npm run build`. Chưa có file thì game dùng bản tạm ngay trong danh mục này.

/** [nốt, bắt đầu ở giây thứ, dài bao nhiêu giây] */
export type Note = [string, number, number];
/** Nhạc nền tạm: mỗi ô nhịp có một hợp âm và tám nốt móc đơn; số là vị trí móc kép. */
export type Track = {
  bpm: number;
  chords: string[];
  lead: string[];
  leadWave: OscillatorType;
  leadLevel: number;
  leadLength: number;
  heavy?: boolean;
  bass: number[];
  arp: number[];
  arpLevel?: number;
  kick: number[];
  snare: number[];
  hat: number[];
};
export type Phrase = {
  notes: Note[];
  wave: OscillatorType;
  level: number;
  cutoff?: number;
};
export type Sound = {
  /** Tên file trong client/sounds, không kèm đuôi. */
  file: string;
  mode: "loop" | "once";
  /** Âm lượng riêng 0–1, nhân với mức người dùng chọn. */
  volume: number;
  /** Bản tạm: nhạc nền, câu nhạc ngắn, hoặc tiếng dựng sẵn trong audio.ts. */
  temp?: { track: Track } | { phrase: Phrase } | { effect: "grow" | "hit" };
  /** Dùng âm thanh này khi không có cả file lẫn bản tạm. */
  fallback?: SoundId;
};

const every = (step: number, from = 0) =>
  Array.from({ length: 16 }, (_, i) => i).filter((i) => i % step === from);
const cheerful: Track = {
  bpm: 108,
  chords: ["C", "Am", "F", "G", "C", "Em", "F", "G"],
  lead: [
    "E5 . G5 . C6 . G5 .",
    "A5 . E5 . C5 . E5 .",
    "F5 . A5 . C6 . A5 .",
    "G5 . D5 . B4 . D5 .",
    "E5 G5 C6 . B5 . G5 .",
    "E5 . B5 . G5 . E5 .",
    "F5 . A5 G5 F5 . E5 .",
    "D5 . G5 . . . . .",
  ],
  leadWave: "triangle",
  leadLevel: 0.2,
  leadLength: 3,
  bass: [0, 6, 8, 14],
  arp: every(4, 2),
  arpLevel: 0.07,
  kick: [0, 8],
  snare: [4, 12],
  hat: every(4, 2),
};

export const loops = ["lobby", "gameplay", "review", "boss-battle"] as const;
export const themes = [
  "station-start",
  "boss-intro",
  "victory",
  "defeat",
  "game-awards",
] as const;
export const effects = [
  "correct",
  "incorrect",
  "segment-gain",
  "segment-loss",
  "boss-hit",
  "countdown",
  "time-up",
] as const;
export type LoopId = (typeof loops)[number];
export type ThemeId = (typeof themes)[number];
export type EffectId = (typeof effects)[number];
export type SoundId = LoopId | ThemeId | EffectId;

const phrase = (
  notes: Note[],
  wave: OscillatorType,
  level: number,
  cutoff?: number,
) => ({ phrase: { notes, wave, level, cutoff } });

export const sounds: Record<SoundId, Sound> = {
  // --- Nhạc nền ---
  lobby: {
    file: "lobby",
    mode: "loop",
    volume: 1,
    temp: { track: cheerful },
  },
  gameplay: {
    file: "gameplay",
    mode: "loop",
    volume: 0.9,
    // Tạm dùng giai điệu phòng chờ, nhanh hơn và dày nhịp hơn.
    temp: {
      track: {
        ...cheerful,
        bpm: 126,
        chords: [...cheerful.chords.slice(4), ...cheerful.chords.slice(0, 4)],
        lead: [...cheerful.lead.slice(4), ...cheerful.lead.slice(0, 4)],
        leadLevel: 0.15,
        kick: every(4),
        hat: every(2),
      },
    },
  },
  review: {
    file: "review",
    mode: "loop",
    // 45% của mức nhạc nền: mặc định 40% thành khoảng 18%.
    volume: 0.45,
    temp: {
      track: {
        bpm: 86,
        chords: ["Am", "F", "C", "G", "Am", "F", "Dm", "E"],
        lead: [
          "E5 . . . C5 . . .",
          "A4 . . C5 . . . .",
          "G4 . . . E5 . D5 .",
          "B4 . . . . . . .",
          "C5 . . . E5 . . .",
          "F5 . . E5 . . C5 .",
          "D5 . . . A4 . . .",
          "B4 . . . . . . .",
        ],
        leadWave: "sine",
        leadLevel: 0.17,
        leadLength: 7,
        bass: [0, 8],
        arp: every(2),
        arpLevel: 0.055,
        kick: [0],
        snare: [],
        hat: [4, 12],
      },
    },
  },
  "boss-battle": {
    file: "boss-battle",
    mode: "loop",
    volume: 0.9,
    temp: {
      track: {
        bpm: 148,
        chords: ["Em", "Em", "C", "D", "Em", "Em", "Am", "B"],
        lead: [
          "E5 . E5 G5 . E5 B5 .",
          "A5 G5 E5 . D5 . E5 .",
          "C5 . C5 E5 . G5 . E5",
          "F#5 . D5 . A5 . F#5 .",
          "E5 . E5 G5 . B5 E6 .",
          "D6 B5 G5 . E5 . G5 .",
          "A5 . C6 . A5 . E5 .",
          "D#5 . F#5 . B5 . . .",
        ],
        leadWave: "sawtooth",
        leadLevel: 0.1,
        leadLength: 3,
        heavy: true,
        bass: every(2),
        arp: [],
        kick: every(4),
        snare: [4, 12],
        hat: every(2),
      },
    },
  },
  // --- Nhạc hiệu ---
  "station-start": {
    file: "station-start",
    mode: "once",
    volume: 1,
    temp: phrase(
      [
        ["A3", 0, 0.3],
        ["E4", 0.22, 0.3],
        ["A4", 0.44, 0.3],
        ["C5", 0.66, 0.24],
        ["E5", 0.86, 0.9],
        ["A4", 0.86, 0.9],
      ],
      "square",
      0.2,
      2200,
    ),
  },
  "boss-intro": {
    file: "boss-intro",
    mode: "once",
    volume: 1,
    temp: phrase(
      [
        ["E3", 0, 0.34],
        ["F3", 0.36, 0.34],
        ["E3", 0.72, 0.34],
        ["F3", 1.08, 0.34],
        ["A#4", 1.44, 0.7],
        ["E4", 1.44, 0.7],
      ],
      "sawtooth",
      0.24,
      1400,
    ),
    fallback: "station-start",
  },
  victory: {
    file: "victory",
    mode: "once",
    volume: 1,
    temp: phrase(
      [
        ["G4", 0, 0.16],
        ["C5", 0.15, 0.16],
        ["E5", 0.3, 0.16],
        ["G5", 0.45, 0.4],
        ["E5", 0.78, 0.18],
        ["G5", 0.95, 1.1],
        ["C6", 0.95, 1.1],
        ["E5", 0.95, 1.1],
      ],
      "square",
      0.26,
      2600,
    ),
  },
  defeat: {
    file: "defeat",
    mode: "once",
    volume: 1,
    temp: phrase(
      [
        ["E4", 0, 0.42],
        ["D#4", 0.4, 0.42],
        ["D4", 0.8, 0.42],
        ["C#4", 1.2, 1.1],
      ],
      "triangle",
      0.34,
    ),
  },
  "game-awards": {
    file: "game-awards",
    mode: "once",
    volume: 1,
    temp: phrase(
      [
        ["C5", 0, 0.14],
        ["C5", 0.16, 0.14],
        ["C5", 0.32, 0.14],
        ["F5", 0.48, 0.42],
        ["C5", 0.92, 0.2],
        ["F5", 1.14, 0.2],
        ["A5", 1.36, 0.42],
        ["F5", 1.8, 0.2],
        ["A5", 2.02, 0.2],
        ["C6", 2.24, 1.5],
        ["A5", 2.24, 1.5],
        ["F5", 2.24, 1.5],
      ],
      "square",
      0.22,
      2600,
    ),
    fallback: "victory",
  },
  // --- Hiệu ứng ---
  correct: {
    file: "correct",
    mode: "once",
    volume: 1,
    temp: phrase(
      [
        ["E5", 0, 0.12],
        ["B5", 0.1, 0.26],
      ],
      "triangle",
      0.34,
    ),
  },
  incorrect: {
    file: "incorrect",
    mode: "once",
    volume: 1,
    temp: phrase(
      [
        ["G#4", 0, 0.14],
        ["F4", 0.13, 0.24],
      ],
      "sine",
      0.3,
    ),
  },
  "segment-gain": {
    file: "segment-gain",
    mode: "once",
    volume: 1,
    temp: { effect: "grow" },
    fallback: "correct",
  },
  "segment-loss": {
    file: "segment-loss",
    mode: "once",
    volume: 1,
    temp: phrase(
      [
        ["D5", 0, 0.12],
        ["A4", 0.1, 0.12],
        ["D#4", 0.2, 0.22],
      ],
      "triangle",
      0.3,
    ),
    fallback: "incorrect",
  },
  "boss-hit": {
    file: "boss-hit",
    mode: "once",
    volume: 1,
    temp: { effect: "hit" },
  },
  countdown: {
    file: "countdown",
    mode: "once",
    volume: 1,
    temp: phrase([["A5", 0, 0.11]], "square", 0.2, 2400),
  },
  "time-up": {
    file: "time-up",
    mode: "once",
    volume: 1,
    temp: phrase(
      [
        ["A5", 0, 0.2],
        ["F#5", 0.18, 0.2],
        ["D5", 0.36, 0.5],
      ],
      "square",
      0.2,
      2000,
    ),
    fallback: "countdown",
  },
};
