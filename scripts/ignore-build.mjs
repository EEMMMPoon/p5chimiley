import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** 0 = ignore, 1 = build. Never use HEAD^: multiple commits can hide new data. */
export function ignoredBuildExitCode(env = process.env, runGit = args =>
  execFileSync("git", args, { encoding: "utf8", timeout: 10000, stdio: ["ignore", "pipe", "pipe"] })) {
  const previous = env.VERCEL_GIT_PREVIOUS_SHA;
  if (!previous || !/^[a-fA-F0-9]{40}$/.test(previous)) return 1;
  try {
    // Vercel's shallow checkout may not have the previous deployment commit.
    // Missing commit => build; don't fetch, assume success, or compare HEAD^.
    runGit(["cat-file", "-e", `${previous}^{commit}`]);
    const output = runGit(["diff", "--name-only", "-z", previous, "HEAD", "--"]);
    const files = output.split("\0").filter(Boolean);
    return files.length > 0 && files.every(file =>
      /^\.daily-state\/(?:\d{4}-\d{2}-\d{2}\.json|\.gitkeep)$/.test(file)
    ) ? 0 : 1;
  } catch { return 1; }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const code = ignoredBuildExitCode();
  console.log(code === 0 ? "只有每日帳本變更：忽略建置。" : "資料/程式變更或比較資訊不足：執行建置。");
  process.exitCode = code;
}
