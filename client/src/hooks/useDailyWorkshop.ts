import { useRef, useState } from "react";
import type { DailySentenceQuestion } from "@shared/dailyPractice";
import type { Workshop } from "./useWorkshop";
import type { LearningState, Mode } from "../lib/learning";
import {
  checkDailyAnswer,
  currentDailyQuestion,
  dailyStorageKey,
  editDailyTokens,
  hintDailyQuestion,
  makeDailyProgress,
  nextDailyQuestion,
  readDailyProgress,
  startDailySession,
  writeDailyProgress,
  type ProgressStorage,
} from "../lib/dailyPracticeProgress";

function browserStorage(): ProgressStorage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

// Mount this hook inside a component keyed by date + question identity.
// There is deliberately no persistence effect: viewing a page never overwrites another tab's work.
export function useDailyWorkshop(
  date: string,
  questions: DailySentenceQuestion[]
): Workshop & { storageMessage: string } {
  const [initial] = useState(() =>
    readDailyProgress(browserStorage(), date, questions)
  );
  const [state, setState] = useState(initial.state);
  const [storageAvailable, setStorageAvailable] = useState(initial.available);
  const [storageMessage, setStorageMessage] = useState(
    initial.invalid
      ? "這天的舊紀錄與目前七題不符，已拒絕載入及覆寫；你仍可練習，但本次紀錄暫不能保存。"
      : ""
  );
  const snapshot = useRef({ state: initial.state, raw: initial.raw });
  const commit = (update: (previous: LearningState) => LearningState) => {
    const previous = snapshot.current;
    const next = update(previous.state);
    if (next === previous.state) return;
    const result = writeDailyProgress(
      browserStorage(),
      dailyStorageKey(date),
      questions,
      makeDailyProgress(date, questions, next),
      previous.raw
    );
    if (result.status === "conflict") {
      snapshot.current = { state: result.state, raw: result.raw };
      setState(result.state);
      setStorageAvailable(true);
      setStorageMessage(
        "另一分頁已更新這天的進度，已載入最新紀錄。剛才的操作未寫入，請確認目前題目再試一次。"
      );
      return;
    }
    snapshot.current = {
      state: next,
      raw: result.status === "saved" ? result.raw : previous.raw,
    };
    setState(next);
    setStorageAvailable(result.status === "saved");
    setStorageMessage(
      result.status === "invalid"
        ? "儲存紀錄的日期或題組不符，已拒絕覆寫；你仍可練習，但本次紀錄暫不能保存。"
        : result.status === "unavailable"
          ? "這個瀏覽器目前無法保存每日紀錄。你仍可練習，但重新整理後進度可能遺失。"
          : ""
    );
  };
  const edit = (fn: (selected: number[]) => number[]) =>
    commit(previous => editDailyTokens(previous, questions, fn));
  return {
    state,
    storageAvailable,
    storageMessage,
    question: currentDailyQuestion(state, questions),
    add: id =>
      edit(selected => (selected.includes(id) ? selected : [...selected, id])),
    remove: id => edit(selected => selected.filter(i => i !== id)),
    move: (index, direction) =>
      edit(selected => {
        const target = index + direction;
        if (
          !Number.isInteger(index) ||
          !Number.isInteger(target) ||
          index < 0 ||
          index >= selected.length ||
          target < 0 ||
          target >= selected.length
        )
          return selected;
        [selected[index], selected[target]] = [
          selected[target],
          selected[index],
        ];
        return selected;
      }),
    undo: () => edit(selected => selected.slice(0, -1)),
    clear: () => edit(() => []),
    hint: () => commit(previous => hintDailyQuestion(previous, questions)),
    check: () => commit(previous => checkDailyAnswer(previous, questions)),
    reveal: () =>
      commit(previous => checkDailyAnswer(previous, questions, true)),
    next: () => commit(previous => nextDailyQuestion(previous, questions)),
    start: (mode: Mode, count = 7) =>
      commit(previous => startDailySession(previous, questions, mode, count)),
  };
}
