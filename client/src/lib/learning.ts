import { questions, type Level, type Question } from "../data/questions";
import { legacyStandardTopics } from "../data/legacyTopics";

export type Mode = Level | "mixed" | "mistakes";
export type Feedback = "idle" | "wrong" | "correct" | "revealed";
export interface Attempt {
  id: string;
  date: string;
  correct: boolean;
  assisted: boolean;
  answer: string;
  topic?: string;
  contentVersion?: number;
}
export interface Session {
  queue: string[];
  index: number;
  selected: number[];
  pool: number[];
  mode: Mode;
  feedback: Feedback;
  checked: boolean;
  hinted: boolean;
  revealed: boolean;
  completed: boolean;
  firstCorrect: number;
}
export interface LearningState {
  version: 1;
  contentVersion?: number;
  mistakes: string[];
  mastered: string[];
  attempts: Attempt[];
  session: Session;
}
export const STORAGE_KEY = "juzip5-learning-v1";
export const CONTENT_VERSION = 2;
export const levelInfo: Record<
  Level,
  { label: string; subtitle: string; color: string }
> = {
  basic: {
    label: "基礎暖身",
    subtitle: "主語、動作與基本語序",
    color: "green",
  },
  standard: {
    label: "進階練習",
    subtitle: "多層修飾與複合語序",
    color: "orange",
  },
  challenge: {
    label: "句式挑戰",
    subtitle: "關聯詞與複句結構",
    color: "purple",
  },
};
export function shuffle<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
export function shuffledTokens(q: Question): number[] {
  const result = shuffle(q.tokens.map((_, i) => i));
  if (result.every((v, i) => v === i)) result.push(result.shift()!);
  return result;
}
export function reference(q: Question): string {
  return q.orders[0].map(i => q.tokens[i]).join("");
}
export function isCorrect(q: Question, selected: number[]): boolean {
  if (
    selected.length !== q.tokens.length ||
    new Set(selected).size !== selected.length ||
    selected.some(i => !Number.isInteger(i) || i < 0 || i >= q.tokens.length)
  )
    return false;
  const sentence = selected.map(i => q.tokens[i]).join("");
  return q.orders.some(
    order => order.map(i => q.tokens[i]).join("") === sentence
  );
}
export function createSession(queue: string[], mode: Mode): Session {
  const q = questions.find(q => q.id === queue[0]);
  return {
    queue,
    index: 0,
    selected: [],
    pool: q ? shuffledTokens(q) : [],
    mode,
    feedback: "idle",
    checked: false,
    hinted: false,
    revealed: false,
    completed: !q,
    firstCorrect: 0,
  };
}
export function initialState(): LearningState {
  return {
    version: 1,
    contentVersion: CONTENT_VERSION,
    mistakes: [],
    mastered: [],
    attempts: [],
    session: createSession(
      questions
        .filter(q => q.level === "basic")
        .slice(0, 10)
        .map(q => q.id),
      "basic"
    ),
  };
}
export function startSession(
  state: LearningState,
  mode: Mode,
  count = 10
): LearningState {
  const available = questions.filter(
    q =>
      mode === "mixed" ||
      (mode === "mistakes" ? state.mistakes.includes(q.id) : q.level === mode)
  );
  return {
    ...state,
    session: createSession(
      shuffle(available)
        .slice(0, count)
        .map(q => q.id),
      mode
    ),
  };
}
export function currentQuestion(state: LearningState): Question | undefined {
  return questions.find(q => q.id === state.session.queue[state.session.index]);
}
export function checkAnswer(
  state: LearningState,
  reveal = false,
  now = new Date().toISOString()
): LearningState {
  const s = state.session,
    q = currentQuestion(state);
  if (
    !q ||
    s.completed ||
    s.feedback === "correct" ||
    s.feedback === "revealed" ||
    (!reveal && s.selected.length !== q.tokens.length)
  )
    return state;
  const correct = !reveal && isCorrect(q, s.selected);
  const assisted = s.hinted || reveal;
  const record: Attempt = {
    id: q.id,
    date: now,
    correct,
    assisted,
    answer: s.selected.map(i => q.tokens[i]).join(""),
    topic: q.topic,
    contentVersion: CONTENT_VERSION,
  };
  let mistakes = state.mistakes;
  let mastered = state.mastered;
  if (!correct) {
    mistakes = [...new Set([...mistakes, q.id])];
    mastered = mastered.filter(id => id !== q.id);
  } else if (!s.revealed) {
    mistakes = mistakes.filter(id => id !== q.id);
    mastered = [...new Set([...mastered, q.id])];
  }
  return {
    ...state,
    mistakes,
    mastered,
    attempts: s.checked ? state.attempts : [...state.attempts, record],
    session: {
      ...s,
      selected: reveal ? [...q.orders[0]] : s.selected,
      checked: true,
      revealed: reveal,
      feedback: reveal ? "revealed" : correct ? "correct" : "wrong",
      firstCorrect: s.firstCorrect + (!s.checked && correct ? 1 : 0),
    },
  };
}
export function nextQuestion(state: LearningState): LearningState {
  const s = state.session;
  if (s.feedback !== "correct" && s.feedback !== "revealed") return state;
  if (s.index + 1 >= s.queue.length)
    return { ...state, session: { ...s, completed: true } };
  const index = s.index + 1;
  const q = questions.find(q => q.id === s.queue[index])!;
  return {
    ...state,
    session: {
      ...s,
      index,
      selected: [],
      pool: shuffledTokens(q),
      feedback: "idle",
      checked: false,
      hinted: false,
      revealed: false,
    },
  };
}
export function localDate(date: string): string {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function parseSaved(raw: string | null): LearningState {
  if (!raw) return initialState();
  try {
    const data = JSON.parse(raw) as LearningState;
    if (
      data.version !== 1 ||
      !Array.isArray(data.attempts) ||
      !Array.isArray(data.mistakes) ||
      !Array.isArray(data.mastered)
    )
      return initialState();
    const ids = new Set(questions.map(q => q.id));
    let s = data.session;
    if (
      !s ||
      !Array.isArray(s.queue) ||
      s.queue.length === 0 ||
      s.queue.some(id => !ids.has(id)) ||
      !Number.isInteger(s.index) ||
      s.index < 0 ||
      s.index >= s.queue.length ||
      !["basic", "standard", "challenge", "mixed", "mistakes"].includes(
        s.mode
      ) ||
      !["idle", "wrong", "correct", "revealed"].includes(s.feedback) ||
      !Number.isInteger(s.firstCorrect) ||
      s.firstCorrect < 0 ||
      ["checked", "hinted", "revealed", "completed"].some(
        key => typeof s[key as keyof Session] !== "boolean"
      )
    )
      return initialState();
    const upgrade = (data.contentVersion ?? 1) < CONTENT_VERSION;
    const changedIds = new Set(Object.keys(legacyStandardTopics));
    const keepProgress = (id: string) =>
      ids.has(id) && (!upgrade || !changedIds.has(id));
    const mistakes = [...new Set(data.mistakes.filter(keepProgress))];
    const mastered = [...new Set(data.mastered.filter(keepProgress))];
    if (upgrade && s.queue.some(id => changedIds.has(id))) {
      const queue =
        s.mode === "mistakes"
          ? s.queue.filter(id => mistakes.includes(id))
          : s.queue;
      s = queue.length ? createSession(queue, s.mode) : initialState().session;
    }
    const q = questions.find(q => q.id === s.queue[s.index])!;
    if (
      !Array.isArray(s.pool) ||
      s.pool.length !== q.tokens.length ||
      new Set(s.pool).size !== s.pool.length ||
      s.pool.some(i => !Number.isInteger(i) || i < 0 || i >= q.tokens.length) ||
      !Array.isArray(s.selected) ||
      new Set(s.selected).size !== s.selected.length ||
      s.selected.some(i => !s.pool.includes(i))
    )
      return initialState();
    return {
      ...data,
      contentVersion: CONTENT_VERSION,
      session: s,
      mistakes,
      mastered,
      attempts: data.attempts
        .filter(
          a =>
            ids.has(a.id) &&
            typeof a.date === "string" &&
            !Number.isNaN(new Date(a.date).getTime()) &&
            typeof a.correct === "boolean" &&
            typeof a.assisted === "boolean" &&
            typeof a.answer === "string"
        )
        .map(a => ({
          ...a,
          topic:
            typeof a.topic === "string"
              ? a.topic
              : upgrade
                ? (legacyStandardTopics[a.id] ??
                  questions.find(q => q.id === a.id)!.topic)
                : questions.find(q => q.id === a.id)!.topic,
          contentVersion:
            typeof a.contentVersion === "number"
              ? a.contentVersion
              : (data.contentVersion ?? 1),
        })),
    };
  } catch {
    return initialState();
  }
}
