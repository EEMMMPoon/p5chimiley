import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import DailyPractice, {
  DailyPracticeSet,
  DailySchedule,
  DailyUnavailable,
  fetchDailyPractice,
  isDailyPracticeResponse,
} from "../pages/DailyPractice";
import { mockDailyQuestions, mockDailyResponse } from "./dailyPractice.mock";
import {
  checkDailyAnswer,
  currentDailyQuestion,
  dailyStorageKey,
  editDailyTokens,
  initialDailyState,
  makeDailyProgress,
  nextDailyQuestion,
  startDailySession,
} from "./dailyPracticeProgress";
import { reference } from "./learning";

const date = "2026-12-07",
  questions = mockDailyQuestions(date),
  response = mockDailyResponse(date);
const staticManifest = {
  formatVersion: 1,
  generatedAt: "2026-12-07T01:35:00.000Z",
  days: [{ date, readingStatus: "ready", practiceStatus: "ready", title: "今天的文章" }],
};
const json = (value: unknown) => new Response(JSON.stringify(value), {
  headers: { "Content-Type": "application/json" },
});
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-07T04:00:00Z"));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("每日七題頁顯示", () => {
  it("SSR只顯示載入與固定七題配置，不預設排程已啟用", () => {
    const html = renderToString(<DailyPractice />);
    expect(html).toContain("每日7題");
    for (const text of [
      "基本 2題",
      "進階 3題",
      "挑戰 2題",
      "AI輔助原創",
      "09:35",
      "10:00",
      "內容更新由GitHub Actions處理",
      "目標（可能延遲）",
      "是否已啟用定時更新，請在GitHub Actions查看",
      "最新內容日期",
      "頁面準備時間",
      "正在讀取",
      "過往七題",
      "只讀取已保存",
    ])
      expect(html).toContain(text);
    expect(html).not.toContain("每日排程已啟用");
    expect(html).not.toContain("待選詞組");
    expect(html).not.toContain(questions[0].topic);
  });
  it("準備好後重用Exercise，清楚呈現日期、七個位置及獨立錯題說明", () => {
    const random = vi.spyOn(Math, "random").mockReturnValue(0.999);
    const html = renderToString(
      <DailyPracticeSet date={date} today={date} questions={questions} />
    );
    random.mockRestore();
    expect(html).toContain("2026年12月7日");
    expect(html).toContain("今天的七題");
    expect(html.match(/class="daily-position-number"/g)).toHaveLength(7);
    expect(html).toContain("待選詞組");
    expect(html).toContain("每日錯題紀錄獨立保存在這天，不會改動原有錯題本");
    expect(html).toContain("沒有上傳或合併原有學習紀錄");
    expect(html).not.toContain(reference(questions[0]));
    expect(html).not.toContain("p5-01");
  });
  it("過往日期不是今日新題；相容active真假均不會宣稱排程已啟用或未啟用", () => {
    const html = renderToString(
      <DailyPracticeSet date={date} today="2026-12-08" questions={questions} />
    );
    expect(html).toContain("過往日期七題");
    expect(html).toContain("並非今天的新題");
    expect(html).not.toContain("今天的七題");
    const cards = [false, true].map(active => renderToString(
      <DailySchedule {...{
        info: { latestContentDate: date, generatedAt: staticManifest.generatedAt },
        schedule: { ...response.schedule, active },
      }} />
    ));
    expect(cards[0]).toBe(cards[1]);
    expect(cards[0]).toContain("內容更新由GitHub Actions處理");
    expect(cards[0]).toContain("2026年12月7日");
    expect(cards[0]).toContain("09:35");
    expect(cards[0]).not.toMatch(/每日排程已啟用|每日排程未啟用|依伺服器狀態|09:55/);
    for (const status of ["pending", "generation_failed"] as const) {
      const unavailable = renderToString(
        <DailyUnavailable
          practice={{
            ...response.practice,
            status,
            content: null,
            message: "<script>unsafe</script>",
          }}
          today={date}
        />
      );
      expect(unavailable).toContain("不會即時呼叫AI或生成題目");
      expect(unavailable).toContain("這天尚未有完整內容。若已設定GitHub Actions，請查看當次執行是否成功。");
      expect(unavailable).not.toContain("待選詞組");
      expect(unavailable).toContain("&lt;script&gt;");
      expect(unavailable).not.toContain("<script>");
    }
  });
  it("完成七題與分組回合使用明確的同組重練文案", () => {
    let state = initialDailyState(questions);
    for (let i = 0; i < 7; i++) {
      state = checkDailyAnswer(
        editDailyTokens(state, questions, () => [
          ...currentDailyQuestion(state, questions)!.orders[0],
        ]),
        questions
      );
      state = nextDailyQuestion(state, questions);
    }
    const storage = {
      getItem: vi.fn(() =>
        JSON.stringify(makeDailyProgress(date, questions, state))
      ),
      setItem: vi.fn(),
    };
    vi.stubGlobal("window", { localStorage: storage });
    const html = renderToString(
      <DailyPracticeSet date={date} today={date} questions={questions} />
    );
    expect(html).toContain("這天的七題完成了");
    expect(html).toContain("重做這天同一組7題");
    expect(html).not.toContain("再練一回合");
    expect(storage.getItem).toHaveBeenCalledWith(dailyStorageKey(date));
    expect(storage.setItem).not.toHaveBeenCalled();
    state = startDailySession(state, questions, "standard");
    for (let i = 0; i < 3; i++) {
      state = checkDailyAnswer(
        editDailyTokens(state, questions, () => [
          ...currentDailyQuestion(state, questions)!.orders[0],
        ]),
        questions
      );
      state = nextDailyQuestion(state, questions);
    }
    const grouped = renderToString(
      <DailyPracticeSet date={date} today={date} questions={questions} />
    );
    expect(grouped).toContain("這個分組回合完成了");
    expect(grouped).toContain("每天的配置仍是基本2題、進階3題、挑戰2題");
    expect(grouped).not.toContain("這天的七題完成了");
  });
});

describe("每日靜態內容前端契約及唯讀讀取", () => {
  it("接受完整七題與pending，拒絕少題、舊格式及錯日期身份", () => {
    expect(isDailyPracticeResponse(response)).toBe(true);
    expect(
      isDailyPracticeResponse({
        ...response,
        practice: {
          ...response.practice,
          status: "pending",
          content: null,
          preparedAt: null,
        },
      })
    ).toBe(true);
    for (const content of [
      { formatVersion: 0, questions },
      { formatVersion: 1, questions: questions.slice(0, 6) },
      { formatVersion: 1, questions: mockDailyQuestions("2026-12-06") },
    ])
      expect(
        isDailyPracticeResponse({
          ...response,
          practice: { ...response.practice, content },
        })
      ).toBe(false);
    expect(
      isDailyPracticeResponse({
        ...response,
        schedule: { ...response.schedule, active: "false" },
      })
    ).toBe(false);
    expect(
      isDailyPracticeResponse({
        ...response,
        practice: { ...response.practice, status: "ready", content: null },
      })
    ).toBe(false);
    expect(
      isDailyPracticeResponse({
        ...response,
        archive: [{ date: "2026-02-30", status: "ready" }],
      })
    ).toBe(false);
  });
  it("GET指定日期且no-store，沒有generate或AI請求", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(json(staticManifest))
      .mockResolvedValueOnce(json(response.practice));
    vi.stubGlobal("fetch", fetch);
    const controller = new AbortController();
    const result = await fetchDailyPractice(date, controller.signal);
    expect(result.practice).toEqual(response.practice);
    expect(result.archive).toEqual([]);
    expect(result.staticInfo.latestContentDate).toBe(date);
    expect(fetch).toHaveBeenCalledTimes(2);
    const options = {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: controller.signal,
    };
    expect(fetch).toHaveBeenNthCalledWith(1, "/data/manifest.json", options);
    expect(fetch).toHaveBeenNthCalledWith(2, `/data/practice/${date}.json`, options);
  });
  it("拒絕回傳日期不符、HTTP失敗及格式不完整", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    fetch.mockResolvedValueOnce(json(staticManifest));
    fetch.mockResolvedValueOnce(json(mockDailyResponse("2026-12-06").practice));
    await expect(fetchDailyPractice(date)).rejects.toThrow("所選日期不同");
    fetch.mockResolvedValueOnce(new Response("server error", { status: 503 }));
    await expect(fetchDailyPractice(date)).rejects.toThrow("HTTP 503");
    fetch.mockResolvedValueOnce(json(staticManifest));
    fetch.mockResolvedValueOnce(json({}));
    await expect(fetchDailyPractice(date)).rejects.toThrow("資料未完整");
  });
});
