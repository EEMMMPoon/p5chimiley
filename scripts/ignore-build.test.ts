import { describe, expect, it, vi } from "vitest";
// Runtime import keeps the standalone JS build-ignore script framework-free.
const { ignoredBuildExitCode } = await import("./ignore-build" + ".mjs");
const sha = "a".repeat(40);

describe("conservative Vercel ignored build", () => {
  it("ignores only ledger differences against the previous deployment SHA, never HEAD^", () => {
    const git = vi.fn((args: string[]) => args[0] === "diff" ? ".daily-state/2026-12-08.json\0" : "");
    expect(ignoredBuildExitCode({ VERCEL_GIT_PREVIOUS_SHA: sha }, git)).toBe(0);
    expect(git.mock.calls[1][0]).toEqual(["diff", "--name-only", "-z", sha, "HEAD", "--"]);
  });
  it("builds when earlier un-deployed data changed even if the latest commit is ledger-only", () => {
    const git = vi.fn((args: string[]) => args[0] === "diff" ? ".daily-state/2026-12-08.json\0client/public/data/reading/2026-12-08.json\0" : "");
    expect(ignoredBuildExitCode({ VERCEL_GIT_PREVIOUS_SHA: sha }, git)).toBe(1);
  });
  it("builds on any source/shared/package/config change or an empty comparison", () => {
    for (const file of ["client/src/App.tsx", "shared/dailyPractice.ts", "package.json", "pnpm-lock.yaml", "vite.config.ts", "vercel.json", "scripts/generate-daily.ts", ""]) {
      const git = (args: string[]) => args[0] === "diff" ? (file ? file + "\0" : "") : "";
      expect(ignoredBuildExitCode({ VERCEL_GIT_PREVIOUS_SHA: sha }, git)).toBe(1);
    }
  });
  it("builds conservatively for first clone, invalid SHA, missing shallow-history commit or git error", () => {
    const git = vi.fn();
    expect(ignoredBuildExitCode({}, git)).toBe(1);
    expect(ignoredBuildExitCode({ VERCEL_GIT_PREVIOUS_SHA: "HEAD^" }, git)).toBe(1);
    expect(git).not.toHaveBeenCalled();
    expect(ignoredBuildExitCode({ VERCEL_GIT_PREVIOUS_SHA: sha }, () => { throw new Error("mock missing commit"); })).toBe(1);
  });
});
