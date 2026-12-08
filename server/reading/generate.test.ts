import { describe, expect, it, vi } from "vitest";
import {
  generateReading,
  GenerationError,
  parseReading,
  dailyTheme,
} from "./generate";
import {
  articleCharacterCount,
  hongKongDate,
  isReadingDate,
  type ReadingContent,
} from "../../shared/dailyReading";
function fixtureContent(): ReadingContent {
  return {
    formatVersion: 2,
    title: "測試用原創文章",
    genre: "生活故事",
    paragraphs: [
      "甲".repeat(120),
      "乙".repeat(120),
      "丙".repeat(120),
      "丁".repeat(120),
    ],
    questions: [
      { id: "q1", prompt: "文章中的哪些線索讓你留意到人物的心情？" },
      { id: "q2", prompt: "如果你是另一個人物，你可能會有甚麼不同想法？" },
      { id: "q3", prompt: "如果可以選擇另一種做法，你會怎樣選，為甚麼？" },
      { id: "q4", prompt: "你的生活裏有沒有類似的經驗，當時你怎樣想？" },
    ],
  };
}
const date = "2026-12-07";
describe("original thinking article generation", () => {
  it("accepts only a validated original article with exactly four pure prompts", () => {
    const content = parseReading(
      "```json\n" + JSON.stringify(fixtureContent()) + "\n```"
    );
    expect(content.questions).toHaveLength(4);
    expect(Object.keys(content.questions[0])).toEqual(["id", "prompt"]);
  });
  it("counts article text excluding punctuation and whitespace", () => {
    expect(articleCharacterCount(["甲，乙。", " 丙！"])).toBe(3);
    expect(articleCharacterCount(fixtureContent().paragraphs)).toBe(480);
  });
  it("rejects wrong length or a fifth question", () => {
    const c = fixtureContent();
    c.paragraphs = ["短文"];
    expect(() => parseReading(JSON.stringify(c))).toThrow();
    const bad = fixtureContent();
    bad.questions.push({ id: "q5", prompt: "這是多出的一條思考問題。" });
    expect(() => parseReading(JSON.stringify(bad))).toThrow();
  });
  it("rejects answers, options and old five-question content instead of publishing it", () => {
    const c = fixtureContent() as any;
    c.questions[0].sampleAnswer = "不能提供答案";
    expect(() => parseReading(JSON.stringify(c))).toThrow();
    delete c.questions[0].sampleAnswer;
    c.questions[0].options = ["甲", "乙"];
    expect(() => parseReading(JSON.stringify(c))).toThrow();
    c.formatVersion = 1;
    expect(() => parseReading(JSON.stringify(c))).toThrow();
  });
  it("requires four different questions with ordered IDs", () => {
    const c = fixtureContent();
    c.questions[1].prompt = c.questions[0].prompt;
    expect(() => parseReading(JSON.stringify(c))).toThrow();
  });
  it("allows only one format recovery and counts both calls", async () => {
    const complete = vi
      .fn()
      .mockResolvedValueOnce("bad json")
      .mockResolvedValue(JSON.stringify(fixtureContent()));
    const claim = vi.fn().mockResolvedValue(true);
    expect(
      (await generateReading(date, claim, complete)).questions
    ).toHaveLength(4);
    expect(claim).toHaveBeenCalledTimes(2);
  });
  it("does not call AI if the daily budget is exhausted", async () => {
    const complete = vi.fn();
    await expect(
      generateReading(date, async () => false, complete)
    ).rejects.toThrow("上限");
    expect(complete).not.toHaveBeenCalled();
  });
  it("does not retry provider errors unchanged", async () => {
    const complete = vi
      .fn()
      .mockRejectedValue(new GenerationError("AI額度暫不足"));
    await expect(
      generateReading(date, async () => true, complete)
    ).rejects.toThrow("額度");
    expect(complete).toHaveBeenCalledTimes(1);
  });
  it("stops after two unusable completions", async () => {
    const complete = vi.fn().mockResolvedValue("bad");
    await expect(
      generateReading(date, async () => true, complete)
    ).rejects.toThrow();
    expect(complete).toHaveBeenCalledTimes(2);
  });
  it("selects a deterministic theme without needing a newspaper or network", () => {
    expect(dailyTheme(date)).toBe(dailyTheme(date));
    expect(() => dailyTheme("2026-02-30")).toThrow();
    expect(hongKongDate(new Date("2026-12-06T16:00:00Z"))).toBe(date);
    expect(isReadingDate("2026-02-30")).toBe(false);
  });
});
