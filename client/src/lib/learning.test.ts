import { describe, expect, it } from "vitest";
import { questions } from "../data/questions";
import {
  checkAnswer,
  createSession,
  currentQuestion,
  initialState,
  isCorrect,
  nextQuestion,
  parseSaved,
  reference,
  shuffledTokens,
  startSession,
} from "./learning";

function completeAnswer() {
  const state = initialState();
  state.session.selected = [...currentQuestion(state)!.orders[0]];
  return state;
}
describe("原創題庫", () => {
  it("包含48題，每級16題，題目識別碼唯一", () => {
    expect(questions).toHaveLength(48);
    expect(new Set(questions.map(q => q.id)).size).toBe(48);
    for (const level of ["basic", "standard", "challenge"])
      expect(questions.filter(q => q.level === level)).toHaveLength(16);
  });
  it("每個答案使用全部詞組一次，並有提示及解說", () => {
    for (const q of questions) {
      expect(q.tokens.length).toBeGreaterThanOrEqual(6);
      expect(q.orders.length).toBeGreaterThan(0);
      expect(q.hint.length).toBeGreaterThan(5);
      expect(q.explanation.length).toBeGreaterThan(5);
      for (const order of q.orders) {
        expect([...order].sort((a, b) => a - b)).toEqual(
          q.tokens.map((_, i) => i)
        );
        expect(isCorrect(q, order)).toBe(true);
      }
      expect(reference(q)).toMatch(/[。？！]$/);
    }
  });
  it("進階加強版有較細詞組及具體詳細解說", () => {
    for (const q of questions.filter(q => q.level === "standard")) {
      expect(q.tokens.length).toBeGreaterThanOrEqual(12);
      expect(q.tokens.length).toBeLessThanOrEqual(18);
      expect(
        reference(q).replace(/[，。？！、；：]/g, "").length
      ).toBeGreaterThanOrEqual(30);
      expect(q.explanation.length).toBeGreaterThanOrEqual(70);
    }
  });
  it("打亂詞卡仍保留每個詞組，且不直接顯示標準答案", () => {
    for (const q of questions) {
      const pool = shuffledTokens(q);
      expect([...pool].sort((a, b) => a - b)).toEqual(
        q.tokens.map((_, i) => i)
      );
      expect(pool).not.toEqual(q.orders[0]);
    }
  });
});
describe("學習流程", () => {
  it("不完整、重複及越界詞組不獲接受", () => {
    const q = questions[0];
    expect(isCorrect(q, [0])).toBe(false);
    expect(
      isCorrect(
        q,
        q.tokens.map(() => 0)
      )
    ).toBe(false);
    expect(
      isCorrect(
        q,
        q.tokens.map((_, i) => i + 1)
      )
    ).toBe(false);
  });
  it("答對後記錄一次，並可進入下一題", () => {
    const checked = checkAnswer(completeAnswer());
    expect(checked.attempts).toHaveLength(1);
    expect(checked.session.feedback).toBe("correct");
    expect(checked.mastered).toContain(questions[0].id);
    expect(checkAnswer(checked)).toBe(checked);
    expect(nextQuestion(checked).session.index).toBe(1);
    expect(nextQuestion(checked).session.selected).toEqual([]);
  });
  it("未完成作答及未檢查不可跳題", () => {
    const state = initialState();
    expect(checkAnswer(state)).toBe(state);
    expect(nextQuestion(state)).toBe(state);
  });
  it("答錯加入錯題，再次答對移除，但不重複增加首次答題紀錄", () => {
    const state = completeAnswer();
    state.session.selected.reverse();
    const wrong = checkAnswer(state);
    expect(wrong.mistakes).toContain(questions[0].id);
    wrong.session.selected = [...questions[0].orders[0]];
    wrong.session.feedback = "idle";
    const correct = checkAnswer(wrong);
    expect(correct.mistakes).not.toContain(questions[0].id);
    expect(correct.mastered).toContain(questions[0].id);
    expect(correct.attempts).toHaveLength(1);
    expect(correct.session.firstCorrect).toBe(0);
  });
  it("查看答案會保留錯題，不虛增掌握或答對數", () => {
    const state = checkAnswer(initialState(), true);
    expect(state.mistakes).toContain(questions[0].id);
    expect(state.mastered).toEqual([]);
    expect(state.session.feedback).toBe("revealed");
    expect(state.session.firstCorrect).toBe(0);
    expect(state.attempts[0].assisted).toBe(true);
  });
  it("提示後首次答對會保留協助標記", () => {
    const state = completeAnswer();
    state.session.hinted = true;
    expect(checkAnswer(state).attempts[0].assisted).toBe(true);
  });
  it("錯題重練只選取錯題，切換難度保留舊紀錄", () => {
    const state = checkAnswer(initialState(), true);
    const retry = startSession(state, "mistakes");
    expect(retry.session.queue).toEqual([questions[0].id]);
    const advanced = startSession(state, "challenge", 5);
    expect(advanced.session.queue).toHaveLength(5);
    expect(
      advanced.session.queue.every(
        id => questions.find(q => q.id === id)!.level === "challenge"
      )
    ).toBe(true);
    expect(advanced.attempts).toEqual(state.attempts);
  });
  it("完成最後一題顯示回合成果", () => {
    const state = initialState();
    state.session = createSession([questions[0].id], "basic");
    state.session.selected = [...questions[0].orders[0]];
    expect(nextQuestion(checkAnswer(state)).session.completed).toBe(true);
  });
  it("保存再載入可恢復未完成詞組、提示與錯題", () => {
    const state = initialState();
    state.session.selected = [2, 3];
    state.session.hinted = true;
    state.mistakes = [questions[2].id];
    expect(parseSaved(JSON.stringify(state))).toEqual(state);
  });
  it("損壞或不合法的本機資料安全恢復", () => {
    expect(parseSaved("broken").version).toBe(1);
    expect(parseSaved('{"version":8}').attempts).toEqual([]);
    const bad = initialState();
    bad.session.pool = [0, 0];
    expect(parseSaved(JSON.stringify(bad)).session.pool).toHaveLength(
      questions[0].tokens.length
    );
  });
  it("舊進階回合重開，但舊紀錄及其他級別掌握不會遺失", () => {
    const state = initialState();
    delete state.contentVersion;
    state.session = createSession(["p5-17"], "standard");
    state.session.pool = [0, 1, 2, 3, 4, 5, 6, 7];
    state.session.selected = [3, 2];
    state.mastered = ["p5-01", "p5-17", "p5-33"];
    state.mistakes = ["p5-18", "p5-34"];
    state.attempts = [
      {
        id: "p5-17",
        date: "2026-12-07T05:40:00.000Z",
        correct: true,
        assisted: false,
        answer: "舊版答案",
      },
    ];
    const upgraded = parseSaved(JSON.stringify(state));
    expect(upgraded.contentVersion).toBe(2);
    expect(upgraded.attempts).toHaveLength(1);
    expect(upgraded.attempts[0].topic).toBe("把字句：整理借來的書");
    expect(upgraded.attempts[0].contentVersion).toBe(1);
    expect(upgraded.mastered).toEqual(["p5-01", "p5-33"]);
    expect(upgraded.mistakes).toEqual(["p5-34"]);
    expect(upgraded.session.selected).toEqual([]);
    expect(upgraded.session.pool).toHaveLength(
      questions.find(q => q.id === "p5-17")!.tokens.length
    );
  });
  it("升級保留不涉及進階的未完成回合", () => {
    const state = initialState();
    delete state.contentVersion;
    state.session.selected = [2, 3];
    const upgraded = parseSaved(JSON.stringify(state));
    expect(upgraded.session).toEqual(state.session);
  });
  it("升級後的進階紀錄不再被重置，並保存新題目名稱", () => {
    let state = initialState();
    state.session = createSession(["p5-17"], "standard");
    state.session.selected = [
      ...questions.find(q => q.id === "p5-17")!.orders[0],
    ];
    state = checkAnswer(state);
    expect(state.attempts[0].contentVersion).toBe(2);
    expect(state.attempts[0].topic).toBe(
      questions.find(q => q.id === "p5-17")!.topic
    );
    expect(parseSaved(JSON.stringify(state))).toEqual(state);
  });
  it("舊錯題回合全屬進階時仍保留答題歷史", () => {
    const state = initialState();
    delete state.contentVersion;
    state.mistakes = ["p5-17"];
    state.session = createSession(["p5-17"], "mistakes");
    state.attempts = [
      {
        id: "p5-17",
        date: "2026-12-07T05:40:00.000Z",
        correct: false,
        assisted: false,
        answer: "舊版錯答",
      },
    ];
    const upgraded = parseSaved(JSON.stringify(state));
    expect(upgraded.attempts).toHaveLength(1);
    expect(upgraded.session.queue.length).toBeGreaterThan(0);
    expect(upgraded.mistakes).toEqual([]);
  });
});
