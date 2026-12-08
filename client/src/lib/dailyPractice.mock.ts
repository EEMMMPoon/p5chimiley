import type {
  DailyPracticeResponse,
  DailySentenceQuestion,
} from "@shared/dailyPractice";

// Local test fixture only. Never used as a fallback question bank in the page.
export function mockDailyQuestions(
  date = "2026-12-07"
): DailySentenceQuestion[] {
  const levels = [
    "basic",
    "basic",
    "standard",
    "standard",
    "standard",
    "challenge",
    "challenge",
  ] as const;
  const tokens = {
    basic: ["早上", "我", "在公園", "慢慢", "散步", "。"],
    standard: [
      "放學後",
      "，",
      "我",
      "和同學",
      "一起",
      "到圖書館",
      "找資料",
      "，",
      "為了",
      "明天的",
      "科學報告",
      "做好準備",
      "。",
    ],
    challenge: [
      "雖然",
      "天色",
      "漸漸",
      "暗下來",
      "，",
      "但",
      "我們",
      "仍然",
      "一邊",
      "仔細",
      "觀察",
      "一邊",
      "記錄",
      "星星的位置",
      "。",
    ],
  };
  return levels.map((level, i) => ({
    id: `daily-${date}-${i + 1}`,
    level,
    topic: `每日主題${i + 1}`,
    tokens: [...tokens[level]],
    orders: [tokens[level].map((_, index) => index)],
    hint: "先找出人物及動作，再看看標點。",
    explanation: "先交代背景，再排列動作與修飾詞。",
  }));
}
export function mockDailyResponse(date = "2026-12-07"): DailyPracticeResponse {
  return {
    practice: {
      date,
      status: "ready",
      message: "",
      content: { formatVersion: 1, questions: mockDailyQuestions(date) },
      preparedAt: `${date}T01:55:00.000Z`,
    },
    archive: [{ date, status: "ready" }],
    schedule: {
      active: false,
      time: "10:00",
      preparationTime: "09:55",
      timezone: "Asia/Hong_Kong",
    },
  };
}
