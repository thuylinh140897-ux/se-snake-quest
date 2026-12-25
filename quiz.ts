import type { DatabaseSync } from "node:sqlite";
import { randomInt } from "node:crypto";
import { gradeAnswer, validAnswer } from "./answers.ts";
import type { QuizView, StudySet, Submission, Feedback } from "./shared.ts";
import { sample } from "./library.ts";
import { roles, standard, type Game, type Config, type Item } from "./bank.ts";
import type { Card } from "./questions.ts";
import { challenges } from "./boss-questions.ts";
import { battleOver, stations, type Rules, type Battle } from "./shared.ts";
import type { ReviewRun } from "./report-types.ts";
import {
  close as closeStation,
  joinStation,
  privateGains,
  refill,
  revealGains,
  newRun,
  stationTick,
  stationView,
  stationActions,
  reconcileStation,
  startStation,
  type Outgoing,
} from "./station-flow.ts";
import { validBossRules, computeBoss, resolveBoss } from "./boss.ts";
export type Quiz = Pick<
  QuizView,
  "station" | "index" | "step" | "revision" | "end" | "expired" | "shown"
> & {
  /** 2 = luật Đấu trường rắn 2.0. Phòng cũ không có trường này và giữ luật cũ. */
  rules?: 2;
  endedAt?: number;
  mapMode?: boolean;
  catalog?: Game["catalog"];
  leftPlayers?: string[];
  route?: Pick<
    import("./bank.ts").Stage,
    "id" | "title" | "subject" | "bossName" | "award"
  >[];
  ceremonies?: Record<string, import("./shared.ts").StationCeremony>;
  completedStations?: number[];
  minutes: number[];
  bank: Item[][];
  config: Config;
  battles: Battle[];
  answers: Record<string, Submission>[];
  reviews?: ReviewRun[];
  reviewActive?: boolean;
  rounds?: Record<
    string,
    {
      openedAt?: number;
      publishedAt?: number;
      lengths?: Record<string, number>;
    }
  >;
  stationRuns?: import("./station-flow.ts").StationRun[];
};
export type Action = {
  target?: number;
  /** Số bài chưa duyệt mà giáo viên đã đồng ý bỏ qua khi kết thúc game. */
  skip?: number;
  seconds?: number;
  rules?: Rules;
  op: string;
  revision: number;
  id: string;
  correct: boolean;
  field: keyof Feedback;
  value: string;
};
/** Màn hình duyệt chỉ hiện đáp án; lời giải vẫn được giữ trong ngân hàng câu hỏi. */
const fields: (keyof Feedback)[] = ["answer"];
const visible = (shown: (keyof Feedback)[]) =>
  shown.filter((f) => fields.includes(f));
const personal = (q: Quiz, i = q.station) =>
  q.bank[i].findIndex((c) => c.role === "boss");
function ordinal(q: Quiz, index = q.index) {
  const isBoss = index >= personal(q);
  return q.bank.reduce(
    (sum, cards, i) => {
      const n = personal(q, i);
      return (
        sum +
        (isBoss
          ? n + (i < q.station ? cards.length - n : 0)
          : i < q.station
            ? n
            : 0)
      );
    },
    isBoss ? index - personal(q) : index,
  );
}
function targetAt(q: Quiz, key: number) {
  for (let station = 0; station < q.bank.length; station++)
    for (let index = 0; index < q.bank[station].length; index++) {
      if (ordinal({ ...q, station }, index) === key) return { station, index };
    }
}
const answers = (q: Quiz) => q.answers[ordinal(q)];
const pending = (q: Quiz) =>
  Object.entries(answers(q)).filter(
    ([pid, a]) =>
      !q.leftPlayers?.includes(pid) && a.correct === null && !a.exempt,
  ).length;
/** Bài chưa duyệt trong cả game, không tính học sinh đã thoát. */
const ungraded = (q: Quiz) =>
  q.answers
    .flatMap((papers) => Object.entries(papers))
    .filter(
      ([pid, a]) =>
        !q.leftPlayers?.includes(pid) && a.correct === null && !a.exempt,
    ).length;
const eligible = (q: Quiz, id: string) =>
  q.bank[q.station].some(
    (c, i) => c.role === "common" && !q.answers[ordinal(q, i)][id]?.correct,
  );
function grade(card: Card, value: string) {
  return gradeAnswer(card, value);
}
function baseView(
  q: Quiz,
  role: string,
  id: string,
  segments?: number,
): QuizView {
  if (q.mapMode && q.step === "map") {
    const route =
      q.route ??
      q.bank.map((_, i) => ({
        id: "subject-" + i,
        title: stations[i] ?? "Trạm " + (i + 1),
        subject: i,
      }));
    const catalog = q.catalog ?? route.map((s) => ({ ...s, ready: true }));
    return {
      map: {
        stations: catalog.map((c) => {
          const index = route.findIndex((s) => s.id === c.id);
          const completed = q.completedStations?.includes(index);
          return {
            index,
            id: c.id,
            title: c.title,
            subject: c.subject,
            status:
              !c.ready || index < 0
                ? "locked"
                : completed
                  ? "completed"
                  : "available",
            ...(completed ? { won: q.battles[index]?.hp === 0 } : {}),
          };
        }),
        completed: q.completedStations?.length ?? 0,
        total: catalog.length,
        playable: route.length,
      },
      station: q.station,
      index: 0,
      step: "map",
      revision: q.revision,
      now: Date.now(),
      end: 0,
      duration: 0,
      expired: false,
      shown: [],
      personal: 0,
      total: 0,
      topic: "Bản đồ trạm",
      recovery: false,
      count: 0,
      pending: 0,
    };
  }
  if (q.reviewActive && q.reviews?.length) {
    const run = q.reviews.at(-1)!;
    const card = q.bank[run.station][run.index],
      mine = run.answers[id],
      host = role === "host",
      result = run.step === "result";
    const v: QuizView = {
      reviewing: true,
      station: run.station,
      index: run.index,
      step: run.step,
      revision: q.revision,
      now: Date.now(),
      end: run.end,
      duration: run.seconds * 1000,
      expired: run.expired,
      shown: visible(run.shown),
      personal: personal(q, run.station),
      total: q.bank[run.station].length,
      recovery: false,
      topic: "Củng cố · Không đổi điểm",
      question: {
        kind: card.kind,
        text: card.text,
        options: card.options,
        parts: card.parts,
        image: card.image,
        alt: card.alt,
      },
      count: Object.keys(run.answers).length,
      pending: host
        ? Object.values(run.answers).filter((a) => a.correct === null).length
        : 0,
    };
    if (host && run.step !== "open") v.feedback = { answer: card.answer };
    else if (result) {
      v.feedback = {};
      for (const key of v.shown) v.feedback[key] = card[key];
    }
    if (host && run.step !== "open") v.papers = run.answers;
    if (role === "player" && mine)
      v.mine = result ? mine : { value: mine.value };
    return v;
  }
  if (
    q.stationRuns &&
    !q.battles[q.station] &&
    !["boss", "done"].includes(q.step)
  )
    return stationView(q, role, id, segments);
  const a = answers(q),
    host = role === "host",
    result = q.step === "result",
    mine = a[id];
  const item = q.bank[q.station][q.index],
    roleKey = item.role;
  const pair = roleKey === "boss" ? null : q.config.points[roleKey];
  const v: QuizView = {
    total: q.bank[q.station].length,
    personal: personal(q),
    recovery: roleKey === "recovery",
    topic:
      roles[roleKey] +
      (pair ? " · +" + pair[0] + (pair[1] ? " / −" + pair[1] : "") : ""),
    suggested: host ? item.seconds : undefined,
    step: q.step,
    station: q.station,
    index: q.index,
    revision: q.revision,
    end: q.end,
    expired: q.expired,
    now: Date.now(),
    duration: q.minutes[q.station] * 60000,
    count: Object.keys(a).length,
    pending: host ? pending(q) : 0,
    shown: visible(q.shown),
  };
  if (q.step === "done") v.wins = q.battles.filter((b) => b?.hp === 0).length;
  else if (q.index >= v.personal || q.step === "boss") {
    const rules = q.config.boss[q.station];
    v.battle = q.battles[q.station] ?? { rules, hp: rules.hp };
    v.battle = {
      ...v.battle,
      exemptIds: host
        ? Object.keys(a).filter((pid) => a[pid].exempt)
        : undefined,
    };
    v.duration = v.battle.rules.seconds * 1000;
  }
  if (["open", "locked", "result"].includes(q.step)) {
    const card = q.bank[q.station][q.index];
    const { kind, text, image, alt, options, parts } = card;
    v.question = { kind, text, image, alt, options, parts };
    if (host && q.step !== "open") v.feedback = { answer: card.answer };
    else if (result) {
      v.feedback = {};
      for (const key of v.shown) v.feedback[key] = card[key];
    }
    if (host && q.step !== "open") v.papers = a;
    if (role === "player") {
      if (mine) v.mine = result ? mine : { value: mine.value };
      if (v.recovery) v.eligible = eligible(q, id);
    }
  }
  return v;
}
export function view(
  q: Quiz,
  role: string,
  id: string,
  segments?: number,
): QuizView {
  const v = baseView(q, role, id, segments),
    route = q.route?.[v.station];
  v.stationId = route?.id ?? "subject-" + v.station;
  v.stationTitle =
    route?.title ?? stations[v.station] ?? "Trạm " + (v.station + 1);
  v.bossName = route?.bossName;
  v.award = route?.award;
  v.stationCount = q.bank.length;
  v.mapMode = q.mapMode;
  v.stationSubject = route?.subject ?? v.station;
  const run = q.stationRuns?.[q.station];
  if (
    role === "player" &&
    run &&
    run.phase !== "ready" &&
    !q.reviewActive &&
    !["map", "done"].includes(q.step)
  )
    v.waiting = !(
      q.battles[q.station]?.roster?.includes(id) ??
      Object.hasOwn(run.sessions, id)
    );
  if (!q.reviewActive && q.step === "result")
    v.stationResult = q.ceremonies?.[String(q.station)];
  return v;
}
/** A station counts as played once its Boss battle has been settled. */
export function studyStations(q: Quiz): StudySet["stations"] {
  return q.bank.flatMap((items, i) =>
    items.length
      ? [
          {
            title: q.route?.[i]?.title ?? stations[i] ?? "Trạm " + (i + 1),
            subject: q.route?.[i]?.subject ?? i,
            played: !!q.completedStations?.includes(i),
            items,
          },
        ]
      : [],
  );
}
export function quizzes(db: DatabaseSync) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS quizzes(code TEXT PRIMARY KEY REFERENCES rooms(code) ON DELETE CASCADE, data TEXT, deadline INTEGER)",
  );
  /** Sự kiện vừa được áp dụng, chờ máy chủ gửi đi; không lưu nên không bao giờ phát lại. */
  const outbox = new Map<string, Outgoing[]>();
  const emit = (code: string, events: Outgoing[]) => {
    if (events.length)
      outbox.set(code, [...(outbox.get(code) ?? []), ...events]);
  };
  function drain(code: string) {
    const events = outbox.get(code) ?? [];
    outbox.delete(code);
    return events;
  }
  const lengthsOf = (code: string) =>
    Object.fromEntries(
      db
        .prepare("SELECT id,length FROM players WHERE code=?")
        .all(code)
        .map((p) => [String(p.id), Number(p.length)]),
    );
  function emitEnd(code: string, q: Quiz) {
    const people = db
        .prepare("SELECT * FROM players WHERE code=?")
        .all(code)
        .filter((p) => p.active !== 0),
      most = Math.max(...people.map((p) => Number(p.length)));
    emit(code, [
      {
        event: {
          id: "game-end",
          station: q.station,
          type: "game:end",
          kings: people
            .filter((p) => Number(p.length) === most)
            .map((p) => String(p.id)),
        },
      },
    ]);
  }
  function read(code: string) {
    const row = db.prepare("SELECT data FROM quizzes WHERE code=?").get(code);
    if (!row) return;
    const q = JSON.parse(String(row.data)) as Quiz;
    if (!q.battles) {
      q.battles = [];
      q.bank = q.bank.map((cards, i) => [...cards, ...challenges[i]] as Item[]);
      q.answers.push(...Array.from({ length: 9 }, () => ({})));
    }
    if (!q.config) {
      q.config = standard();
      q.bank.forEach((set) =>
        set.forEach(
          (c, i) =>
            (c.role =
              i < 3
                ? "common"
                : i < 5
                  ? "challenge"
                  : i === 5
                    ? "recovery"
                    : "boss"),
        ),
      );
    }
    return q;
  }
  function save(code: string, q: Quiz) {
    const run = q.stationRuns?.[q.station];
    const deadline =
      run?.phase === "working"
        ? Math.min(
            run.end,
            ...Object.values(run.sessions).flatMap((s) =>
              s.taskEnd ? [s.taskEnd] : [],
            ),
          )
        : q.expired
          ? 0
          : q.end;
    db.prepare("INSERT OR REPLACE INTO quizzes VALUES(?,?,?)").run(
      code,
      JSON.stringify(q),
      deadline,
    );
  }
  function init(
    code: string,
    minutes: number[],
    game: Game = sample(true),
    flow = "self",
  ) {
    const stages = game.stages;
    const bank = stages
      ? stages.map((s) => s.items)
      : [0, 1, 2].map((i) => game.items.filter((c) => c.subject === i));
    save(code, {
      minutes: stages ? stages.map((s) => s.minutes) : minutes,
      route: stages?.map(({ id, title, subject, bossName, award }) => ({
        id,
        title,
        subject,
        bossName,
        award,
      })),
      mapMode: flow === "map",
      catalog: game.catalog,
      ...(flow === "map" ? { completedStations: [] } : {}),
      bank,
      config: stages
        ? {
            ...game.config,
            boss: stages.map((s) => s.boss),
            minutes: stages.map((s) => s.minutes),
          }
        : game.config,
      battles: [],
      station: 0,
      index: 0,
      step: flow === "map" ? "map" : "ready",
      revision: 0,
      end: 0,
      expired: false,
      shown: [],
      answers: Array.from({ length: bank.flat().length }, () => ({})),
      ...(flow === "legacy"
        ? {}
        : { rules: 2 as const, stationRuns: bank.map(() => newRun()) }),
    });
  }
  function expire(code: string) {
    const q = read(code);
    if (q?.stationRuns?.[q.station]?.phase === "working") {
      const gains = privateGains(q),
        changed = stationTick(q);
      if (changed) {
        const events: Outgoing[] = [];
        db.exec("BEGIN IMMEDIATE");
        try {
          if (q.stationRuns[q.station].phase === "review") {
            reconcileStation(db, code, q, undefined, events);
            events.push(...revealGains(db, code, q, gains));
          }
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
      return changed;
    }
    if (q?.reviewActive) {
      const run = q.reviews!.at(-1)!;
      if (run.expired || !run.end || run.end > Date.now()) return false;
      run.expired = true;
      if (run.step === "open") run.step = "locked";
      q.end = 0;
      q.revision++;
      save(code, q);
      return true;
    }
    if (!q || q.expired || !q.end || q.end > Date.now()) return false;
    q.expired = true;
    if (q.step === "open") q.step = "locked";
    q.revision++;
    save(code, q);
    return true;
  }
  const stationAction = stationActions(db, read, save, grade, emit);
  function apply(
    code: string,
    role: string,
    id: string,
    a: Action,
    onlineIds?: string[],
  ) {
    const q = read(code);
    if (q && a?.op === "game:end") return endGame(code, q, role, a);
    if (
      q?.mapMode &&
      a &&
      typeof a.op === "string" &&
      (a.op.startsWith("map:") || (a.op === "advance" && q.step === "result"))
    ) {
      if (role !== "host") return "Chỉ giáo viên được chọn trạm.";
      if (q.revision !== a.revision)
        return "Lượt đã thay đổi. Hãy kiểm tra lại.";
      if (["map:pick", "map:random"].includes(a.op) && q.step === "map") {
        if (onlineIds && onlineIds.length === 0)
          return "Cần ít nhất 1 học sinh trực tuyến.";
        const remaining = q.bank.flatMap((_, i) =>
          q.completedStations?.includes(i) ? [] : [i],
        );
        if (!remaining.length) return "Đã hoàn thành các trạm có câu hỏi.";
        if (a.op === "map:pick" && !remaining.includes(a.target as number))
          return "Trạm này đã chơi hoặc chưa có câu hỏi. Hãy chọn trạm khác.";
        const roster = db
          .prepare("SELECT * FROM players WHERE code=?")
          .all(code)
          .filter((p) => p.active !== 0)
          .map((p) => String(p.id));
        if (!roster.length) return "Cần ít nhất 1 học sinh tham gia.";
        q.station =
          a.op === "map:pick"
            ? a.target!
            : remaining[randomInt(remaining.length)];
        q.index = 0;
        startStation(q, roster);
        q.revision++;
        db.exec("BEGIN IMMEDIATE");
        try {
          refill(db, code);
          save(code, q);
          db.exec("COMMIT");
        } catch (e) {
          try {
            db.exec("ROLLBACK");
          } catch {}
          throw e;
        }
        return "";
      }
      if (
        (a.op === "map:home" || a.op === "advance") &&
        q.step === "result" &&
        q.ceremonies?.[String(q.station)]
      ) {
        q.step = "map";
        q.end = 0;
        q.expired = false;
        q.shown = [];
        q.revision++;
        save(code, q);
        return "";
      }
      return "Hãy hoàn thành trận hiện tại trước khi về bản đồ.";
    }
    if (q && a && typeof a.op === "string" && a.op.startsWith("station:")) {
      if (q.mapMode && q.step === "map")
        return "Giáo viên cần chọn một trạm trước.";
      const error = stationAction(code, role, id, a);
      if (!error && a.op === "station:boss") {
        const latest = read(code)!;
        return apply(
          code,
          role,
          id,
          { ...a, op: "begin", revision: latest.revision },
          onlineIds,
        );
      }
      return error;
    }
    if (!q || !a || q.revision !== a.revision)
      return "Lượt đã thay đổi. Hãy kiểm tra lại.";
    if (typeof a.op !== "string") return "Lệnh không hợp lệ.";
    if (a.op.startsWith("review:")) return reviewAction(code, q, role, id, a);
    if (
      q.stationRuns &&
      !q.battles[q.station] &&
      !["boss", "done"].includes(q.step)
    )
      return "Hãy dùng luồng làm bài của trạm.";
    if (q.step === "done" || q.reviewActive)
      return "Ván đã hoàn thành. Hãy dùng lượt củng cố.";
    if (q.end && !q.expired && Date.now() >= q.end) return "Đã hết giờ.";
    const card = q.bank[q.station][q.index],
      papers = answers(q);
    if (a.op === "submit") {
      if (role !== "player" || q.step !== "open" || q.expired)
        return "Câu đã khóa.";
      if (
        q.battles[q.station]?.roster &&
        !q.battles[q.station].roster!.includes(id)
      )
        return "Em không thuộc đội hình Boss này.";
      const value =
        typeof a.value === "string" ? a.value.normalize("NFC").trim() : "";
      if (!validAnswer(card, value)) return "Đáp án không hợp lệ.";
      if (papers[id]) return "Đã nhận bài trước đó.";
      papers[id] = {
        value,
        correct: grade(card, value),
        points: 0,
        submittedAt: Date.now(),
      };
      save(code, q);
      return "";
    }
    if (role !== "host") return "Không có quyền.";
    const changes: [string, number][] = [],
      events: Outgoing[] = [],
      total = q.bank[q.station].length,
      mark = [q.station, q.index].join("-");
    const battle = q.battles[q.station];
    const award = (pid: string, p: Submission) => {
      if (card.role === "boss") return;
      const [gain, loss] = q.config.points[card.role];
      const length = Number(
        db
          .prepare("SELECT length FROM players WHERE id=? AND code=?")
          .get(pid, code)?.length,
      );
      const next =
        card.role === "recovery" && !eligible(q, pid)
          ? 0
          : p.correct
            ? gain
            : -Math.min(loss, length - p.points - 1);
      changes.push([pid, next - p.points]);
      p.points = next;
    };
    if (a.op === "begin" && q.step === "boss") {
      const rules = a.rules === undefined ? q.config.boss[q.station] : a.rules;
      if (!rules || !validBossRules(rules))
        return "Thông số Boss ngoài phạm vi cho phép.";
      const sessions = q.stationRuns?.[q.station].sessions;
      const roster = (
        onlineIds ??
        db
          .prepare("SELECT id FROM players WHERE code=?")
          .all(code)
          .map((p) => String(p.id))
      ).filter((pid) => !sessions || (sessions[pid] && !sessions[pid].left));
      const prior: { id: string; correct: boolean }[] = [];
      let common = 0,
        challenge = 0;
      q.bank[q.station].forEach((c, i) => {
        if (!(
          (c.role === "common" && common++ < 3) ||
          (c.role === "challenge" && challenge++ < 2)
        ))
          return;
        for (const pid of roster) {
          const opened = q.stationRuns
            ? q.stationRuns[q.station].sessions[pid]?.opened.includes(i)
            : q.rounds?.[String(ordinal(q, i))]?.openedAt;
          if (opened)
            prior.push({
              id: pid,
              correct: q.answers[ordinal(q, i)][pid]?.correct === true,
            });
        }
      });
      try {
        q.battles[q.station] = q.stationRuns
          ? computeBoss({
              roster,
              rules,
              previous: prior,
              possible: prior.length,
            })
          : { rules: { ...rules, maxLoss: 60 }, hp: rules.hp };
        if (q.rules === 2)
          Object.assign(q.battles[q.station], { floor: 0, early: true });
      } catch (e) {
        return e instanceof Error ? e.message : "Không thể bắt đầu Boss.";
      }
      const { seconds } = rules;
      q.index = personal(q);
      q.step = "open";
      q.expired = false;
      q.end = Date.now() + seconds * 1000;
    } else if (a.op === "open" && q.step === "ready" && !q.expired) {
      q.end ||=
        Date.now() +
        (battle ? battle.rules.seconds * 1000 : q.minutes[q.station] * 60000);
      q.step = "open";
    } else if (a.op === "lock" && q.step === "open") {
      q.step = "locked";
      if (battle) q.end = 0;
    } else if (
      a.op === "technical" &&
      battle &&
      ["open", "locked", "result"].includes(q.step) &&
      battle.roster?.includes(a.id)
    ) {
      const p = (papers[a.id] ??= {
        value: "Không nộp được do lỗi kỹ thuật",
        correct: false,
        points: 0,
        submittedAt: Date.now(),
      });
      if (p.exempt) return "Đã miễn phạt cho học sinh này.";
      p.exempt = true;
      if (q.step === "result" && p.points < 0) {
        changes.push([a.id, -p.points]);
        const before = lengthsOf(code)[a.id];
        events.push({
          event: {
            id: [mark, a.id, "adjust"].join("-"),
            station: q.station,
            index: q.index,
            type: "segments",
            playerId: a.id,
            before,
            after: before - p.points,
            delta: -p.points,
            reason: "adjust",
          },
        });
        battle.lossUsed ??= {};
        battle.lossUsed[a.id] = Math.max(
          0,
          (battle.lossUsed[a.id] ?? 0) + p.points,
        );
        p.points = 0;
      }
      if (q.step === "result" && p.correct === false && battle.wrongCounts) {
        battle.wrongCounts[a.id] = Math.max(
          0,
          (battle.wrongCounts[a.id] ?? 0) - 1,
        );
        if (battle.wrongCounts[a.id] < 3)
          battle.defeated = battle.defeated?.filter((pid) => pid !== a.id);
      }
    } else if (
      a.op === "grade" &&
      (q.step === "locked" || (!battle && q.step === "result")) &&
      typeof a.correct === "boolean" &&
      Object.hasOwn(papers, a.id)
    ) {
      const paper = papers[a.id];
      paper.correct = a.correct;
      paper.assessedAt = Date.now();
      (paper.assessments ??= []).push({
        correct: a.correct,
        at: paper.assessedAt,
      });
      if (q.step === "result") award(a.id, paper);
    } else if (a.op === "publish" && q.step === "locked" && !pending(q)) {
      if (battle) {
        const lengths = lengthsOf(code);
        const resolved = resolveBoss(
          battle,
          papers,
          lengths,
          q.index === total - 1,
        );
        q.battles[q.station] = resolved.battle;
        if (q.stationRuns)
          events.push(...bossEvents(q, resolved.battle, papers, lengths, mark));
        for (const [pid, delta] of Object.entries(resolved.deltas)) {
          changes.push([pid, delta]);
          if (papers[pid])
            papers[pid].points = -(resolved.battle.last?.losses[pid] ?? 0);
        }
        q.end = 0;
        q.expired = false;
        if (q.stationRuns) q.shown = [...fields];
      } else for (const [pid, p] of Object.entries(papers)) award(pid, p);
      q.step = "result";
    } else if (
      a.op === "show" &&
      q.step === "result" &&
      fields.includes(a.field)
    ) {
      q.shown = q.shown.includes(a.field)
        ? q.shown.filter((f) => f !== a.field)
        : [...q.shown, a.field];
    } else if (
      a.op === "next" &&
      q.step === "result" &&
      !q.expired &&
      !(battle && battleOver(battle, q.index, total)) &&
      q.index < (battle ? total : personal(q)) - 1
    ) {
      if (battle) delete battle.last;
      q.index++;
      q.step = q.stationRuns && battle ? "open" : "ready";
      if (q.stationRuns && battle)
        q.end = Date.now() + battle.rules.seconds * 1000;
      q.shown = [];
    } else if (
      a.op === "boss" &&
      !battle &&
      ((q.step === "result" && (q.index === personal(q) - 1 || q.expired)) ||
        (q.step === "ready" && q.expired)) &&
      !pending(q)
    ) {
      q.step = "boss";
      q.end = 0;
      q.expired = false;
      q.shown = [];
    } else if (
      a.op === "finish-stations" &&
      ((q.step === "result" && q.ceremonies?.[String(q.station)]) ||
        (q.step === "map" && !!q.completedStations?.length))
    ) {
      q.step = "done";
      q.end = 0;
      q.expired = false;
    } else if (
      a.op === "advance" &&
      q.step === "result" &&
      battle &&
      battleOver(battle, q.index, total)
    ) {
      q.shown = [];
      if (q.station === q.bank.length - 1) q.step = "done";
      else {
        q.station++;
        q.step = "ready";
        q.index = 0;
        q.expired = false;
      }
    } else
      return pending(q) ? "Còn bài chờ giáo viên chấm." : "Lệnh không hợp lệ.";
    q.revision++;
    const key = String(ordinal(q));
    q.rounds ??= {};
    if (
      a.op === "open" ||
      a.op === "begin" ||
      (a.op === "next" && q.step === "open")
    )
      q.rounds[key] = { openedAt: Date.now() };
    db.exec("BEGIN IMMEDIATE");
    try {
      const update = db.prepare(
        "UPDATE players SET score=score+?,length=length+? WHERE code=? AND id=?",
      );
      for (const [pid, delta] of changes) {
        const member = db
          .prepare("SELECT * FROM players WHERE code=? AND id=?")
          .get(code, pid);
        if (member?.active !== 0) update.run(delta, delta, code, pid);
      }
      if (
        q.stationRuns &&
        ["publish", "technical"].includes(a.op) &&
        q.step === "result" &&
        q.bank[q.station][q.index].role === "boss" &&
        battleOver(q.battles[q.station], q.index, total)
      ) {
        const b = q.battles[q.station],
          identity = q.route?.[q.station] ?? {
            id: "subject-" + q.station,
            title: stations[q.station] ?? "Trạm " + (q.station + 1),
          };
        const rows = db.prepare("SELECT * FROM players WHERE code=?").all(code);
        const roster = b.roster ?? rows.map((p) => String(p.id));
        const people = rows
          .filter((p) => p.active !== 0 && roster.includes(String(p.id)))
          .map((p) => ({
            id: String(p.id),
            name: String(p.name ?? p.id),
            length: Number(p.length),
            damage: q.bank[q.station].reduce(
              (sum, c, i) =>
                sum +
                (c.role === "boss" &&
                q.answers[ordinal(q, i)][String(p.id)]?.correct === true
                  ? b.rules.damage
                  : 0),
              0,
            ),
          }));
        const maximum = Math.max(...people.map((p) => p.length));
        q.ceremonies ??= {};
        q.ceremonies[String(q.station)] = {
          stationId: identity.id,
          title: identity.title,
          won: b.hp === 0,
          completedAt: Date.now(),
          players: people.map((p) => ({
            ...p,
            rank: 1 + people.filter((other) => other.length > p.length).length,
            warrior: b.hp === 0 && p.damage > 0,
            ...(q.rules === 2 ? {} : { king: p.length === maximum }),
          })),
        };
        if (a.op === "publish")
          events.push({
            event: {
              id: q.station + "-battle-end",
              station: q.station,
              type: "battle:end",
              won: b.hp === 0,
              warriors: q.ceremonies[String(q.station)].players
                .filter((p) => p.warrior)
                .map((p) => p.id),
            },
          });
        q.completedStations ??= [];
        if (!q.completedStations.includes(q.station))
          q.completedStations.push(q.station);
      }
      if (a.op === "publish" || a.op === "grade") {
        q.rounds[key] = {
          ...q.rounds[key],
          ...(a.op === "publish" ? { publishedAt: Date.now() } : {}),
          lengths: lengthsOf(code),
        };
      }
      save(code, q);
      db.exec("COMMIT");
    } catch (e) {
      try {
        db.exec("ROLLBACK");
      } catch {}
      throw e;
    }
    emit(code, events);
    if (q.step === "done") emitEnd(code, q);
    return "";
  }
  /** Sự kiện của một câu Boss vừa được giáo viên xác nhận. */
  function bossEvents(
    q: Quiz,
    b: Battle,
    papers: Record<string, Submission>,
    lengths: Record<string, number>,
    mark: string,
  ): Outgoing[] {
    const base = { station: q.station, index: q.index },
      hit = b.last!,
      events: Outgoing[] = [],
      push = (event: Outgoing["event"]) => events.push({ event });
    for (const pid of b.roster ?? []) {
      if (q.leftPlayers?.includes(pid)) continue;
      const p = papers[pid],
        mine = { ...base, playerId: pid },
        lost = hit.losses[pid] ?? 0;
      if (p && !p.exempt && p.correct !== null)
        push({
          ...mine,
          id: [mark, pid, "answer"].join("-"),
          type: "answer",
          role: "boss",
          correct: p.correct,
        });
      if (lost)
        push({
          ...mine,
          id: [mark, pid, "segments"].join("-"),
          type: "segments",
          before: lengths[pid],
          after: hit.mid[pid],
          delta: -lost,
          reason: "boss",
        });
      if (hit.bonus)
        push({
          ...mine,
          id: [mark, pid, "bonus"].join("-"),
          type: "segments",
          before: hit.mid[pid],
          after: hit.mid[pid] + hit.bonus,
          delta: hit.bonus,
          reason: "boss-bonus",
        });
    }
    if (hit.attackers.length)
      push({
        ...base,
        id: mark + "-damage",
        type: "boss:damage",
        before: hit.before,
        after: b.hp,
        amount: hit.before - b.hp,
        attackers: hit.attackers,
      });
    if (hit.before > 0 && b.hp === 0)
      push({ ...base, id: mark + "-defeated", type: "boss:defeated" });
    return events;
  }
  /** Chốt kết quả cuối cùng: dừng đồng hồ, khóa bài, giữ nguyên các thưởng đã cộng. */
  function endGame(code: string, q: Quiz, role: string, a: Action) {
    if (role !== "host") return "Chỉ giáo viên được kết thúc game.";
    if (q.step === "done") return "Game đã kết thúc.";
    const left = ungraded(q);
    if (left > (Number.isInteger(a.skip) ? a.skip! : 0))
      return (
        "Còn " +
        left +
        " bài chưa duyệt. Hãy duyệt xong hoặc xác nhận bỏ qua để kết thúc."
      );
    const run = q.stationRuns?.[q.station];
    if (run?.phase === "working") closeStation(q, run);
    if (q.stationRuns) q.completedStations ??= [];
    q.step = "done";
    q.end = 0;
    q.expired = false;
    q.shown = [];
    q.endedAt = Date.now();
    q.revision++;
    save(code, q);
    emitEnd(code, q);
    return "";
  }
  /** Đưa học sinh vừa vào phòng vào trạm đang làm bài, nếu còn câu phù hợp. */
  function admit(code: string, id: string) {
    const q = read(code);
    if (q && q.step !== "done" && joinStation(q, id)) save(code, q);
  }
  function reviewAction(
    code: string,
    q: Quiz,
    role: string,
    id: string,
    a: Action,
  ) {
    if (q.step !== "done") return "Chỉ củng cố sau khi hoàn thành ba trạm.";
    if (a.op === "review:start") {
      if (role !== "host" || q.reviewActive)
        return "Không có quyền hoặc đang có lượt củng cố.";
      if (
        !Number.isInteger(a.target) ||
        !Number.isInteger(a.seconds) ||
        a.seconds! < 5 ||
        a.seconds! > 300
      )
        return "Chọn câu và thời gian từ 5 đến 300 giây.";
      const target = targetAt(q, a.target!);
      if (!target) return "Không tìm thấy câu hỏi.";
      const roster = db
        .prepare("SELECT id FROM players WHERE code=?")
        .all(code);
      if (
        !roster.some(
          (p) => q.answers[a.target!][String(p.id)]?.correct !== true,
        )
      )
        return "Câu này không có bài sai hoặc bỏ lỡ.";
      (q.reviews ??= []).push({
        id: String(Date.now()) + "-" + q.revision,
        ...target,
        step: "open",
        end: Date.now() + a.seconds! * 1000,
        seconds: a.seconds!,
        expired: false,
        shown: [],
        answers: {},
      });
      q.reviewActive = true;
    } else {
      const run = q.reviewActive && q.reviews?.at(-1);
      if (!run) return "Không có lượt củng cố đang mở.";
      const card = q.bank[run.station][run.index];
      if (a.op === "review:submit") {
        if (role !== "player" || run.step !== "open" || Date.now() >= run.end)
          return "Câu củng cố đã khóa.";
        if (Object.hasOwn(run.answers, id)) return "Đã nhận bài trước đó.";
        const value =
          typeof a.value === "string" ? a.value.normalize("NFC").trim() : "";
        if (!validAnswer(card, value)) return "Đáp án không hợp lệ.";
        run.answers[id] = {
          value,
          correct: grade(card, value),
          points: 0,
          submittedAt: Date.now(),
        };
        save(code, q);
        return "";
      }
      if (role !== "host") return "Không có quyền.";
      if (a.op === "review:lock" && run.step === "open") {
        run.step = "locked";
        run.end = 0;
      } else if (
        a.op === "review:grade" &&
        ["locked", "result"].includes(run.step) &&
        Object.hasOwn(run.answers, a.id) &&
        typeof a.correct === "boolean"
      ) {
        const paper = run.answers[a.id];
        paper.correct = a.correct;
        paper.assessedAt = Date.now();
        (paper.assessments ??= []).push({
          correct: a.correct,
          at: paper.assessedAt,
        });
      } else if (a.op === "review:publish" && run.step === "locked") {
        if (Object.values(run.answers).some((p) => p.correct === null))
          return "Còn bài chờ giáo viên chấm.";
        run.step = "result";
        run.end = 0;
      } else if (
        a.op === "review:show" &&
        run.step === "result" &&
        fields.includes(a.field)
      ) {
        run.shown = run.shown.includes(a.field)
          ? run.shown.filter((k) => k !== a.field)
          : [...run.shown, a.field];
      } else if (a.op === "review:finish" && run.step === "result") {
        q.reviewActive = false;
      } else return "Lệnh củng cố không hợp lệ.";
    }
    q.end = q.reviewActive ? q.reviews!.at(-1)!.end : 0;
    q.expired = false;
    q.revision++;
    save(code, q);
    return "";
  }
  function due() {
    return db
      .prepare("SELECT code FROM quizzes WHERE deadline>0 AND deadline<=?")
      .all(Date.now())
      .map((r) => String(r.code));
  }
  function leave(code: string, id: string) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const q = read(code);
      if (q?.step === "done")
        // Kết quả đã chốt: chỉ rời phòng, giữ số đốt và danh hiệu.
        db.prepare(
          "UPDATE players SET active=0,token=NULL WHERE code=? AND id=?",
        ).run(code, id);
      else
        db.prepare(
          "UPDATE players SET length=?,score=0,active=0,token=NULL WHERE code=? AND id=?",
        ).run(q?.config.initial ?? 5, code, id);
      if (q && q.step !== "done") {
        q.leftPlayers ??= [];
        if (!q.leftPlayers.includes(id)) q.leftPlayers.push(id);
        const session = q.stationRuns?.[q.station].sessions[id];
        if (session) session.left = true;
        q.revision++;
        save(code, q);
      }
      db.exec("COMMIT");
    } catch (e) {
      try {
        db.exec("ROLLBACK");
      } catch {}
      throw e;
    }
  }
  return { read, init, apply, expire, due, leave, admit, drain };
}
