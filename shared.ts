export const colors = [
  "#44ebaa",
  "#ffbf43",
  "#57cbff",
  "#ff7497",
  "#b69aff",
  "#ff8952",
];
export type Player = {
  active?: boolean;
  defeated?: boolean;
  id: string;
  name: string;
  skin: number;
  score: number;
  length: number;
  online: boolean;
};
export type State = {
  practice: boolean;
  muted: boolean;
  code: string;
  phase: "lobby" | "playing" | "closed";
  started: number | null;
  players: Player[];
  now: number;
};
export const stations = ["Vật lí", "Hóa học", "Sinh học"];
/** Đốt khởi đầu giáo viên được chọn; học sinh vào muộn luôn nhận `lateSegments`. */
export const startSegments = [1, 3];
export const lateSegments = 3;
/** Thưởng câu phục hồi theo số đốt lúc bắt đầu câu: càng ít đốt, thưởng càng lớn. */
export const recoveryReward = (segments: number) =>
  segments <= 0 ? 3 : segments <= 2 ? 2 : 1;
/**
 * Sự kiện cho hiệu ứng. Chỉ phát một lần, ngay khi kết quả thật sự được áp dụng;
 * không lưu và không phát lại khi tải trang hay kết nối lại. `id` là duy nhất trong phòng.
 */
export type GameEvent = { id: string; station: number; index?: number } & (
  | { type: "answer"; playerId: string; role: string; correct: boolean }
  | {
      type: "segments";
      playerId: string;
      before: number;
      after: number;
      delta: number;
      /** `reveal`: phần đốt được giữ kín trong lúc làm bài nay hiện cho cả lớp. */
      reason:
        | "common"
        | "challenge"
        | "recovery"
        | "boss"
        | "boss-bonus"
        | "adjust"
        | "reveal";
    }
  | { type: "recovery"; playerId: string; before: number; after: number }
  | {
      type: "boss:damage";
      before: number;
      after: number;
      amount: number;
      attackers: string[];
    }
  | { type: "boss:defeated" }
  | { type: "battle:end"; won: boolean; warriors: string[] }
  | { type: "game:end"; kings: string[] }
);
/** Trận đấu dừng ở câu cuối, hoặc ngay khi Boss hết HP nếu trận có `early`. */
export const battleOver = (
  battle: Battle | undefined,
  index: number,
  total: number,
) => index === total - 1 || (!!battle?.early && battle.hp === 0);
/** Một ô trả lời trong câu nhiều phần; nội dung lấy đúng từ câu hỏi. */
export type Field = {
  type:
    | "pick"
    | "order"
    | "match"
    | "group"
    | "table"
    | "number"
    | "text"
    | "essay";
  label?: string;
  options?: string[];
  rows?: string[];
  cols?: string[];
  /** Số phương án phải chọn (mặc định 1). */
  count?: number;
  /** Ghép cặp: một ý bên phải được dùng cho nhiều ý bên trái. */
  reuse?: boolean;
  /** Điền ô: các ô trong phần này đổi chỗ cho nhau được. */
  swap?: boolean;
  unit?: string;
  hint?: string;
  /** Số dòng của ô tự luận. */
  lines?: number;
};
export type Prompt = {
  parts?: string[];
  /** Cách trả lời theo từng phần; không có thì suy ra từ `kind`. */
  fields?: Field[];
  text: string;
  kind:
    | "choice"
    | "boolean"
    | "short"
    | "number"
    | "essay"
    | "multi"
    | "statements"
    | "matching"
    | "ordering"
    | "blanks";
  options?: string[];
  image?: string;
  alt?: string;
};
export type Feedback = { answer: string; explanation: string; focus: string };
export type Submission = {
  exempt?: boolean;
  skipped?: boolean;
  submittedAt?: number;
  assessedAt?: number;
  assessments?: { correct: boolean; at: number }[];
  /** Kết quả từng phần, chỉ gửi cho giáo viên. */
  checks?: (boolean | null)[];
  value: string;
  correct: boolean | null;
  points: number;
};
export type QuizView = {
  /** Học sinh vào sau khi trạm đã qua phần làm bài, chờ trạm tiếp theo. */
  waiting?: boolean;
  mapMode?: boolean;
  stationSubject?: number;
  map?: {
    stations: {
      index: number;
      id: string;
      title: string;
      subject: number;
      status: "available" | "current" | "completed" | "locked";
      won?: boolean;
    }[];
    completed: number;
    total: number;
    playable: number;
    playing?: boolean;
  };
  stationId?: string;
  stationTitle?: string;
  bossName?: string;
  award?: string;
  stationCount?: number;
  stationResult?: StationCeremony;
  stationTask?: StationTask;
  reviewing?: boolean;
  report?: import("./report-types.ts").GameReport;
  personal: number;
  total: number;
  topic: string;
  recovery: boolean;
  suggested?: number;
  battle?: Battle;
  wins?: number;
  station: number;
  index: number;
  step: "ready" | "open" | "locked" | "result" | "boss" | "done" | "map";
  now: number;
  end: number;
  duration: number;
  expired: boolean;
  revision: number;
  question?: Prompt;
  feedback?: Partial<Feedback>;
  shown: (keyof Feedback)[];
  count: number;
  pending: number;
  mine?: Partial<Submission>;
  eligible?: boolean;
  papers?: Record<string, Submission>;
};
export type StationCeremony = {
  stationId: string;
  title: string;
  won: boolean;
  completedAt: number;
  players: {
    id: string;
    name: string;
    length: number;
    rank: number;
    damage: number;
    warrior: boolean;
    /** Chỉ có ở phòng tạo trước bản 2.0. */
    king?: boolean;
  }[];
};
/** Questions of one room, sent only to its teacher for the revision PDF. */
export type StudySet = {
  stations: {
    title: string;
    subject: number;
    played: boolean;
    items: import("./bank.ts").Item[];
  }[];
};
export type Rules = {
  autoHP?: boolean;
  maxLoss?: number;
  hp: number;
  damage: number;
  loss: number;
  bonus: number;
  seconds: number;
};
export const defaults: Rules = {
  autoHP: true,
  maxLoss: 2,
  hp: 60,
  damage: 10,
  loss: 1,
  bonus: 2,
  seconds: 60,
};
export const bounds: Record<
  Exclude<keyof Rules, "autoHP" | "maxLoss">,
  [number, number]
> = {
  hp: [1, 9999],
  damage: [1, 999],
  loss: [0, 20],
  bonus: [0, 20],
  seconds: [5, 600],
};
export type Battle = {
  /** Số đốt tối thiểu còn lại sau khi bị trừ (phòng cũ là 1). */
  floor?: number;
  /** Thắng ngay khi Boss hết HP, không cần chơi đủ số câu. */
  early?: boolean;
  wrongCounts?: Record<string, number>;
  defeated?: string[];
  resolvedQuestions?: number;
  exemptIds?: string[];
  roster?: string[];
  initialHp?: number;
  required?: number;
  ratio?: number;
  priorCorrect?: number;
  priorPossible?: number;
  lossUsed?: Record<string, number>;
  rewarded?: boolean;
  rules: Rules;
  hp: number;
  last?: {
    before: number;
    attackers: string[];
    losses: Record<string, number>;
    bonus: number;
    mid: Record<string, number>;
  };
};
export type StationTask = {
  phase: "ready" | "working" | "review" | "scored";
  revealed: boolean;
  end: number;
  now: number;
  taskEnd?: number;
  active?: number;
  activeKey?: number;
  mandatoryDone: number;
  mandatoryTotal: number;
  /** Câu chung đã qua trước khi học sinh vào phòng. */
  late?: number[];
  /** Số đốt hiện tại của học sinh, để hiện mức thưởng phục hồi. */
  segments?: number;
  /** Bài vừa nộp: `points` là số đốt đã thực cộng hoặc trừ. */
  last?: {
    index: number;
    role: string;
    correct: boolean | null;
    points: number;
  };
  options: {
    index: number;
    key: number;
    role: "challenge" | "recovery";
    text: string;
    /** Số đốt nhận được nếu trả lời đúng. */
    reward?: number;
    status: "available" | "locked" | "submitted" | "skipped" | "expired";
  }[];
  items?: {
    prompt?: Prompt;
    index: number;
    key: number;
    role: string;
    text: string;
    focus?: string;
    answer?: string;
    explanation?: string;
    mine?: Submission;
  }[];
  roster?: {
    id: string;
    name: string;
    completed: number;
    total: number;
    pending: number;
  }[];
  papers?: {
    prompt?: Prompt;
    index: number;
    key: number;
    text: string;
    role: string;
    answer?: string;
    explanation?: string;
    focus?: string;
    answers: Record<string, Submission>;
  }[];
};
