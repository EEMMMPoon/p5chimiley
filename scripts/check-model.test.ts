import { describe, expect, it, vi } from "vitest";
import {
  checkModel, listModelIds, requestCompletion, type AIEnvironment,
} from "../server/reading/generate";

// Entirely synthetic credentials. Never process.env, real network, or real API.
const env = (): AIEnvironment => ({ AI_KEY_SOURCE: "user", OPENAI_API_KEY: "test-only-fake-key", AI_MODEL: "test-model" });
const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
const asFetch = (fn: any) => fn as typeof fetch;
const messages = [{ role: "user" as const, content: "測試請求" }];

describe("user-only provider adapter", () => {
  it("checks provenance before reading any key and never accesses platform proxy settings", async () => {
    const synthetic = new Proxy({ AI_KEY_SOURCE: "not-user" }, {
      get(target, name) {
        if (name === "AI_KEY_SOURCE") return target.AI_KEY_SOURCE;
        throw new Error(`credential must not be read: ${String(name)}`);
      },
    });
    const http = vi.fn();
    await expect(requestCompletion(messages, 1800, 90000, synthetic as AIEnvironment, asFetch(http))).rejects.toThrow("AI_KEY_SOURCE=user");
    expect(http).not.toHaveBeenCalled();
  });
  it("uses only GET /models to check configured IDs and never emits raw private catalog data", async () => {
    const http = vi.fn().mockResolvedValue(reply({ data: [{ id: "test-model", private: "do-not-return" }, { id: "other-model" }, { id: "bad\nlog" }] }));
    expect(await listModelIds(env(), asFetch(http))).toEqual(["other-model", "test-model"]);
    expect(http.mock.calls[0][0]).toBe("https://api.openai.com/v1/models");
    expect(http.mock.calls[0][1].method).toBe("GET");
    http.mockResolvedValue(reply({ data: [{ id: "test-model" }] }));
    await checkModel(env(), asFetch(http));
    expect(http.mock.calls.every(call => call[1].method === "GET")).toBe(true);
  });
  it("will not silently choose another or unlisted model", async () => {
    const http = vi.fn().mockResolvedValue(reply({ data: [{ id: "other-model" }] }));
    await expect(checkModel(env(), asFetch(http))).rejects.toThrow("未列");
    expect(http).toHaveBeenCalledTimes(1);
  });
  it("requires an explicit model for generation while allowing ID-only listing before model choice", async () => {
    const config = env(); delete config.AI_MODEL;
    const http = vi.fn().mockResolvedValue(reply({ data: [{ id: "test-model" }] }));
    expect(await listModelIds(config, asFetch(http))).toEqual(["test-model"]);
    await expect(requestCompletion(messages, 1800, 90000, config, asFetch(http))).rejects.toThrow("AI_MODEL");
    expect(http).toHaveBeenCalledTimes(1);
  });
  it("sets combined direct-OpenAI token budgets, no default reasoning assumption, and no redirect/retry", async () => {
    const http = vi.fn().mockImplementation(async () => reply({ choices: [{ message: { content: "{}" } }] }));
    await requestCompletion(messages, 1800, 90000, env(), asFetch(http));
    const [url, init] = http.mock.calls[0];
    const body = JSON.parse(init.body);
    expect(url).toBe("https://api.openai.com/v1/chat/completions");
    expect(body).toEqual({ model: "test-model", messages, max_completion_tokens: 4800 });
    expect(init.redirect).toBe("error");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    await requestCompletion(messages, 3200, 90000, { ...env(), AI_TOKEN_PARAM: "max_tokens", AI_REASONING_EFFORT: "low", AI_BASE_URL: "https://user-provider.example/v1/" }, asFetch(http));
    expect(JSON.parse(http.mock.calls[1][1].body)).toEqual({ model: "test-model", messages, max_tokens: 6200, reasoning_effort: "low" });
    expect(http).toHaveBeenCalledTimes(2);
  });
  it("sanitizes provider/network errors and makes only one request", async () => {
    const http = vi.fn().mockResolvedValue(reply({ error: { message: "secret=test-only-fake-key; private provider response" } }, 429));
    const error = await requestCompletion(messages, 1800, 90000, env(), asFetch(http)).catch(error => error);
    expect(error.message).toContain("429");
    expect(error.message).not.toContain("fake-key");
    expect(error.message).not.toContain("private");
    expect(error.recoverable).toBe(false);
    expect(http).toHaveBeenCalledTimes(1);
    http.mockRejectedValue(new Error("secret=test-only-fake-key"));
    await expect(requestCompletion(messages, 1800, 90000, env(), asFetch(http))).rejects.toThrow("未自動重試");
    expect(http).toHaveBeenCalledTimes(2);
  });
  it("rejects unsafe base URLs or invalid token settings without network requests", async () => {
    const http = vi.fn();
    for (const base of ["http://api.openai.com/v1", "https://user:pass@example.com/v1", "https://example.com/v1?key=secret", "https://example.com/v1#secret"]) {
      await expect(requestCompletion(messages, 1800, 90000, { ...env(), AI_BASE_URL: base }, asFetch(http))).rejects.toThrow("HTTPS");
    }
    await expect(requestCompletion(messages, 1800, 90000, { ...env(), AI_TOKEN_PARAM: "unknown" }, asFetch(http))).rejects.toThrow("AI_TOKEN_PARAM");
    expect(http).not.toHaveBeenCalled();
  });
});
