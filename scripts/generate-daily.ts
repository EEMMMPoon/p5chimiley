import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, readFile, readdir, rename, writeFile, appendFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  checkModel, generateReading, GenerationError, requestCompletion, readingContentSchema,
  type AIEnvironment,
} from "../server/reading/generate";
import {
  generatePractice, originalSentences, validatePracticeContent,
} from "../server/practice/generate";
import { hongKongDate, isReadingDate, type ReadingContent } from "../shared/dailyReading";
import { normalizedSentence, type DailyPracticeContent } from "../shared/dailyPractice";

type Kind = "reading" | "practice";
type Status = "ready" | "pending" | "generation_failed";
export interface DailyDoc {
  date: string;
  status: Status;
  message: string;
  content: ReadingContent | DailyPracticeContent | null;
  preparedAt: string | null;
}
export interface Ledger {
  formatVersion: 1;
  date: string;
  reading: { calls: number };
  practice: { calls: number };
  updatedAt: string;
}
export interface DailyResult {
  date: string;
  changed: boolean;
  expired: boolean;
  failed: boolean;
  failures: string[];
}
export type PersistReason = "reserve-reading" | "reserve-practice" | "outcome-reading" | "outcome-practice";
export interface DailyOptions {
  root?: string;
  now?: () => Date;
  env?: AIEnvironment;
  /** Local/test runs may omit git. GitHub Actions ALWAYS requires git durability. */
  push?: boolean;
  persist?: (reason: PersistReason, date: string) => Promise<void>;
  complete?: typeof requestCompletion;
  modelCheck?: () => Promise<void>;
}
class PersistenceError extends Error {}
const kinds: Kind[] = ["reading", "practice"];
const exec = promisify(execFile);

export function validBranch(branch: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(branch) &&
    !branch.includes("..") && !branch.includes("//") &&
    !branch.endsWith("/") && !branch.endsWith(".") &&
    branch.split("/").every(part => !part.startsWith(".") && !part.endsWith(".lock"));
}

/** Fixed argv, repository-scoped author config, no shell, force, or remote changes. */
export function createGitPersist(root: string, branch: string) {
  if (!validBranch(branch)) throw new PersistenceError("預設分支格式不正確");
  const git = async (args: string[]) => {
    try { return await exec("git", args, { cwd: root, timeout: 60000, maxBuffer: 1024 * 1024 }); }
    catch { throw new PersistenceError("Git持久化未完成；未顯示可能含憑證的錯誤輸出"); }
  };
  return async (reason: PersistReason, date: string): Promise<void> => {
    if (!isReadingDate(date)) throw new PersistenceError("帳本日期不正確");
    await git(["check-ref-format", "--branch", branch]);
    const head = await git(["symbolic-ref", "--short", "HEAD"]);
    if (head.stdout.trim() !== branch) throw new PersistenceError("只可寫入預設分支");
    const paths = [`.daily-state/${date}.json`, "client/public/data"];
    await git(["add", "--", ...paths]);
    const staged = await git(["diff", "--cached", "--name-only", "--"]);
    const files = staged.stdout.trim().split("\n").filter(Boolean);
    if (files.some(name => !name.startsWith("client/public/data/") && name !== paths[0]))
      throw new PersistenceError("索引含有不屬每日資料的變更，拒絕提交");
    if (files.length) {
      await git([
        "-c", "user.name=github-actions[bot]",
        "-c", "user.email=41898282+github-actions[bot]@users.noreply.github.com",
        "commit", "-m", `daily: ${date} ${reason}`,
      ]);
    }
    // Also push an already committed reservation. Success is required BEFORE AI.
    await git(["push", "origin", `HEAD:refs/heads/${branch}`]);
  };
}

async function atomicJson(file: string, value: unknown): Promise<boolean> {
  const text = JSON.stringify(value, null, 2) + "\n";
  try { if (await readFile(file, "utf8") === text) return false; }
  catch (error: any) { if (error?.code !== "ENOENT") throw error; }
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  await writeFile(temporary, text, { mode: 0o600 });
  await rename(temporary, file);
  return true;
}
async function jsonOrMissing(file: string): Promise<unknown | undefined> {
  try { return JSON.parse(await readFile(file, "utf8")); }
  catch (error: any) {
    if (error?.code === "ENOENT") return undefined;
    throw new GenerationError("既存資料或帳本無法讀取；安全停止，不重設付費計數");
  }
}
function validateDoc(value: unknown, date: string, kind: Kind): DailyDoc {
  const doc = value as DailyDoc;
  if (!doc || doc.date !== date || !["ready", "pending", "generation_failed"].includes(doc.status) ||
      typeof doc.message !== "string" ||
      (doc.preparedAt !== null && (typeof doc.preparedAt !== "string" || Number.isNaN(Date.parse(doc.preparedAt)))))
    throw new GenerationError("既存每日資料的日期或狀態不正確；安全停止");
  if (doc.status === "ready") {
    if (kind === "reading") readingContentSchema.parse(doc.content);
    else validatePracticeContent(doc.content, date);
  } else if (doc.content !== null) {
    throw new GenerationError("非ready資料不可包含冒充當日的內容");
  }
  return doc;
}
async function loadDoc(root: string, kind: Kind, date: string): Promise<DailyDoc | undefined> {
  const data = await jsonOrMissing(path.join(root, "client/public/data", kind, `${date}.json`));
  return data === undefined ? undefined : validateDoc(data, date, kind);
}
async function loadLedger(root: string, date: string, iso: string): Promise<Ledger> {
  const data: any = await jsonOrMissing(path.join(root, ".daily-state", `${date}.json`));
  if (data === undefined)
    return { formatVersion: 1, date, reading: { calls: 0 }, practice: { calls: 0 }, updatedAt: iso };
  if (data?.formatVersion !== 1 || data.date !== date ||
      kinds.some(kind => !Number.isSafeInteger(data[kind]?.calls) || data[kind].calls < 0 || data[kind].calls > 2))
    throw new GenerationError("帳本格式不正確；安全停止，不重設付費計數");
  return data;
}
async function datedFiles(directory: string): Promise<string[]> {
  try {
    const files = await readdir(directory);
    return files.filter(file => /^\d{4}-\d{2}-\d{2}\.json$/.test(file) && isReadingDate(file.slice(0, -5))).sort().reverse();
  } catch (error: any) {
    if (error?.code === "ENOENT") return [];
    throw error;
  }
}

/** All days and ALL complete reference orders, not just the 30-day UI archive. */
export async function loadPracticeHistory(root: string) {
  const all: string[] = [...originalSentences()];
  const recent: string[] = [];
  for (const file of await datedFiles(path.join(root, "client/public/data/practice"))) {
    const date = file.slice(0, -5);
    const doc = await loadDoc(root, "practice", date);
    if (doc?.status !== "ready") continue;
    for (const question of (doc.content as DailyPracticeContent).questions) {
      for (const order of question.orders) {
        const sentence = normalizedSentence(order.map(index => question.tokens[index]).join(""));
        all.push(sentence);
        if (recent.length < 21) recent.push(sentence);
      }
    }
  }
  return { usedSentences: [...new Set(all.map(normalizedSentence))], recentSentences: recent };
}

export async function saveManifest(root: string, now: Date): Promise<boolean> {
  const dates = new Set<string>();
  for (const kind of kinds) {
    for (const file of await datedFiles(path.join(root, "client/public/data", kind))) dates.add(file.slice(0, -5));
  }
  const days = [];
  for (const date of [...dates].sort().reverse()) {
    const reading = await loadDoc(root, "reading", date);
    const practice = await loadDoc(root, "practice", date);
    days.push({
      date,
      readingStatus: reading?.status || "pending",
      practiceStatus: practice?.status || "pending",
      title: reading?.status === "ready" ? (reading.content as ReadingContent).title : "",
    });
  }
  const target = path.join(root, "client/public/data/manifest.json");
  const previous: any = await jsonOrMissing(target);
  // Preserve timestamp/bytes on an idempotent ready-day rerun.
  if (previous?.formatVersion === 1 && JSON.stringify(previous.days) === JSON.stringify(days)) return false;
  return atomicJson(target, { formatVersion: 1, generatedAt: now.toISOString(), days });
}

export async function runDaily(options: DailyOptions = {}): Promise<DailyResult> {
  const root = path.resolve(options.root || path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));
  const env = options.env || process.env;
  const now = options.now || (() => new Date());
  const start = now();
  const date = hongKongDate(start); // No externally supplied date or dispatch body.
  const result: DailyResult = { date, changed: false, expired: false, failed: false, failures: [] };
  let halted = false;
  try {
    if (!isReadingDate(date)) throw new GenerationError("香港日期不正確");
    const end = env.DAILY_END_DATE || "2028-12-07";
    if (!isReadingDate(end)) throw new GenerationError("DAILY_END_DATE 格式不正確");
    if (date > end) { result.expired = true; return result; }
    const ci = env.GITHUB_ACTIONS === "true";
    if (ci && (!env.DAILY_BRANCH || env.GITHUB_REF !== `refs/heads/${env.DAILY_BRANCH}` ||
        !["schedule", "workflow_dispatch"].includes(env.GITHUB_EVENT_NAME || "")))
      throw new GenerationError("每日工作只可在預設分支的排程或手動執行中運作");
    const pushing = ci || options.push === true;
    const persist = options.persist || (pushing
      ? createGitPersist(root, env.DAILY_BRANCH || "")
      : async () => {});
    const ledger = await loadLedger(root, date, start.toISOString());
    const complete = options.complete || ((messages, maxOutput, timeoutMs) =>
      requestCompletion(messages, maxOutput, timeoutMs, env));
    let checked: Promise<void> | undefined;
    const preflight = () => checked ||= options.modelCheck ? options.modelCheck() : checkModel(env);

    for (const kind of kinds) {
      if (halted) break;
      const existing = await loadDoc(root, kind, date);
      if (existing?.status === "ready") continue; // Never overwrite or regenerate ready.
      let doc: DailyDoc;
      try {
        if (ledger[kind].calls >= 2) throw new GenerationError("已達本日生成上限");
        await preflight(); // GET /models, never a paid compatibility probe.
        const claim = async () => {
          // Do not label a call crossing midnight/cutoff as yesterday's content.
          if (hongKongDate(now()) !== date) throw new GenerationError("香港日期已改變；安全停止");
          if (ledger[kind].calls >= 2) return false;
          ledger[kind].calls++;
          ledger.updatedAt = now().toISOString();
          await atomicJson(path.join(root, ".daily-state", `${date}.json`), ledger);
          try { await persist(`reserve-${kind}`, date); }
          catch {
            halted = true;
            throw new PersistenceError("付費預約尚未成功推送；絕不呼叫AI");
          }
          return true;
        };
        const content = kind === "reading"
          ? await generateReading(date, claim, complete)
          : await generatePractice(date, await loadPracticeHistory(root), claim, complete);
        doc = { date, status: "ready", message: kind === "reading" ? "文章已準備好" : "每日7題已準備好", content, preparedAt: now().toISOString() };
      } catch {
        // No raw provider/validation/git errors go into public JSON or logs.
        result.failed = true;
        result.failures.push(kind);
        doc = { date, status: "generation_failed", message: kind === "reading"
          ? "今天的文章暫未完成，沒有用舊文章代替。請稍後再查看。"
          : "今天的7條新句子暫未完成，沒有用舊題代替。請稍後再查看。", content: null, preparedAt: now().toISOString() };
      }
      let saved = false;
      try {
        saved = await atomicJson(path.join(root, "client/public/data", kind, `${date}.json`), doc);
        saved = (await saveManifest(root, now())) || saved;
      } catch {
        result.failed = true;
        result.failures.push("storage");
        halted = true;
      } finally {
        // Persist EACH outcome even after storage/manifest failure. One attempt,
        // no hidden push retry; any already saved partial result is retained.
        try {
          await persist(`outcome-${kind}`, date);
          result.changed = result.changed || saved;
        } catch {
          result.failed = true;
          result.failures.push("persistence");
          halted = true; // No further paid work after any durability failure.
        }
      }
    }
  } catch {
    result.failed = true;
    result.failures.push("pipeline");
  }
  return result;
}

export async function writeWorkflowOutputs(result: DailyResult, outputFile?: string) {
  if (outputFile) await appendFile(outputFile, `changed=${result.changed}\nexpired=${result.expired}\n`);
}

async function main() {
  let result: DailyResult;
  try { result = await runDaily(); }
  catch { result = { date: hongKongDate(), changed: false, expired: false, failed: true, failures: ["pipeline"] }; }
  try { await writeWorkflowOutputs(result, process.env.GITHUB_OUTPUT); }
  catch { result.failed = true; }
  console.log(`每日資料：${result.date}；changed=${result.changed}；expired=${result.expired}；failed=${result.failed}`);
  if (result.expired) console.log("已超過生成期限，停止AI工作及deploy hook；GitHub排程本身仍然存在。");
  if (result.failed) {
    console.error("每日生成未完全完成；已保留可持久化的部分結果。請檢查Actions狀態及資料狀態。");
    process.exitCode = 1;
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) void main();
