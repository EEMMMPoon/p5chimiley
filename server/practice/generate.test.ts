import { describe, it, expect, vi } from "vitest";
import {
  generatePractice,
  parseGeneratedPractice,
  validatePracticeContent,
  originalSentences,
} from "./generate";
import { normalizedSentence } from "../../shared/dailyPractice";
import { GenerationError } from "../reading/generate";
import { rawFixture } from "./testFixtures";
const date = "2026-12-07";
const parse = (data = rawFixture()) =>
  parseGeneratedPractice(
    JSON.stringify(data),
    date,
    new Set(originalSentences())
  );
describe("seven genuinely new sentence questions", () => {
  it("creates exactly basic2 standard3 challenge2 with stable date IDs", () => {
    const c = parse();
    expect(c.questions.map(q => q.level)).toEqual([
      "basic",
      "basic",
      "standard",
      "standard",
      "standard",
      "challenge",
      "challenge",
    ]);
    expect(c.questions[6].id).toBe("daily-2026-12-07-7");
    expect(c.questions.every(q => q.orders[0].length === q.tokens.length)).toBe(
      true
    );
  });
  it("rejects wrong counts, difficulty order and token ranges", () => {
    const a = rawFixture();
    a.questions.pop();
    expect(() => parse(a)).toThrow();
    const b = rawFixture();
    b.questions[2].level = "basic";
    expect(() => parse(b)).toThrow();
    const c = rawFixture();
    c.questions[3].tokens = ["太短", "的", "句子", "。"];
    expect(() => parse(c)).toThrow();
  });
  it("rejects incomplete or repeated alternative token indices", () => {
    const a = rawFixture();
    a.questions[0].alternativeOrders = [[0, 0, 1]] as never[];
    expect(() => parse(a)).toThrow();
  });
  it("rejects duplicate daily sentences, even if punctuation differs", () => {
    const a = rawFixture();
    a.questions[1].tokens = [...a.questions[0].tokens];
    a.questions[1].tokens[a.questions[1].tokens.length - 1] = "！";
    expect(() => parse(a)).toThrow();
  });
  it("rejects another question matching an alternative reference order", () => {
    const a = rawFixture();
    a.questions[0].alternativeOrders = [[1, 0, 2, 3, 4, 5, 6]] as never[];
    const tokens = a.questions[0].tokens;
    a.questions[1].tokens = [tokens[1], tokens[0], ...tokens.slice(2)];
    expect(() => parse(a)).toThrow("當日句子不可重複");
  });
  it("rejects any previous canonical sentence rather than shuffling old content", () => {
    const a = rawFixture();
    const used = new Set([normalizedSentence(a.questions[0].tokens.join(""))]);
    expect(() => parseGeneratedPractice(JSON.stringify(a), date, used)).toThrow(
      "重複"
    );
  });
  it("rejects dates or IDs that would overwrite another day", () => {
    const c = parse();
    expect(() => validatePracticeContent(c, "2026-12-06")).toThrow("身份");
  });
  it("uses only one repair and claims each paid call", async () => {
    const claim = vi.fn().mockResolvedValue(true),
      complete = vi
        .fn()
        .mockResolvedValueOnce("bad")
        .mockResolvedValue(JSON.stringify(rawFixture()));
    expect(
      (
        await generatePractice(
          date,
          { usedSentences: [], recentSentences: [] },
          claim,
          complete
        )
      ).questions
    ).toHaveLength(7);
    expect(claim).toHaveBeenCalledTimes(2);
    expect(complete).toHaveBeenCalledTimes(2);
  });
  it("stops before calling AI when its own daily budget is exhausted", async () => {
    const complete = vi.fn();
    await expect(
      generatePractice(
        date,
        { usedSentences: [], recentSentences: [] },
        async () => false,
        complete
      )
    ).rejects.toThrow("上限");
    expect(complete).not.toHaveBeenCalled();
  });
  it("does not retry provider errors without a changed format", async () => {
    const complete = vi
      .fn()
      .mockRejectedValue(new GenerationError("AI額度暫不足"));
    await expect(
      generatePractice(
        date,
        { usedSentences: [], recentSentences: [] },
        async () => true,
        complete
      )
    ).rejects.toThrow("額度");
    expect(complete).toHaveBeenCalledTimes(1);
  });
  it("normalizes spacing and punctuation for long-term duplicate detection", () => {
    expect(normalizedSentence(" 我，在家。")).toBe(
      normalizedSentence("我在家！")
    );
  });
});
