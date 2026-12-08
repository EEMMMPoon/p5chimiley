import { describe, expect, it, vi } from "vitest";
import { isCorrect } from "./learning";
import { mockDailyQuestions } from "./dailyPractice.mock";
import {
  checkDailyAnswer,
  currentDailyQuestion,
  dailyQuestionIdentity,
  dailyStorageKey,
  dailyTokenPool,
  editDailyTokens,
  hintDailyQuestion,
  initialDailyState,
  isDailyQuestions,
  makeDailyProgress,
  nextDailyQuestion,
  parseDailyProgress,
  readDailyProgress,
  startDailySession,
  writeDailyProgress,
  type ProgressStorage,
} from "./dailyPracticeProgress";

const date = "2026-12-07",
  questions = mockDailyQuestions(date);
function memoryStorage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: vi.fn((key: string) => data.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      data.set(key, value);
    }),
  };
}
const selectCorrect = (state: ReturnType<typeof initialDailyState>) =>
  editDailyTokens(state, questions, () => [
    ...currentDailyQuestion(state, questions)!.orders[0],
  ]);

describe("獨立每日七題學習", () => {
  it("起始七題按基本2、進階3、挑戰2排列且所有詞卡完整打亂", () => {
    const state = initialDailyState(questions);
    expect(state.session.queue).toEqual(questions.map(q => q.id));
    expect(state.session.mode).toBe("mixed");
    expect(state.session.pool).toHaveLength(questions[0].tokens.length);
    expect(new Set(state.session.pool).size).toBe(questions[0].tokens.length);
    expect(isCorrect(questions[0], state.session.pool)).toBe(false);
    const random = vi.spyOn(Math, "random").mockReturnValue(0.999);
    try {
      expect(isCorrect(questions[0], dailyTokenPool(questions[0]))).toBe(false);
    } finally {
      random.mockRestore();
    }
  });
  it("未選齊不能提交、重複或非法詞卡不能進入答案、未答對不能跳題", () => {
    const initial = initialDailyState(questions);
    expect(checkDailyAnswer(initial, questions)).toBe(initial);
    expect(nextDailyQuestion(initial, questions)).toBe(initial);
    for (const selected of [[0, 0], [-1], [99], [1.5]])
      expect(editDailyTokens(initial, questions, () => selected)).toBe(initial);
  });
  it("首次提交只記一次，答錯多次仍可重排再試及自行掌握", () => {
    let state = editDailyTokens(initialDailyState(questions), questions, () => [
      1, 0, 2, 3, 4, 5,
    ]);
    state = checkDailyAnswer(state, questions);
    expect(state.session.feedback).toBe("wrong");
    const first = state.attempts[0];
    state = checkDailyAnswer(state, questions);
    expect(state.attempts).toHaveLength(1);
    state = selectCorrect(state);
    expect(state.session.checked).toBe(true);
    state = checkDailyAnswer(state, questions);
    expect(state.session.feedback).toBe("correct");
    expect(state.attempts).toEqual([first]);
    expect(state.attempts[0].correct).toBe(false);
    expect(state.session.firstCorrect).toBe(0);
    expect(state.mistakes).toEqual([]);
    expect(state.mastered).toEqual([questions[0].id]);
    expect(checkDailyAnswer(state, questions)).toBe(state);
    expect(editDailyTokens(state, questions, () => [])).toBe(state);
  });
  it("提示標記黏着，提示答對不算自行掌握，查看答案鎖住且不重複首次紀錄", () => {
    let state = hintDailyQuestion(initialDailyState(questions), questions);
    state = checkDailyAnswer(selectCorrect(state), questions);
    expect(state.attempts[0]).toMatchObject({ correct: true, assisted: true });
    expect(state.session.firstCorrect).toBe(0);
    expect(state.mastered).toEqual([]);
    expect(state.mistakes).toEqual([questions[0].id]);
    state = startDailySession(state, questions, "mistakes");
    state = checkDailyAnswer(
      editDailyTokens(state, questions, () => [1, 0, 2, 3, 4, 5]),
      questions
    );
    state = hintDailyQuestion(state, questions);
    expect(state.attempts.at(-1)?.assisted).toBe(true);
    state = checkDailyAnswer(state, questions, true);
    expect(state.attempts).toHaveLength(2);
    expect(state.session.feedback).toBe("revealed");
    expect(state.session.selected).toEqual(questions[0].orders[0]);
    expect(editDailyTokens(state, questions, () => [])).toBe(state);
    expect(hintDailyQuestion(state, questions)).toBe(state);
  });
  it("完整完成七題，分組及錯題重練都只用這天題目", () => {
    let state = initialDailyState(questions);
    for (let i = 0; i < 7; i++) {
      expect(currentDailyQuestion(state, questions)?.id).toBe(questions[i].id);
      state = checkDailyAnswer(selectCorrect(state), questions);
      state = nextDailyQuestion(state, questions);
    }
    expect(state.session.completed).toBe(true);
    expect(state.session.firstCorrect).toBe(7);
    expect(state.attempts).toHaveLength(7);
    expect(state.mastered).toHaveLength(7);
    expect(
      startDailySession(state, questions, "standard").session.queue
    ).toEqual(questions.slice(2, 5).map(q => q.id));
    expect(
      startDailySession(state, questions, "basic").session.queue
    ).toHaveLength(2);
    expect(
      startDailySession(state, questions, "challenge").session.queue
    ).toHaveLength(2);
    const empty = startDailySession(state, questions, "mistakes");
    expect(empty.session.completed).toBe(true);
    expect(empty.session.queue).toEqual([]);
    expect(
      parseDailyProgress(
        JSON.stringify(makeDailyProgress(date, questions, empty)),
        date,
        questions
      )
    ).not.toBeNull();
    const redo = startDailySession(state, questions, "mixed");
    expect(redo.session.queue).toEqual(questions.map(q => q.id));
    expect(redo.attempts).toHaveLength(7);
  });
  it("每日格式及完整內容identity拒絕改題、少題、錯難度和錯卡數", () => {
    expect(isDailyQuestions(date, questions)).toBe(true);
    expect(isDailyQuestions("2026-02-30", questions)).toBe(false);
    expect(isDailyQuestions(date, questions.slice(0, 6))).toBe(false);
    for (const changed of [
      { id: "p5-01" },
      { level: "standard" },
      { tokens: ["我"] },
      { orders: [[0, 0, 1, 2, 3, 4]] },
      { hint: " " },
    ])
      expect(
        isDailyQuestions(
          date,
          questions.map((q, i) => (i ? q : { ...q, ...changed }))
        )
      ).toBe(false);
    expect(dailyQuestionIdentity(questions)).not.toBe(
      dailyQuestionIdentity(
        questions.map(q => ({ ...q, explanation: "更改內容" }))
      )
    );
  });
});

describe("每日期儲存隔離及樂觀版本檢查", () => {
  it("初始只讀當日saved不寫入，其他日期及原練習key完整保留", () => {
    const storage = memoryStorage();
    storage.data.set("juzip5-learning-v1", "original");
    storage.data.set(dailyStorageKey("2026-12-06"), "past");
    let state = editDailyTokens(initialDailyState(questions), questions, () => [
      2, 0,
    ]);
    const payload = makeDailyProgress(date, questions, state);
    storage.data.set(dailyStorageKey(date), JSON.stringify(payload));
    const loaded = readDailyProgress(storage, date, questions);
    expect(loaded.state.session.selected).toEqual([2, 0]);
    expect(storage.getItem.mock.calls).toEqual([[dailyStorageKey(date)]]);
    expect(storage.setItem).not.toHaveBeenCalled();
    state = editDailyTokens(loaded.state, questions, () => [2, 0, 1]);
    expect(
      writeDailyProgress(
        storage,
        dailyStorageKey(date),
        questions,
        makeDailyProgress(date, questions, state),
        loaded.raw
      ).status
    ).toBe("saved");
    expect(storage.data.get("juzip5-learning-v1")).toBe("original");
    expect(storage.data.get(dailyStorageKey("2026-12-06"))).toBe("past");
  });
  it("拒絕舊格式、非法狀態、不同日期或不同七題內容；不可覆寫不相符存檔", () => {
    const payload = makeDailyProgress(
      date,
      questions,
      initialDailyState(questions)
    );
    const raw = JSON.stringify(payload);
    expect(
      parseDailyProgress(raw, "2026-12-06", mockDailyQuestions("2026-12-06"))
    ).toBeNull();
    expect(
      parseDailyProgress(
        raw,
        date,
        questions.map(q => ({ ...q, hint: "不同提示" }))
      )
    ).toBeNull();
    for (const invalid of [
      "broken",
      JSON.stringify({ ...payload, version: 0 }),
      JSON.stringify({
        ...payload,
        state: { ...payload.state, mistakes: ["p5-01"] },
      }),
      JSON.stringify({
        ...payload,
        state: {
          ...payload.state,
          session: { ...payload.state.session, selected: [0, 0] },
        },
      }),
      JSON.stringify({
        ...payload,
        state: {
          ...payload.state,
          session: { ...payload.state.session, feedback: "correct" },
        },
      }),
    ]) {
      expect(parseDailyProgress(invalid, date, questions)).toBeNull();
      const storage = memoryStorage();
      storage.data.set(dailyStorageKey(date), invalid);
      expect(readDailyProgress(storage, date, questions).invalid).toBe(true);
      expect(
        writeDailyProgress(
          storage,
          dailyStorageKey(date),
          questions,
          payload,
          invalid
        ).status
      ).toBe("invalid");
      expect(storage.setItem).not.toHaveBeenCalled();
    }
    expect(
      writeDailyProgress(
        memoryStorage(),
        dailyStorageKey("2026-12-06"),
        questions,
        payload,
        null
      ).status
    ).toBe("invalid");
    expect(
      writeDailyProgress(
        memoryStorage(),
        dailyStorageKey(date),
        questions,
        { ...payload, date: "2026-12-06" },
        null
      ).status
    ).toBe("invalid");
  });
  it("新分頁讀到舊snapshot後不覆蓋其他分頁的最新進度", () => {
    const storage = memoryStorage();
    const oldState = initialDailyState(questions),
      oldPayload = makeDailyProgress(date, questions, oldState);
    const oldRaw = JSON.stringify(oldPayload);
    storage.data.set(dailyStorageKey(date), oldRaw);
    const latest = editDailyTokens(oldState, questions, () => [3, 2]);
    const latestRaw = JSON.stringify(
      makeDailyProgress(date, questions, latest)
    );
    storage.data.set(dailyStorageKey(date), latestRaw);
    const result = writeDailyProgress(
      storage,
      dailyStorageKey(date),
      questions,
      makeDailyProgress(
        date,
        questions,
        editDailyTokens(oldState, questions, () => [0])
      ),
      oldRaw
    );
    expect(result).toMatchObject({
      status: "conflict",
      raw: latestRaw,
      state: { session: { selected: [3, 2] } },
    });
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(storage.data.get(dailyStorageKey(date))).toBe(latestRaw);
  });
  it("localStorage不可用或寫入失敗安全回傳，不拋錯", () => {
    const broken: ProgressStorage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("quota");
      },
    };
    expect(readDailyProgress(broken, date, questions).available).toBe(false);
    expect(readDailyProgress(null, date, questions).available).toBe(false);
    const payload = makeDailyProgress(
      date,
      questions,
      initialDailyState(questions)
    );
    expect(
      writeDailyProgress(
        broken,
        dailyStorageKey(date),
        questions,
        payload,
        null
      ).status
    ).toBe("unavailable");
    expect(
      writeDailyProgress(
        { getItem: () => null, setItem: broken.setItem },
        dailyStorageKey(date),
        questions,
        payload,
        null
      ).status
    ).toBe("unavailable");
  });
});
