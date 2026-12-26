import type { DatabaseSync } from "node:sqlite";
import type { Action, Quiz } from "./quiz.ts";
import {
  recoveryReward,
  type GameEvent,
  type QuizView,
  type Submission,
  type Feedback,
} from "./shared.ts";
import type { Card } from "./questions.ts";
import { promptOf, validAnswer, withChecks } from "./answers.ts";

export type SelfSession = {
  left?: boolean;
  opened: number[];
  finished: number[];
  skipped: number[];
  timedOut: number[];
  active?: number;
  taskEnd?: number;
  /** Hạn của câu tự chọn có đồng hồ riêng; giữ nguyên khi em đổi câu rồi quay lại. */
  deadlines?: Record<number, number>;
  /** Câu chung đã qua trước khi em vào phòng. */
  late?: number[];
  /** Số đốt lúc em chọn tham gia câu phục hồi, dùng để tính thưởng. */
  base?: Record<number, number>;
};
export type StationRun = {
  phase: "ready" | "working" | "review" | "scored";
  revealed: boolean;
  started: number;
  end: number;
  /** Các lần giáo viên cộng thêm giờ, dùng để tính câu cho học sinh vào muộn. */
  extra?: { at: number; ms: number }[];
  sessions: Record<string, SelfSession>;
  scoreLedger?: Record<string, Record<string, string>>;
};
export const newRun = (): StationRun => ({
  phase: "ready",
  revealed: false,
  started: 0,
  end: 0,
  sessions: {},
});
/** Sự kiện kèm người nhận: `only` chỉ gửi một em, `except` gửi mọi người trừ em đó. */
export type Outgoing = { event: GameEvent; only?: string; except?: string };
/** Màn hình duyệt chỉ hiện đáp án; lời giải vẫn được giữ trong ngân hàng câu hỏi. */
const fields: (keyof Feedback)[] = ["answer"];
const visible = (q: Quiz) => q.shown.filter((f) => fields.includes(f));
const size = (q: Quiz, s = q.station) =>
  q.bank[s].findIndex((c) => c.role === "boss");
const commons = (q: Quiz) =>
  q.bank[q.station].flatMap((c, i) => (c.role === "common" ? [i] : []));
export function offset(q: Quiz, s: number, i: number) {
  const n = size(q, s),
    boss = i >= n;
  return q.bank.reduce(
    (sum, set, j) =>
      sum +
      (boss
        ? size(q, j) + (j < s ? set.length - size(q, j) : 0)
        : j < s
          ? size(q, j)
          : 0),
    boss ? i - n : i,
  );
}
const paper = (q: Quiz, i: number) => q.answers[offset(q, q.station, i)];
/**
 * Số đốt vừa đổi trong lúc cả trạm còn làm bài. Chỉ chính em đó được thấy;
 * các màn hình khác nhận sau khi trạm khóa để không lộ kết quả.
 */
export function privateGains(q: Quiz): Record<string, number> {
  const gains: Record<string, number> = {};
  if (q.rules === 2 && q.stationRuns?.[q.station].phase === "working")
    for (let i = 0; i < size(q); i++)
      for (const [pid, p] of Object.entries(paper(q, i)))
        if (p.points) gains[pid] = (gains[pid] ?? 0) + p.points;
  return gains;
}
const scoringSignature = (p: Submission, eligible: boolean) =>
  JSON.stringify([p.correct, !!p.exempt, eligible]);
const canRecover = (q: Quiz, pid: string) =>
  commons(q).some((i) => {
    const p = paper(q, i)[pid];
    return !p || p.correct === false;
  });

const isRecoveryLocked = (q: Quiz, s: SelfSession | undefined, i: number) =>
  q.rules === 2 &&
  q.bank[q.station][i].role === "recovery" &&
  q.bank[q.station].some(
    (c, j) => c.role === "challenge" && !s?.finished.includes(j),
  );
/** Rắn hết đốt được cấp lại 1 đốt, chỉ gọi trong giao dịch bắt đầu trạm. */
export const refill = (db: DatabaseSync, code: string) =>
  db.prepare("UPDATE players SET length=1 WHERE code=? AND length<1").run(code);

/** Apply newly assessed work inside the caller's transaction; never restore paid awards after a session exit. */
export function reconcileStation(
  db: DatabaseSync,
  code: string,
  q: Quiz,
  only?: string,
  events: Outgoing[] = [],
) {
  const run = q.stationRuns?.[q.station],
    v2 = q.rules === 2,
    floor = v2 ? 0 : 1;
  if (!run || run.phase === "ready" || (run.phase === "working" && !v2)) return;
  const ledger = (run.scoreLedger ??= {});
  const update = db.prepare(
    "UPDATE players SET score=score+?,length=? WHERE code=? AND id=?",
  );
  for (const row of db
    .prepare("SELECT * FROM players WHERE code=?")
    .all(code)) {
    if (row.active === 0) continue;
    const pid = String(row.id),
      before = Number(row.length);
    if (only !== undefined && pid !== only) continue;
    let length = before;
    const state = (ledger[pid] ??= {});
    const recoveryEligible = v2 || canRecover(q, pid);
    for (let i = 0; i < size(q); i++) {
      const p = paper(q, i)[pid],
        c = q.bank[q.station][i];
      if (!p) continue;
      const eligible = c.role !== "recovery" || recoveryEligible;
      const signature = scoringSignature(p, eligible);
      if (state[i] === signature) continue;
      const [gain, loss] =
        v2 && c.role === "recovery"
          ? [recoveryReward(run.sessions[pid]?.base?.[i] ?? 3), 0]
          : q.config.points[c.role as "common" | "challenge" | "recovery"];
      const desired =
        p.exempt || !eligible || p.correct === null
          ? 0
          : p.correct
            ? gain
            : -loss;
      const delta = Math.max(floor - length, desired - p.points);
      p.points += delta;
      if (p.correct !== null && !p.exempt) {
        const base = {
            station: q.station,
            index: i,
            playerId: pid,
          },
          id = [q.station, i, pid, p.assessments?.length ?? 0].join("-"),
          push = (event: GameEvent) =>
            events.push({
              event,
              ...(run.phase === "working" ? { only: pid } : {}),
            });
        push({
          ...base,
          id: id + "-answer",
          type: "answer",
          role: c.role,
          correct: p.correct,
        });
        const change = { before: length, after: length + delta };
        if (delta)
          push({
            ...base,
            ...change,
            id: id + "-segments",
            type: "segments",
            delta,
            reason: c.role as "common" | "challenge" | "recovery",
          });
        if (delta > 0 && c.role === "recovery")
          push({ ...base, ...change, id: id + "-recovery", type: "recovery" });
      }
      length += delta;
      state[i] = signature;
    }
    if (length !== before) update.run(length - before, length, code, pid);
  }
  if (run.phase === "working") return;
  const lengths = Object.fromEntries(
    db
      .prepare("SELECT id,length FROM players WHERE code=?")
      .all(code)
      .map((p) => [String(p.id), Number(p.length)]),
  );
  q.rounds ??= {};
  for (let i = 0; i < size(q); i++) {
    const key = String(offset(q, q.station, i));
    q.rounds[key] = {
      ...q.rounds[key],
      openedAt: q.rounds[key]?.openedAt ?? run.started,
      publishedAt: Date.now(),
      lengths,
    };
  }
}

function seedPaidLedger(q: Quiz, run: StationRun) {
  if (run.phase !== "scored" || run.scoreLedger) return;
  run.scoreLedger = {};
  for (const pid of Object.keys(run.sessions)) {
    const recoveryEligible = canRecover(q, pid);
    const state: Record<string, string> = (run.scoreLedger[pid] = {});
    for (let i = 0; i < size(q); i++) {
      const p = paper(q, i)[pid];
      if (p)
        state[i] = scoringSignature(
          p,
          q.bank[q.station][i].role !== "recovery" || recoveryEligible,
        );
    }
  }
}
function activate(
  q: Quiz,
  run: StationRun,
  s: SelfSession,
  i: number,
  at: number,
) {
  s.active = i;
  if (!s.opened.includes(i)) s.opened.push(i);
  const c = q.bank[q.station][i],
    limit = Math.min(run.end, at + c.seconds * 1000);
  s.taskEnd =
    c.role === "common"
      ? limit
      : c.timed
        ? ((s.deadlines ??= {})[i] ??= limit)
        : run.end;
}
function next(q: Quiz, run: StationRun, s: SelfSession, at: number) {
  delete s.active;
  delete s.taskEnd;
  const i = commons(q).find((i) => !s.finished.includes(i));
  if (i !== undefined && at < run.end) activate(q, run, s, i, at);
}
const blank = (): SelfSession => ({
  opened: [],
  finished: [],
  skipped: [],
  timedOut: [],
});
/**
 * Học sinh vào muộn làm từ câu chung tiếp theo. Theo đồng hồ của trạm, câu đang mở
 * và các câu trước đó coi như đã qua. Hết phần làm bài thì chờ trạm sau.
 */
export function joinStation(q: Quiz, id: string, at = Date.now()) {
  const run = q.stationRuns?.[q.station];
  if (run?.phase !== "working" || run.sessions[id] || at >= run.end)
    return false;
  const s = blank(),
    late: number[] = [];
  const extra = [...(run.extra ?? [])];
  let opens = run.started;
  for (const i of commons(q)) {
    if (opens <= at) late.push(i);
    opens += q.bank[q.station][i].seconds * 1000;
    while (extra.length && extra[0].at < opens) opens += extra.shift()!.ms;
  }
  if (late.length >= size(q)) return false;
  s.finished.push(...late);
  s.late = late;
  run.sessions[id] = s;
  next(q, run, s, at);
  return true;
}
export function startStation(q: Quiz, ids: string[], at = Date.now()) {
  const run = q.stationRuns?.[q.station];
  if (!run || run.phase !== "ready")
    throw Error("Trạm đã được chơi hoặc chưa sẵn sàng.");
  run.phase = "working";
  run.started = at;
  run.end = at + q.minutes[q.station] * 60000;
  q.end = run.end;
  q.expired = false;
  q.step = "open";
  q.shown = [];
  for (const id of ids) {
    const session = blank();
    run.sessions[id] = session;
    next(q, run, session, at);
  }
}
/** Cộng giờ cho các câu đang mở. Câu đã nộp, bỏ qua hoặc hết giờ giữ nguyên. */
function extend(q: Quiz, run: StationRun, ms: number, at = Date.now()) {
  run.end += ms;
  q.end = run.end;
  (run.extra ??= []).push({ at, ms });
  for (const s of Object.values(run.sessions)) {
    if (s.taskEnd) s.taskEnd += ms;
    for (const [i, end] of Object.entries(s.deadlines ?? {}))
      if (end > at && !s.finished.includes(Number(i)))
        s.deadlines![Number(i)] = end + ms;
  }
}
export function close(q: Quiz, run: StationRun) {
  run.phase = "review";
  run.revealed = true;
  q.step = "locked";
  q.end = 0;
  q.expired = true;
  q.shown = [...fields];
  q.revision++;
  for (const s of Object.values(run.sessions)) {
    delete s.active;
    delete s.taskEnd;
  }
}
export function stationTick(q: Quiz, now = Date.now()) {
  const run = q.stationRuns?.[q.station];
  if (!run || run.phase !== "working") return false;
  let changed = false;
  for (const s of Object.values(run.sessions)) {
    if (s.left) continue;
    while (s.active !== undefined && s.taskEnd! <= now) {
      const i = s.active,
        at = s.taskEnd!;
      s.finished.push(i);
      s.timedOut.push(i);
      next(q, run, s, at);
      changed = true;
    }
  }
  if (now >= run.end) {
    close(q, run);
    changed = true;
  }
  return changed;
}
/** Khi trạm khóa, phần đốt đã giữ kín được hiện cho các màn hình còn lại. */
export function revealGains(
  db: DatabaseSync,
  code: string,
  q: Quiz,
  gains: Record<string, number>,
): Outgoing[] {
  return Object.entries(gains).flatMap(([pid, delta]) => {
    const row = db
      .prepare("SELECT * FROM players WHERE code=? AND id=?")
      .get(code, pid);
    if (!delta || !row || row.active === 0) return [];
    const after = Number(row.length);
    return [
      {
        except: pid,
        event: {
          id: [q.station, "reveal", pid].join("-"),
          station: q.station,
          type: "segments" as const,
          playerId: pid,
          before: after - delta,
          after,
          delta,
          reason: "reveal" as const,
        },
      },
    ];
  });
}
export function stationView(
  q: Quiz,
  role: string,
  id: string,
  segments?: number,
): QuizView {
  const run = q.stationRuns![q.station],
    s = run.sessions[id],
    host = role === "host",
    n = size(q),
    done = commons(q).filter((i) => s?.finished.includes(i)).length;
  const t: NonNullable<QuizView["stationTask"]> = {
    phase: run.phase,
    revealed: run.revealed,
    end: run.end,
    now: Date.now(),
    taskEnd: s?.taskEnd,
    active: s?.active,
    activeKey:
      s?.active === undefined ? undefined : offset(q, q.station, s.active),
    mandatoryDone: done,
    mandatoryTotal: commons(q).length,
    options: [],
  };
  const v: QuizView = {
    stationTask: t,
    station: q.station,
    index: s?.active ?? 0,
    step: q.step,
    revision: q.revision,
    now: Date.now(),
    end: run.phase === "working" ? run.end : 0,
    duration: q.minutes[q.station] * 60000,
    expired: q.expired,
    shown: visible(q),
    personal: n,
    total: q.bank[q.station].length,
    recovery: false,
    topic: "Tự làm bài",
    count: 0,
    pending: 0,
  };
  if (role === "player") {
    t.late = s?.late;
    t.segments = segments;
    const sent = q.bank[q.station]
      .slice(0, n)
      .flatMap((c, i) => {
        const p = paper(q, i)[id];
        return p && !p.skipped ? [{ i, role: c.role, p }] : [];
      })
      .sort((a, b) => (b.p.submittedAt ?? 0) - (a.p.submittedAt ?? 0))[0];
    if (q.rules === 2 && sent)
      t.last = {
        index: sent.i,
        role: sent.role,
        correct: sent.p.correct,
        points: sent.p.points,
      };
    const reward = (c: Card & { role: string }, i: number) => {
      if (q.rules !== 2) return undefined;
      if (c.role === "challenge") return q.config.points.challenge[0];
      const base = s?.base?.[i] ?? segments;
      return base === undefined ? undefined : recoveryReward(base);
    };
    t.options = q.bank[q.station].slice(0, n).flatMap((c, i) =>
      c.role === "common"
        ? []
        : [
            {
              index: i,
              key: offset(q, q.station, i),
              role: c.role as "challenge" | "recovery",
              text: c.text,
              reward: reward(c, i),
              status: paper(q, i)[id]
                ? "submitted"
                : s?.skipped.includes(i)
                  ? "skipped"
                  : run.phase === "review" ||
                      run.phase === "scored" ||
                      s?.timedOut.includes(i)
                    ? "expired"
                    : isRecoveryLocked(q, s, i)
                      ? "locked"
                      : "available",
            },
          ],
    );
    if (run.phase === "working" && s?.active !== undefined) {
      const c = q.bank[q.station][s.active];
      v.question = promptOf(c);
      const p = paper(q, s.active)[id];
      if (p) v.mine = { value: p.value };
    }
    if (run.revealed)
      t.items = q.bank[q.station].slice(0, n).map((c, i) => ({
        prompt: promptOf(c),
        index: i,
        key: offset(q, q.station, i),
        role: c.role,
        text: c.text,
        mine:
          paper(q, i)[id] ??
          (s?.skipped.includes(i)
            ? { value: "", correct: false, points: 0, skipped: true }
            : undefined),
        ...Object.fromEntries(visible(q).map((k) => [k, c[k]])),
      }));
  } else {
    t.roster = Object.entries(run.sessions)
      .filter(([, session]) => !session.left)
      .map(([pid, session]) => ({
        id: pid,
        name: pid,
        completed: session.finished.length,
        total: n,
        pending: q.bank[q.station]
          .slice(0, n)
          .filter((_, i) => paper(q, i)[pid]?.correct === null).length,
      }));
    if (run.revealed)
      t.papers = q.bank[q.station].slice(0, n).map((c, i) => ({
        prompt: promptOf(c),
        index: i,
        key: offset(q, q.station, i),
        role: c.role,
        text: c.text,
        ...Object.fromEntries(visible(q).map((k) => [k, c[k]])),
        answers: host
          ? {
              ...Object.fromEntries(
                Object.entries(run.sessions)
                  .filter(([, session]) => session.skipped.includes(i))
                  .map(([pid]) => [
                    pid,
                    { value: "", correct: false, points: 0, skipped: true },
                  ]),
              ),
              ...withChecks(c, paper(q, i)),
            }
          : {},
      }));
    if (host)
      v.pending = q.bank[q.station]
        .slice(0, n)
        .reduce(
          (sum, _, i) =>
            sum +
            Object.entries(paper(q, i)).filter(
              ([pid, a]) =>
                !q.leftPlayers?.includes(pid) &&
                a.correct === null &&
                !a.exempt,
            ).length,
          0,
        );
  }
  return v;
}
export function stationActions(
  db: DatabaseSync,
  read: (code: string) => Quiz | undefined,
  save: (code: string, q: Quiz) => void,
  mark: (c: Card, v: string) => boolean | null,
  emit: (code: string, events: Outgoing[]) => void,
) {
  function persist(
    code: string,
    q: Quiz,
    settle = false,
    only?: string,
    gains: Record<string, number> = {},
  ) {
    const events: Outgoing[] = [];
    db.exec("BEGIN IMMEDIATE");
    try {
      if (settle) reconcileStation(db, code, q, only, events);
      events.push(...revealGains(db, code, q, gains));
      save(code, q);
      db.exec("COMMIT");
      emit(code, events);
    } catch (e) {
      try {
        db.exec("ROLLBACK");
      } catch {}
      throw e;
    }
  }
  return (code: string, role: string, id: string, a: Action) => {
    const q = read(code),
      run = q?.stationRuns?.[q.station];
    if (
      !q ||
      !run ||
      q.battles[q.station] ||
      q.step === "boss" ||
      q.step === "done"
    )
      return "Trạm không còn nhận thao tác này.";
    const gains = privateGains(q);
    if (stationTick(q)) {
      const closed = run.phase === "review";
      persist(code, q, closed, undefined, closed ? gains : {});
    }
    if (role === "player") {
      const s = run.sessions[id],
        i = a.target;
      if (
        run.phase !== "working" ||
        !s ||
        !Number.isInteger(i) ||
        i! < 0 ||
        i! >= size(q)
      )
        return "Câu đã khóa.";
      const c = q.bank[q.station][i!],
        p = paper(q, i!);
      if (a.op === "station:choose" || a.op === "station:skip") {
        if (
          c.role === "common" ||
          commons(q).some((j) => !s.finished.includes(j)) ||
          s.finished.includes(i!)
        )
          return "Nhiệm vụ không khả dụng.";
        if (isRecoveryLocked(q, s, i!))
          return "Hãy làm hoặc bỏ qua các câu thử thách trước.";
        if (a.op === "station:skip") {
          s.skipped.push(i!);
          s.finished.push(i!);
          if (s.active === i) {
            delete s.active;
            delete s.taskEnd;
          }
        } else {
          if (q.rules === 2 && c.role === "recovery")
            (s.base ??= {})[i!] ??= Number(
              db
                .prepare("SELECT length FROM players WHERE code=? AND id=?")
                .get(code, id)?.length,
            );
          activate(q, run, s, i!, Date.now());
        }
      } else if (a.op === "station:submit") {
        if (s.active !== i || Date.now() >= s.taskEnd! || p[id])
          return "Câu đã khóa hoặc đã nhận bài.";
        const value =
          typeof a.value === "string" ? a.value.normalize("NFC").trim() : "";
        if (!validAnswer(c, value)) return "Đáp án không hợp lệ.";
        p[id] = {
          value,
          correct: mark(c, value),
          points: 0,
          submittedAt: Date.now(),
        };
        s.finished.push(i!);
        next(q, run, s, Date.now());
        if (q.rules === 2) {
          persist(code, q, true, id);
          return "";
        }
      } else return "Không có quyền.";
      save(code, q);
      return "";
    }
    if (role !== "host") return "Không có quyền.";
    // Cộng giờ được bấm liên tiếp nên không phụ thuộc lượt cập nhật trước đó.
    if (a.op !== "station:extend" && a.revision !== q.revision)
      return "Lượt đã thay đổi. Hãy kiểm tra lại.";
    seedPaidLedger(q, run);
    let settle = false;
    if (a.op === "station:start" && run.phase === "ready") {
      refill(db, code);
      startStation(
        q,
        db
          .prepare("SELECT * FROM players WHERE code=?")
          .all(code)
          .filter((p) => p.active !== 0)
          .map((p) => String(p.id)),
      );
    } else if (a.op === "station:extend") {
      if (a.seconds !== 30 && a.seconds !== 60)
        return "Chỉ cộng thêm 30 hoặc 60 giây.";
      if (
        run.phase !== "working" ||
        !Object.values(run.sessions).some(
          (s) => !s.left && s.finished.length < size(q),
        )
      )
        return "Không còn câu nào đang mở để cộng thêm giờ.";
      extend(q, run, a.seconds * 1000);
    } else if (a.op === "station:close" && run.phase === "working") {
      close(q, run);
      settle = true;
    } else if (a.op === "station:reveal" && run.phase === "review") {
      run.revealed = true;
      q.shown = [...fields];
    } else if (a.op === "station:show" && run.revealed) {
      if (String(a.field) === "all")
        q.shown = q.shown.length ? [] : [...fields];
      else if (fields.includes(a.field))
        q.shown = q.shown.includes(a.field)
          ? q.shown.filter((f) => f !== a.field)
          : [...q.shown, a.field];
      else return "Lệnh không hợp lệ.";
    } else if (
      a.op === "station:grade" &&
      ["review", "scored"].includes(run.phase) &&
      typeof a.correct === "boolean" &&
      Number.isInteger(a.target) &&
      a.target! >= 0 &&
      a.target! < size(q) &&
      paper(q, a.target!)[a.id]
    ) {
      const p = paper(q, a.target!)[a.id];
      p.correct = a.correct;
      p.assessedAt = Date.now();
      (p.assessments ??= []).push({ correct: a.correct, at: p.assessedAt });
      settle = true;
    } else if (a.op === "station:score" && run.phase === "review") {
      if (
        q.bank[q.station]
          .slice(0, size(q))
          .some((_, i) =>
            Object.entries(paper(q, i)).some(
              ([pid, p]) =>
                !q.leftPlayers?.includes(pid) &&
                p.correct === null &&
                !p.exempt,
            ),
          )
      )
        return "Còn bài chờ giáo viên chấm.";
      run.phase = "scored";
      q.step = "result";
      settle = true;
    } else if (a.op === "station:boss" && run.phase === "scored") {
      q.step = "boss";
      q.index = 0;
      q.end = 0;
      q.expired = false;
      q.shown = [];
    } else return "Lệnh không hợp lệ.";
    q.revision++;
    persist(code, q, settle, undefined, a.op === "station:close" ? gains : {});
    return "";
  };
}
