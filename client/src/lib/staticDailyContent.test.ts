import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DailyReading, ReadingContent } from "@shared/dailyReading";
import { mockDailyResponse } from "./dailyPractice.mock";
import {
  loadStaticPractice,
  loadStaticReading,
  staticPreparationLabel,
} from "./staticDailyContent";

const today = "2026-12-07";
const generatedAt = "2026-12-07T01:35:00.000Z";
const content: ReadingContent = {
  formatVersion: 2,
  title: "雨後的小花園",
  genre: "生活故事",
  paragraphs: ["小晴在雨後走進花園，留意葉尖上的水珠。"],
  questions: [1, 2, 3, 4].map(id => ({ id: `q${id}`, prompt: `你想起甚麼？（${id}）` })),
};
const reading: DailyReading = {
  date: today, status: "ready", message: "", content, preparedAt: generatedAt,
};
const practice = mockDailyResponse(today).practice;
function day(date = today) {
  return { date, readingStatus: "ready", practiceStatus: "ready", title: `文章-${date}` };
}
function manifest(days: unknown = [day()]) {
  return { formatVersion: 1, generatedAt, days };
}
function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), {
    status, headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}
function mockFetch(...responses: Response[]) {
  const fetch = vi.fn();
  responses.forEach(response => fetch.mockResolvedValueOnce(response));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}
const loaders = [
  { label: "閱讀", kind: "reading", load: loadStaticReading, document: reading },
  { label: "七題", kind: "practice", load: loadStaticPractice, document: practice },
] as const;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-07T04:00:00Z"));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe.each(loaders)("$label靜態載入", ({ kind, load, document }) => {
  it("ready today：驗證文件並合成相容但不宣稱啟用的回應", async () => {
    mockFetch(json(manifest([day(), day("2026-12-06")])), json(document));
    const response = await load(today);
    const result = "reading" in response ? response.reading : response.practice;
    expect(result).toEqual(document);
    expect(response.schedule).toEqual({
      active: false, time: "10:00", preparationTime: "09:55", timezone: "Asia/Hong_Kong",
    });
    expect(response.staticInfo).toEqual({ latestContentDate: today, generatedAt });
    expect(response.archive.map(item => item.date)).toEqual(["2026-12-06"]);
  });
  it("只GET固定JSON路徑、Accept JSON、no-store，將同一AbortSignal傳給两次請求", async () => {
    const fetch = mockFetch(json(manifest()), json(document));
    const controller = new AbortController();
    await load(today, controller.signal);
    const options = {
      method: "GET", headers: { Accept: "application/json" },
      cache: "no-store", signal: controller.signal,
    };
    expect(fetch.mock.calls).toEqual([
      ["/data/manifest.json", options], [`/data/${kind}/${today}.json`, options],
    ]);
    expect(fetch.mock.calls.every(([url]) => !url.includes("/api/") && !url.includes("generate"))).toBe(true);
  });
  it("ready檔案404回pending，明示尚未準備並仍提供過往日期，不冒充今天", async () => {
    mockFetch(json(manifest([day(), day("2026-12-06")])), new Response("missing", { status: 404 }));
    const response = await load(today);
    const result = "reading" in response ? response.reading : response.practice;
    expect(result.date).toBe(today);
    expect(result.status).toBe("pending");
    expect(result.content).toBeNull();
    expect(result.preparedAt).toBeNull();
    expect(result.message).toContain("這天尚未有完整內容");
    expect(result.message).toContain("GitHub Actions");
    expect(result.message).toContain("過往已準備好的內容");
    expect(response.staticInfo.latestContentDate).toBe("2026-12-06");
    expect(response.archive[0].date).toBe("2026-12-06");
  });
  it("清單404回pending，沒有使用未經清單確認的內容", async () => {
    const fetch = mockFetch(new Response("missing", { status: 404 }));
    const response = await load(today);
    const result = "reading" in response ? response.reading : response.practice;
    expect(result.status).toBe("pending");
    expect(response.archive).toEqual([]);
    expect(response.staticInfo).toEqual({ latestContentDate: null, generatedAt: null });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("清單沒有當天時回pending，不把昨天內容放進今天", async () => {
    const fetch = mockFetch(json(manifest([day("2026-12-06")])));
    const response = await load(today);
    const result = "reading" in response ? response.reading : response.practice;
    expect(result.date).toBe(today);
    expect(result.status).toBe("pending");
    expect(result.content).toBeNull();
    expect(response.staticInfo.latestContentDate).toBe("2026-12-06");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it.each(["pending", "generation_failed"] as const)("清單%s不立即生成，也不載入未完整文件", async status => {
    const fetch = mockFetch(json(manifest([{ ...day(), readingStatus: status, practiceStatus: status }])));
    const response = await load(today);
    const result = "reading" in response ? response.reading : response.practice;
    expect(result.status).toBe(status);
    expect(result.content).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it.each(["2026-02-30", "2026-12-08", "../manifest", "2026-12-07?path=/api", "2026-1-01"])("拒絕非法或未來日期%s，沒有任何請求", async date => {
    const fetch = mockFetch();
    await expect(load(date)).rejects.toThrow(date === "2026-12-08" ? "未來日期" : "日期格式不合法");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("拒絕回傳日期不符，絕不回傳另一天內容", async () => {
    mockFetch(json(manifest()), json({ ...document, date: "2026-12-06" }));
    await expect(load(today)).rejects.toThrow("返回的日期與所選日期不同");
  });
  it("拒絕無效preparedAt ISO時間及清單/文件狀態不一致", async () => {
    mockFetch(json(manifest()), json({ ...document, preparedAt: "2026-02-30T01:00:00Z" }));
    await expect(load(today)).rejects.toThrow("未完整");
    mockFetch(json(manifest()), json({ ...document, status: "pending", content: null }));
    await expect(load(today)).rejects.toThrow("內容狀態與內容清單不一致");
  });
  it("非404 HTTP錯誤有中文說明，不被誤當pending", async () => {
    mockFetch(json(manifest()), new Response("server error", { status: 503 }));
    await expect(load(today)).rejects.toThrow("HTTP 503");
    mockFetch(new Response("forbidden", { status: 403 }));
    await expect(load(today)).rejects.toThrow("內容清單（HTTP 403）");
  });
  it("拒絕HTML回退頁與損壞JSON，不將HTML當內容", async () => {
    mockFetch(json(manifest()), new Response("<!doctype html><html>app</html>", {
      headers: { "Content-Type": "text/html" },
    }));
    await expect(load(today)).rejects.toThrow("不是JSON資料");
    mockFetch(json(manifest()), new Response("<!doctype html>", {
      headers: { "Content-Type": "application/json" },
    }));
    await expect(load(today)).rejects.toThrow("JSON格式損壞");
  });
  it("archive倒序最多30項，排除香港今天和未來，保留日期及對應status", async () => {
    const dates = Array.from({ length: 55 }, (_, index) =>
      new Date(Date.UTC(2026, 11, 7 - index)).toISOString().slice(0, 10)
    );
    const days = [...dates.map(day), day("2026-12-08")].reverse();
    mockFetch(json(manifest(days)), json(document));
    const response = await load(today);
    expect(response.archive).toHaveLength(30);
    expect(response.archive.map(item => item.date)).toEqual(dates.slice(1, 31));
    expect(response.archive.every(item => item.date < today && item.status === "ready")).toBe(true);
    if ("reading" in response)
      expect(response.archive[0].title).toBe("文章-2026-12-06");
  });
});

describe("清單與完整內容的格式驗證", () => {
  it.each([
    { ...manifest(), formatVersion: 2 },
    { ...manifest(), generatedAt: "yesterday" },
    { ...manifest(), generatedAt: "2026-02-30T01:00:00Z" },
    { ...manifest(), generatedAt: "2026-12-07T25:00:00Z" },
    { ...manifest(), days: {} },
    manifest([{ ...day(), date: "2026-02-30" }]),
    manifest([{ ...day(), readingStatus: "source_unavailable" }]),
    manifest([{ ...day(), practiceStatus: "active" }]),
    manifest([{ ...day(), title: null }]),
    manifest([day(), day()]),
    manifest([{ ...day(), path: "https://example.com/secret" }]),
  ])("拒絕不合法清單 %#", async invalid => {
    const fetch = mockFetch(json(invalid));
    await expect(loadStaticReading(today)).rejects.toThrow("內容清單格式不合法");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it.each([
    { ...content, formatVersion: 1 },
    { ...content, questions: content.questions.slice(0, 3) },
    { ...content, questions: [...content.questions, { id: "q5", prompt: "第五問" }] },
    { ...content, questions: content.questions.map(q => ({ ...q, sampleAnswer: "答案" })) },
    { ...content, questions: content.questions.map(q => ({ ...q, id: "same" })) },
  ])("閱讀必須v2恰好四問且不包含作答資料 %#", async invalid => {
    mockFetch(json(manifest()), json({ ...reading, content: invalid }));
    await expect(loadStaticReading(today)).rejects.toThrow("四個純思考問題");
  });
  it.each([
    { ...practice.content, formatVersion: 0 },
    { ...practice.content, questions: practice.content!.questions.slice(0, 6) },
    { ...practice.content, questions: practice.content!.questions.map(q => ({ ...q, hint: "" })) },
    { ...practice.content, questions: practice.content!.questions.map(q => ({ ...q, explanation: "" })) },
    { ...practice.content, questions: practice.content!.questions.map(q => ({ ...q, orders: [[0, 0]] })) },
    { ...practice.content, questions: practice.content!.questions.map(q => ({ ...q, level: "basic" })) },
  ])("七題必須v1、2/3/2及完整詞卡排列/提示/解說 %#", async invalid => {
    mockFetch(json(manifest()), json({ ...practice, content: invalid }));
    await expect(loadStaticPractice(today)).rejects.toThrow("完整詞卡參考");
  });
  it("網絡錯誤有中文說明，取消錯誤仍維持AbortError", async () => {
    const fetch = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    vi.stubGlobal("fetch", fetch);
    await expect(loadStaticReading(today)).rejects.toThrow("請確認網絡連線");
    const controller = new AbortController();
    controller.abort();
    const aborted = new DOMException("Aborted", "AbortError");
    fetch.mockRejectedValueOnce(aborted);
    await expect(loadStaticPractice(today, controller.signal)).rejects.toBe(aborted);
  });
  it("準備時間以香港時間呈現，缺資料不暗示已排程", () => {
    expect(staticPreparationLabel(generatedAt)).toContain("09:35");
    expect(staticPreparationLabel(generatedAt)).toContain("香港時間");
    expect(staticPreparationLabel(null)).toBe("尚未讀取到準備時間");
    expect(staticPreparationLabel("yesterday")).toBe("尚未讀取到準備時間");
  });
});
