import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {
  runDaily, loadPracticeHistory, saveManifest, validBranch, writeWorkflowOutputs,
  type DailyDoc, type DailyOptions,
} from "./generate-daily";
import { GenerationError, type CompletionMessages } from "../server/reading/generate";
import { parseGeneratedPractice, originalSentences } from "../server/practice/generate";
import { rawFixture } from "../server/practice/testFixtures";
import { normalizedSentence } from "../shared/dailyPractice";

const today = "2026-12-08";
const roots: string[] = [];
const now = () => new Date("2026-12-08T01:35:00Z");
const article = () => ({
  formatVersion: 2, title: "測試用原創文章", genre: "生活故事",
  paragraphs: ["甲".repeat(120), "乙".repeat(120), "丙".repeat(120), "丁".repeat(120)],
  questions: [
    { id: "q1", prompt: "文章中的哪些線索讓你留意到人物的心情？" },
    { id: "q2", prompt: "如果你是另一個人物，你可能會有甚麼不同想法？" },
    { id: "q3", prompt: "如果可以選擇另一種做法，你會怎樣選，為甚麼？" },
    { id: "q4", prompt: "你的生活裏有沒有類似的經驗，當時你怎樣想？" },
  ],
});
async function temp() {
  const root = await mkdtemp(path.join(os.tmpdir(), "daily-mock-"));
  roots.push(root);
  return root;
}
async function json(root: string, relative: string, value: unknown) {
  const file = path.join(root, relative);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(value, null, 2) + "\n");
}
async function readJson(root: string, relative: string) {
  return JSON.parse(await readFile(path.join(root, relative), "utf8"));
}
async function seed(root: string, date: string, kind: "reading" | "practice", status = "ready") {
  const content = kind === "reading" ? article() : parseGeneratedPractice(JSON.stringify(rawFixture()), date, new Set());
  const doc = { date, status, message: "測試資料", content: status === "ready" ? content : null, preparedAt: now().toISOString() };
  await json(root, `client/public/data/${kind}/${date}.json`, doc);
  return doc;
}
function options(root: string): DailyOptions {
  return { root, now, env: {}, push: false, modelCheck: vi.fn().mockResolvedValue(undefined) };
}
function completion(messages: CompletionMessages, budget = 1800) {
  return Promise.resolve(JSON.stringify(budget === 3200 ? rawFixture() : article()));
}
afterEach(async () => { await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))); });

describe("durable daily pipeline: mocked network and git only", () => {
  it("preserves today's ready seed byte-for-byte and makes no model/API/push calls", async () => {
    const root = await temp();
    await seed(root, today, "reading");
    await seed(root, today, "practice");
    await saveManifest(root, now());
    const before = await readFile(path.join(root, `client/public/data/reading/${today}.json`), "utf8");
    const manifest = await readFile(path.join(root, "client/public/data/manifest.json"), "utf8");
    const complete = vi.fn(completion), modelCheck = vi.fn(), persist = vi.fn();
    const result = await runDaily({ ...options(root), complete, modelCheck, persist });
    expect(result).toMatchObject({ failed: false, changed: false, expired: false });
    expect(complete).not.toHaveBeenCalled();
    expect(modelCheck).not.toHaveBeenCalled();
    expect(persist).not.toHaveBeenCalled();
    expect(await readFile(path.join(root, `client/public/data/reading/${today}.json`), "utf8")).toBe(before);
    expect(await readFile(path.join(root, "client/public/data/manifest.json"), "utf8")).toBe(manifest);
  });
  it("consumes two format-repair calls across runs and never resets the persistent cap", async () => {
    const root = await temp();
    await seed(root, today, "practice");
    const complete = vi.fn().mockResolvedValue("bad json");
    await runDaily({ ...options(root), complete });
    expect(complete).toHaveBeenCalledTimes(2);
    expect((await readJson(root, `.daily-state/${today}.json`)).reading.calls).toBe(2);
    await runDaily({ ...options(root), complete });
    expect(complete).toHaveBeenCalledTimes(2);
    expect((await readJson(root, `.daily-state/${today}.json`)).reading.calls).toBe(2);
  });
  it("does not blind-retry provider errors; a rerun can use only the one remaining paid call", async () => {
    const root = await temp();
    await seed(root, today, "practice");
    const complete = vi.fn().mockRejectedValue(new GenerationError("provider unavailable"));
    await runDaily({ ...options(root), complete });
    expect(complete).toHaveBeenCalledTimes(1);
    await runDaily({ ...options(root), complete });
    expect(complete).toHaveBeenCalledTimes(2);
    await runDaily({ ...options(root), complete });
    expect(complete).toHaveBeenCalledTimes(2);
  });
  it("persists a reserve before each call and prevents ANY paid call if ledger push fails", async () => {
    const root = await temp();
    const complete = vi.fn(completion);
    const persist = vi.fn(async (reason: string) => {
      expect((await readJson(root, `.daily-state/${today}.json`)).reading.calls).toBe(1);
      if (reason.startsWith("reserve-")) throw new Error("mock git push denied");
    });
    const result = await runDaily({ ...options(root), persist, complete });
    expect(result.failed).toBe(true);
    expect(complete).not.toHaveBeenCalled();
    expect((await readJson(root, `.daily-state/${today}.json`)).reading.calls).toBe(1);
    expect((await readJson(root, `client/public/data/reading/${today}.json`)).status).toBe("generation_failed");
  });
  it("saves and publishes real partial outcomes and manifest even when another kind fails", async () => {
    const root = await temp();
    await seed(root, "2026-12-07", "reading");
    const events: string[] = [];
    const complete = vi.fn(async (messages: CompletionMessages, budget = 1800) => {
      const ledger = await readJson(root, `.daily-state/${today}.json`);
      events.push(`call:${budget}`);
      expect(ledger[budget === 3200 ? "practice" : "reading"].calls).toBe(1);
      if (budget === 3200) throw new Error("mock-secret-response-must-not-leak");
      return JSON.stringify(article());
    });
    const persist = vi.fn(async (reason: string) => { events.push(reason); });
    const result = await runDaily({ ...options(root), complete, persist });
    expect(result).toMatchObject({ changed: true, failed: true, expired: false });
    expect(events).toEqual(["reserve-reading", "call:1800", "outcome-reading", "reserve-practice", "call:3200", "outcome-practice"]);
    const reading = await readJson(root, `client/public/data/reading/${today}.json`);
    const practice = await readJson(root, `client/public/data/practice/${today}.json`);
    expect(reading).toMatchObject({ date: today, status: "ready" });
    expect(practice).toMatchObject({ date: today, status: "generation_failed", content: null });
    expect(JSON.stringify(practice)).not.toContain("mock-secret");
    const manifest = await readJson(root, "client/public/data/manifest.json");
    expect(manifest.days).toHaveLength(2);
    expect(manifest.days[0]).toMatchObject({ date: today, readingStatus: "ready", practiceStatus: "generation_failed", title: article().title });
    expect(manifest.days[1].date).toBe("2026-12-07");
    const before = JSON.stringify(reading);
    const fill = vi.fn(completion);
    const second = await runDaily({ ...options(root), complete: fill });
    expect(second.failed).toBe(false);
    expect(fill).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(await readJson(root, `client/public/data/reading/${today}.json`))).toBe(before);
    expect((await readJson(root, `.daily-state/${today}.json`)).practice.calls).toBe(2);
  });
  it("stops AI, persistence and deploy outputs after the inclusive cutoff", async () => {
    const root = await temp();
    const complete = vi.fn(), modelCheck = vi.fn(), persist = vi.fn();
    const result = await runDaily({ ...options(root), now: () => new Date("2028-12-08T01:35:00Z"), complete, modelCheck, persist });
    expect(result).toMatchObject({ expired: true, changed: false, failed: false });
    expect(complete).not.toHaveBeenCalled();
    expect(modelCheck).not.toHaveBeenCalled();
    expect(persist).not.toHaveBeenCalled();
    const output = path.join(root, "output");
    await writeWorkflowOutputs(result, output);
    expect(await readFile(output, "utf8")).toBe("changed=false\nexpired=true\n");
  });
  it("allows the cutoff day and derives its date from HK time rather than external date input", async () => {
    const root = await temp();
    const complete = vi.fn(completion);
    const result = await runDaily({ ...options(root), now: () => new Date("2028-12-06T16:00:00Z"), env: { DAILY_DATE: "1999-01-01" }, complete });
    expect(result).toMatchObject({ date: "2028-12-07", expired: false, failed: false });
    expect(complete).toHaveBeenCalledTimes(2);
  });
  it("fails closed on corrupted ledger without overwriting or paying", async () => {
    const root = await temp();
    await json(root, `.daily-state/${today}.json`, { date: today, formatVersion: 1, reading: { calls: -1 }, practice: { calls: 0 } });
    const complete = vi.fn(), modelCheck = vi.fn();
    expect((await runDaily({ ...options(root), complete, modelCheck })).failed).toBe(true);
    expect(complete).not.toHaveBeenCalled();
    expect(modelCheck).not.toHaveBeenCalled();
    expect((await readJson(root, `.daily-state/${today}.json`)).reading.calls).toBe(-1);
  });
  it("does not perform model or paid requests on pull_request/ref mismatch", async () => {
    const root = await temp();
    const complete = vi.fn(), modelCheck = vi.fn(), persist = vi.fn();
    const result = await runDaily({ ...options(root), env: { GITHUB_ACTIONS: "true", DAILY_BRANCH: "main", GITHUB_REF: "refs/pull/1/merge", GITHUB_EVENT_NAME: "pull_request" }, complete, modelCheck, persist });
    expect(result.failed).toBe(true);
    expect(complete).not.toHaveBeenCalled();
    expect(modelCheck).not.toHaveBeenCalled();
    expect(persist).not.toHaveBeenCalled();
  });
});

describe("all-history normalized reference-order deduplication", () => {
  it("includes the original 48-question bank and all historical alternative orders beyond UI archive", async () => {
    const root = await temp();
    const raw = rawFixture();
    raw.questions[0].alternativeOrders = [[1, 0, 2, 3, 4, 5, 6]] as never[];
    const content = parseGeneratedPractice(JSON.stringify(raw), "2020-01-01", new Set());
    const doc: DailyDoc = { date: "2020-01-01", status: "ready", message: "歷日測試", content, preparedAt: now().toISOString() };
    await json(root, "client/public/data/practice/2020-01-01.json", doc);
    // More than thirty newer dates, all retained and read rather than UI-trimmed.
    for (let day = 1; day <= 31; day++) {
      await json(root, `client/public/data/practice/2026-01-${String(day).padStart(2, "0")}.json`, {
        date: `2026-01-${String(day).padStart(2, "0")}`, status: "generation_failed", message: "測試失敗", content: null, preparedAt: null,
      });
    }
    const history = await loadPracticeHistory(root);
    for (const sentence of originalSentences()) expect(history.usedSentences).toContain(normalizedSentence(sentence));
    const alt = content.questions[0].orders[1].map(index => content.questions[0].tokens[index]).join("");
    expect(history.usedSentences).toContain(normalizedSentence(alt));
    const reused = rawFixture();
    const tokens = reused.questions[0].tokens;
    reused.questions[0].tokens = [tokens[1], tokens[0], ...tokens.slice(2)];
    reused.questions[0].tokens[6] = "！ ";
    expect(() => parseGeneratedPractice(JSON.stringify(reused), today, new Set(history.usedSentences))).toThrow("重複");
    await saveManifest(root, now());
    expect((await readJson(root, "client/public/data/manifest.json")).days).toHaveLength(32);
    expect(normalizedSentence("Ａ，Ｂ。 ")).toBe(normalizedSentence("AB!"));
  });
  it("validates conservative branch names without running git", () => {
    expect(validBranch("main")).toBe(true);
    expect(validBranch("release/content-1")).toBe(true);
    for (const branch of ["--force", "../main", "main;echo secret", "main:other", "a//b", "a.lock", "a@{b", "a\nb"]) expect(validBranch(branch)).toBe(false);
  });
});
