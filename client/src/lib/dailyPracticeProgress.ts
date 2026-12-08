import type { DailySentenceQuestion } from "@shared/dailyPractice";
import { dailyPracticeRanges } from "@shared/dailyPractice";
import { isReadingDate } from "@shared/dailyReading";
import {
  isCorrect,
  shuffledTokens,
  type LearningState,
  type Mode,
  type Session,
} from "./learning";

export const DAILY_STORAGE_PREFIX = "juzip5-daily-practice-v1:";
const levels = [
  "basic",
  "basic",
  "standard",
  "standard",
  "standard",
  "challenge",
  "challenge",
];
const record = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === "string" && !!v.trim();
const permutation = (v: unknown, length: number): v is number[] =>
  Array.isArray(v) &&
  v.length === length &&
  new Set(v).size === length &&
  v.every(i => Number.isInteger(i) && i >= 0 && i < length);

export function isDailyQuestions(
  date: string,
  value: unknown
): value is DailySentenceQuestion[] {
  return (
    isReadingDate(date) &&
    Array.isArray(value) &&
    value.length === 7 &&
    value.every((q, i) => {
      if (
        !record(q) ||
        q.id !== `daily-${date}-${i + 1}` ||
        q.level !== levels[i] ||
        !text(q.topic) ||
        !text(q.hint) ||
        !text(q.explanation) ||
        !Array.isArray(q.tokens) ||
        !q.tokens.every(text)
      )
        return false;
      const tokens = q.tokens;
      const range =
        dailyPracticeRanges[q.level as DailySentenceQuestion["level"]];
      return (
        q.tokens.length >= range[0] &&
        q.tokens.length <= range[1] &&
        Array.isArray(q.orders) &&
        q.orders.length > 0 &&
        q.orders.every(order => permutation(order, tokens.length))
      );
    })
  );
}

// Include every content field, not only IDs: a same-date replacement must never inherit saved progress.
export function dailyQuestionIdentity(
  questions: DailySentenceQuestion[]
): string {
  return JSON.stringify(
    questions.map(q => [
      q.id,
      q.level,
      q.topic,
      q.tokens,
      q.orders,
      q.hint,
      q.explanation,
    ])
  );
}
export const dailyStorageKey = (date: string) =>
  `${DAILY_STORAGE_PREFIX}${date}`;

export function dailyTokenPool(q: DailySentenceQuestion): number[] {
  let pool = shuffledTokens(q);
  // Alternate accepted orders must not accidentally appear as the waiting-card order either.
  for (let i = 0; i < 20 && isCorrect(q, pool); i++) pool = shuffledTokens(q);
  if (isCorrect(q, pool)) {
    const candidate = [...pool];
    outer: for (let i = 0; i < candidate.length; i++) {
      for (let j = i + 1; j < candidate.length; j++) {
        [candidate[i], candidate[j]] = [candidate[j], candidate[i]];
        if (!isCorrect(q, candidate)) {
          pool = [...candidate];
          break outer;
        }
        [candidate[i], candidate[j]] = [candidate[j], candidate[i]];
      }
    }
  }
  return pool;
}

export function dailySession(
  questions: DailySentenceQuestion[],
  queue: string[],
  mode: Mode
): Session {
  const q = questions.find(item => item.id === queue[0]);
  return {
    queue,
    mode,
    index: 0,
    selected: [],
    pool: q ? dailyTokenPool(q) : [],
    feedback: "idle",
    checked: false,
    hinted: false,
    revealed: false,
    completed: !q,
    firstCorrect: 0,
  };
}
export function initialDailyState(
  questions: DailySentenceQuestion[]
): LearningState {
  return {
    version: 1,
    mistakes: [],
    mastered: [],
    attempts: [],
    session: dailySession(
      questions,
      questions.map(q => q.id),
      "mixed"
    ),
  };
}
export function currentDailyQuestion(
  state: LearningState,
  questions: DailySentenceQuestion[]
): DailySentenceQuestion | undefined {
  return questions.find(q => q.id === state.session.queue[state.session.index]);
}
export function startDailySession(
  state: LearningState,
  questions: DailySentenceQuestion[],
  mode: Mode,
  count = 7
): LearningState {
  const available = questions.filter(
    q =>
      mode === "mixed" ||
      (mode === "mistakes" ? state.mistakes.includes(q.id) : q.level === mode)
  );
  const limit = Number.isInteger(count) && count > 0 ? count : 7;
  return {
    ...state,
    session: dailySession(
      questions,
      available.slice(0, limit).map(q => q.id),
      mode
    ),
  };
}
const locked = (s: Session) =>
  s.completed || s.feedback === "correct" || s.feedback === "revealed";
export function editDailyTokens(
  state: LearningState,
  questions: DailySentenceQuestion[],
  edit: (selected: number[]) => number[]
): LearningState {
  const q = currentDailyQuestion(state, questions);
  if (!q || locked(state.session)) return state;
  const selected = edit([...state.session.selected]);
  if (
    new Set(selected).size !== selected.length ||
    selected.some(
      id => !Number.isInteger(id) || id < 0 || id >= q.tokens.length
    )
  )
    return state;
  if (
    selected.every((id, i) => id === state.session.selected[i]) &&
    selected.length === state.session.selected.length
  )
    return state;
  return {
    ...state,
    session: { ...state.session, selected, feedback: "idle" },
  };
}
function markLatestAssisted(
  state: LearningState,
  id: string
): LearningState["attempts"] {
  if (!state.session.checked) return state.attempts;
  const index = state.attempts.findLastIndex(a => a.id === id);
  return state.attempts.map((a, i) =>
    i === index ? { ...a, assisted: true } : a
  );
}
export function hintDailyQuestion(
  state: LearningState,
  questions: DailySentenceQuestion[]
): LearningState {
  const q = currentDailyQuestion(state, questions);
  if (!q || locked(state.session) || state.session.hinted) return state;
  return {
    ...state,
    attempts: markLatestAssisted(state, q.id),
    session: { ...state.session, hinted: true },
  };
}
export function checkDailyAnswer(
  state: LearningState,
  questions: DailySentenceQuestion[],
  reveal = false,
  now = new Date().toISOString()
): LearningState {
  const s = state.session,
    q = currentDailyQuestion(state, questions);
  if (!q || locked(s) || (!reveal && s.selected.length !== q.tokens.length))
    return state;
  const correct = !reveal && isCorrect(q, s.selected);
  const assisted = s.hinted || reveal;
  const independentlyCorrect = correct && !assisted;
  const attempts = s.checked
    ? assisted
      ? markLatestAssisted(state, q.id)
      : state.attempts
    : [
        ...state.attempts,
        {
          id: q.id,
          date: now,
          correct,
          assisted,
          answer: s.selected.map(i => q.tokens[i]).join(""),
          topic: q.topic,
        },
      ];
  return {
    ...state,
    attempts,
    mistakes: independentlyCorrect
      ? state.mistakes.filter(id => id !== q.id)
      : [...new Set([...state.mistakes, q.id])],
    mastered: independentlyCorrect
      ? [...new Set([...state.mastered, q.id])]
      : state.mastered.filter(id => id !== q.id),
    session: {
      ...s,
      selected: reveal ? [...q.orders[0]] : s.selected,
      checked: true,
      revealed: reveal,
      feedback: reveal ? "revealed" : correct ? "correct" : "wrong",
      firstCorrect:
        s.firstCorrect + (!s.checked && independentlyCorrect ? 1 : 0),
    },
  };
}
export function nextDailyQuestion(
  state: LearningState,
  questions: DailySentenceQuestion[]
): LearningState {
  const s = state.session;
  if (s.completed || !["correct", "revealed"].includes(s.feedback))
    return state;
  if (s.index + 1 >= s.queue.length)
    return { ...state, session: { ...s, completed: true } };
  const index = s.index + 1,
    q = questions.find(q => q.id === s.queue[index]);
  if (!q) return state;
  return {
    ...state,
    session: {
      ...s,
      index,
      selected: [],
      pool: dailyTokenPool(q),
      feedback: "idle",
      checked: false,
      hinted: false,
      revealed: false,
    },
  };
}

export interface DailyProgressPayload {
  version: 1;
  date: string;
  questionIdentity: string;
  revision: string;
  state: LearningState;
}
export function makeDailyProgress(
  date: string,
  questions: DailySentenceQuestion[],
  state: LearningState
): DailyProgressPayload {
  return {
    version: 1,
    date,
    questionIdentity: dailyQuestionIdentity(questions),
    revision: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    state,
  };
}
function validState(
  value: unknown,
  questions: DailySentenceQuestion[]
): value is LearningState {
  if (!record(value) || value.version !== 1) return false;
  const ids = new Set(questions.map(q => q.id));
  const idList = (v: unknown): v is string[] =>
    Array.isArray(v) &&
    new Set(v).size === v.length &&
    v.every(id => typeof id === "string" && ids.has(id));
  if (
    !idList(value.mistakes) ||
    !idList(value.mastered) ||
    value.mistakes.some(id => (value.mastered as string[]).includes(id)) ||
    !Array.isArray(value.attempts)
  )
    return false;
  if (
    !value.attempts.every(
      a =>
        record(a) &&
        typeof a.id === "string" &&
        ids.has(a.id) &&
        typeof a.date === "string" &&
        Number.isFinite(Date.parse(a.date)) &&
        typeof a.correct === "boolean" &&
        typeof a.assisted === "boolean" &&
        typeof a.answer === "string" &&
        (a.topic === undefined || typeof a.topic === "string")
    )
  )
    return false;
  const s = value.session;
  if (
    !record(s) ||
    !idList(s.queue) ||
    !Number.isInteger(s.index) ||
    !Number.isInteger(s.firstCorrect) ||
    (s.firstCorrect as number) < 0 ||
    (s.firstCorrect as number) > s.queue.length ||
    !["basic", "standard", "challenge", "mixed", "mistakes"].includes(
      String(s.mode)
    ) ||
    !["idle", "wrong", "correct", "revealed"].includes(String(s.feedback)) ||
    ["checked", "hinted", "revealed", "completed"].some(
      key => typeof s[key] !== "boolean"
    )
  )
    return false;
  if (
    s.queue.some(
      id =>
        !["mixed", "mistakes"].includes(String(s.mode)) &&
        questions.find(q => q.id === id)?.level !== s.mode
    )
  )
    return false;
  if (s.queue.length === 0)
    return (
      s.mode === "mistakes" &&
      s.completed === true &&
      s.index === 0 &&
      s.firstCorrect === 0 &&
      s.feedback === "idle" &&
      s.checked === false &&
      s.hinted === false &&
      s.revealed === false &&
      Array.isArray(s.pool) &&
      s.pool.length === 0 &&
      Array.isArray(s.selected) &&
      s.selected.length === 0
    );
  if ((s.index as number) < 0 || (s.index as number) >= s.queue.length)
    return false;
  const queue = s.queue;
  const q = questions.find(q => q.id === queue[s.index as number])!;
  if (
    !permutation(s.pool, q.tokens.length) ||
    isCorrect(q, s.pool) ||
    !Array.isArray(s.selected) ||
    new Set(s.selected).size !== s.selected.length ||
    s.selected.some(
      id => !Number.isInteger(id) || id < 0 || id >= q.tokens.length
    )
  )
    return false;
  if (s.feedback !== "idle" && s.checked !== true) return false;
  if (s.checked === true && !value.attempts.some(a => a.id === q.id))
    return false;
  if (s.feedback === "correct" && !isCorrect(q, s.selected)) return false;
  if (
    s.feedback === "wrong" &&
    (s.selected.length !== q.tokens.length || isCorrect(q, s.selected))
  )
    return false;
  if (s.revealed !== (s.feedback === "revealed")) return false;
  if (s.feedback === "revealed" && !isCorrect(q, s.selected)) return false;
  return (
    !s.completed ||
    ((s.index as number) === s.queue.length - 1 &&
      ["correct", "revealed"].includes(String(s.feedback)))
  );
}
export function parseDailyProgress(
  raw: string | null,
  date: string,
  questions: DailySentenceQuestion[]
): DailyProgressPayload | null {
  if (!raw || !isDailyQuestions(date, questions)) return null;
  try {
    const payload: unknown = JSON.parse(raw);
    return record(payload) &&
      payload.version === 1 &&
      payload.date === date &&
      payload.questionIdentity === dailyQuestionIdentity(questions) &&
      text(payload.revision) &&
      validState(payload.state, questions)
      ? (payload as unknown as DailyProgressPayload)
      : null;
  } catch {
    return null;
  }
}
export interface ProgressStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
export function readDailyProgress(
  storage: ProgressStorage | null,
  date: string,
  questions: DailySentenceQuestion[]
) {
  const fallback = initialDailyState(questions);
  try {
    if (!storage)
      return { state: fallback, raw: null, available: false, invalid: false };
    const raw = storage.getItem(dailyStorageKey(date));
    const payload = parseDailyProgress(raw, date, questions);
    return {
      state: payload?.state ?? fallback,
      raw,
      available: true,
      invalid: raw !== null && !payload,
    };
  } catch {
    return { state: fallback, raw: null, available: false, invalid: false };
  }
}
export type ProgressWriteResult =
  | { status: "saved"; raw: string }
  | { status: "unavailable" | "invalid" }
  | { status: "conflict"; raw: string | null; state: LearningState };
export function writeDailyProgress(
  storage: ProgressStorage | null,
  key: string,
  questions: DailySentenceQuestion[],
  payload: DailyProgressPayload,
  expectedRaw: string | null
): ProgressWriteResult {
  const raw = JSON.stringify(payload);
  if (
    key !== dailyStorageKey(payload.date) ||
    !parseDailyProgress(raw, payload.date, questions)
  )
    return { status: "invalid" };
  try {
    if (!storage) return { status: "unavailable" };
    const existing = storage.getItem(key);
    const saved = parseDailyProgress(existing, payload.date, questions);
    if (existing !== null && !saved) return { status: "invalid" };
    if (existing !== expectedRaw)
      return {
        status: "conflict",
        raw: existing,
        state: saved?.state ?? initialDailyState(questions),
      };
    storage.setItem(key, raw);
    return { status: "saved", raw };
  } catch {
    return { status: "unavailable" };
  }
}
