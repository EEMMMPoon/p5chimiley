import { useEffect, useState } from "react";
import {
  checkAnswer,
  currentQuestion,
  nextQuestion,
  parseSaved,
  startSession,
  STORAGE_KEY,
  type LearningState,
  type Mode,
} from "../lib/learning";

export function useWorkshop() {
  const [storageAvailable, setStorageAvailable] = useState(true);
  const [state, setState] = useState<LearningState>(() => {
    try {
      return parseSaved(localStorage.getItem(STORAGE_KEY));
    } catch {
      return parseSaved(null);
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      setStorageAvailable(true);
    } catch {
      setStorageAvailable(false);
    }
  }, [state]);
  const updateTokens = (fn: (selected: number[]) => number[]) =>
    setState(prev => {
      if (
        prev.session.completed ||
        ["correct", "revealed"].includes(prev.session.feedback)
      )
        return prev;
      return {
        ...prev,
        session: {
          ...prev.session,
          selected: fn(prev.session.selected),
          feedback: "idle",
        },
      };
    });
  return {
    state,
    storageAvailable,
    question: currentQuestion(state),
    add: (id: number) =>
      updateTokens(selected =>
        selected.includes(id) ? selected : [...selected, id]
      ),
    remove: (id: number) =>
      updateTokens(selected => selected.filter(i => i !== id)),
    move: (index: number, direction: number) =>
      updateTokens(selected => {
        const next = [...selected],
          target = index + direction;
        if (target < 0 || target >= next.length) return next;
        [next[index], next[target]] = [next[target], next[index]];
        return next;
      }),
    undo: () => updateTokens(selected => selected.slice(0, -1)),
    clear: () => updateTokens(() => []),
    hint: () =>
      setState(prev => ({
        ...prev,
        session: { ...prev.session, hinted: true },
      })),
    check: () => setState(prev => checkAnswer(prev)),
    reveal: () => setState(prev => checkAnswer(prev, true)),
    next: () => setState(prev => nextQuestion(prev)),
    start: (mode: Mode, count = 10) =>
      setState(prev => startSession(prev, mode, count)),
  };
}
export type Workshop = ReturnType<typeof useWorkshop>;
