import { afterEach, describe, expect, it, vi } from "vitest";

// A small deterministic hook host exercises event callbacks without a browser or DOM runner.
const host = vi.hoisted(() => ({ slots: [] as unknown[], cursor: 0 }));
vi.mock("react", async importOriginal => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useState: (initial: unknown) => {
      const slots = host.slots,
        index = host.cursor++;
      if (!(index in slots))
        slots[index] = typeof initial === "function" ? initial() : initial;
      return [
        slots[index],
        (value: unknown) => {
          slots[index] =
            typeof value === "function" ? value(slots[index]) : value;
        },
      ];
    },
    useRef: (initial: unknown) => {
      const index = host.cursor++;
      if (!(index in host.slots)) host.slots[index] = { current: initial };
      return host.slots[index];
    },
  };
});
import { useDailyWorkshop } from "./useDailyWorkshop";
import { mockDailyQuestions } from "../lib/dailyPractice.mock";
import {
  dailyStorageKey,
  editDailyTokens,
  initialDailyState,
  makeDailyProgress,
} from "../lib/dailyPracticeProgress";

const date = "2026-12-07",
  questions = mockDailyQuestions(date);
function memoryStorage() {
  const data = new Map<string, string>();
  const storage = {
    getItem: vi.fn((key: string) => data.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      data.set(key, value);
    }),
  };
  vi.stubGlobal("window", { localStorage: storage });
  return { ...storage, data };
}
function hook(day = date) {
  const slots: unknown[] = [];
  return () => {
    host.slots = slots;
    host.cursor = 0;
    return useDailyWorkshop(day, mockDailyQuestions(day));
  };
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("每日hook不寫入掛載預設狀態", () => {
  it("先讀saved，掛載及無操作重渲染不保存預設值", () => {
    const storage = memoryStorage();
    const state = editDailyTokens(
      initialDailyState(questions),
      questions,
      () => [2, 0]
    );
    const saved = JSON.stringify(makeDailyProgress(date, questions, state));
    storage.data.set(dailyStorageKey(date), saved);
    const render = hook();
    expect(render().state.session.selected).toEqual([2, 0]);
    expect(render().state.session.selected).toEqual([2, 0]);
    expect(storage.setItem).not.toHaveBeenCalled();
    render().add(1);
    expect(render().state.session.selected).toEqual([2, 0, 1]);
    expect(storage.setItem).toHaveBeenCalledTimes(1);
    expect(storage.data.get(dailyStorageKey(date))).not.toBe(saved);
  });
  it("所有操作使用每日題組；多次答錯可重排、提示後鎖住assisted紀錄", () => {
    memoryStorage();
    const render = hook();
    const addAll = (indices: number[]) => indices.forEach(i => render().add(i));
    addAll([1, 0, 2, 3, 4, 5]);
    render().check();
    render().check();
    expect(render().state.attempts).toHaveLength(1);
    render().next();
    expect(render().state.session.index).toBe(0);
    render().move(1, -1);
    render().hint();
    render().check();
    expect(render().state.session.feedback).toBe("correct");
    expect(render().state.attempts[0].assisted).toBe(true);
    expect(render().state.mastered).toEqual([]);
    const locked = render().state;
    render().clear();
    render().undo();
    render().remove(0);
    render().add(0);
    render().move(0, 1);
    render().check();
    render().reveal();
    expect(render().state).toBe(locked);
    render().next();
    expect(render().question?.id).toBe(`daily-${date}-2`);
    render().start("standard");
    expect(render().state.session.queue).toEqual(
      questions.slice(2, 5).map(q => q.id)
    );
    render().start("mistakes");
    expect(render().state.session.queue).toEqual([questions[0].id]);
    render().reveal();
    expect(render().state.session.feedback).toBe("revealed");
    expect(render().state.attempts.at(-1)?.assisted).toBe(true);
  });
  it("兩分頁同日以操作版本檢查拒絕舊狀態並同步一次，不pingpong", () => {
    const storage = memoryStorage();
    const a = hook(),
      b = hook();
    a();
    b();
    a().add(2);
    const latest = storage.data.get(dailyStorageKey(date));
    expect(storage.setItem).toHaveBeenCalledTimes(1);
    b();
    expect(storage.setItem).toHaveBeenCalledTimes(1);
    b().add(0);
    expect(b().state.session.selected).toEqual([2]);
    expect(b().storageMessage).toContain("另一分頁已更新");
    expect(storage.data.get(dailyStorageKey(date))).toBe(latest);
    expect(storage.setItem).toHaveBeenCalledTimes(1);
    b().add(0);
    expect(b().state.session.selected).toEqual([2, 0]);
    expect(storage.setItem).toHaveBeenCalledTimes(2);
  });
  it("日期keyed重掛載分別載入各日，從不讀寫原練習或其他日期", () => {
    const storage = memoryStorage();
    storage.data.set("juzip5-learning-v1", "untouched");
    const a = hook();
    a().add(2);
    const savedA = storage.data.get(dailyStorageKey(date));
    const b = hook("2026-12-06");
    expect(b().state.session.selected).toEqual([]);
    b().add(0);
    expect(storage.data.get(dailyStorageKey(date))).toBe(savedA);
    expect(hook()().state.session.selected).toEqual([2]);
    expect(storage.data.get("juzip5-learning-v1")).toBe("untouched");
    expect(
      storage.getItem.mock.calls.every(([key]) =>
        key.startsWith("juzip5-daily-practice-v1:")
      )
    ).toBe(true);
  });
  it("saved不合法拒絕覆寫；儲存blocked仍可練習並提示", () => {
    const storage = memoryStorage();
    storage.data.set(dailyStorageKey(date), "old-invalid-data");
    const render = hook();
    render().add(0);
    expect(render().storageMessage).toContain("拒絕覆寫");
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(render().state.session.selected).toEqual([0]);
    vi.stubGlobal("window", {
      get localStorage() {
        throw new Error("blocked");
      },
    });
    const blocked = hook();
    expect(blocked().storageAvailable).toBe(false);
    blocked().add(1);
    expect(blocked().state.session.selected).toEqual([1]);
    expect(blocked().storageMessage).toContain("無法保存");
  });
});
