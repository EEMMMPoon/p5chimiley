import { z } from "zod";
import {
  articleCharacterCount,
  isReadingDate,
  type ReadingContent,
} from "../../shared/dailyReading";

const questionSchema = z
  .object({
    id: z.string().regex(/^q[1-4]$/),
    prompt: z.string().trim().min(8).max(160),
  })
  .strict();
export const readingContentSchema = z
  .object({
    formatVersion: z.literal(2),
    title: z.string().trim().min(3).max(60),
    genre: z.enum(["生活故事", "觀察隨筆", "想像故事"]),
    paragraphs: z.array(z.string().trim().min(30).max(350)).min(3).max(7),
    questions: z.array(questionSchema).length(4),
  })
  .strict()
  .superRefine((content, ctx) => {
    const count = articleCharacterCount(content.paragraphs);
    if (count < 450 || count > 550)
      ctx.addIssue({
        code: "custom",
        message: `文章須約500字（450–550字，不含標點空白），現為${count}字`,
      });
    if (new Set(content.questions.map(q => q.prompt)).size !== 4)
      ctx.addIssue({ code: "custom", message: "4條思考問題不可重複" });
    content.questions.forEach((q, i) => {
      if (q.id !== `q${i + 1}`)
        ctx.addIssue({ code: "custom", message: "題號順序不正確" });
    });
  });
export class GenerationError extends Error {
  constructor(
    message: string,
    public recoverable = false
  ) {
    super(message);
  }
}
export function parseReading(text: string): ReadingContent {
  let json = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  const first = json.indexOf("{");
  const last = json.lastIndexOf("}");
  if (first >= 0 && last > first) json = json.slice(first, last + 1);
  return readingContentSchema.parse(JSON.parse(json));
}
export type CompletionMessages = {
  role: "system" | "user" | "assistant";
  content: string;
}[];
export type AIEnvironment = Record<string, string | undefined>;

// This standalone export uses ONLY the user's own provider credentials.
// No SDK, hidden retry, platform proxy, model fallback, or automatic probing.
function providerConfig(env: AIEnvironment, requireModel = true) {
  // Check the provenance gate BEFORE even reading OPENAI_API_KEY.
  if (env.AI_KEY_SOURCE !== "user")
    throw new GenerationError("必須設定 AI_KEY_SOURCE=user，僅可使用自己的API金鑰");
  const key = env.OPENAI_API_KEY?.trim();
  const model = env.AI_MODEL?.trim();
  if (!key || (requireModel && !model))
    throw new GenerationError("請設定自己的 OPENAI_API_KEY 及 AI_MODEL");
  let base: URL;
  try {
    base = new URL(env.AI_BASE_URL || "https://api.openai.com/v1");
    if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash)
      throw new Error();
  } catch {
    throw new GenerationError("AI_BASE_URL 必須是沒有登入資料或查詢參數的HTTPS API網址");
  }
  const tokenParam = env.AI_TOKEN_PARAM || "max_completion_tokens";
  if (tokenParam !== "max_completion_tokens" && tokenParam !== "max_tokens")
    throw new GenerationError("AI_TOKEN_PARAM 須為 max_completion_tokens 或 max_tokens");
  const effort = env.AI_REASONING_EFFORT?.trim();
  if (effort && !/^[a-z_]{1,32}$/.test(effort))
    throw new GenerationError("AI_REASONING_EFFORT 格式不正確");
  return { key, model, base: base.href.replace(/\/+$/, ""), tokenParam, effort };
}

async function providerJson(
  config: ReturnType<typeof providerConfig>,
  endpoint: string,
  http: typeof fetch,
  timeoutMs: number,
  body?: Record<string, unknown>
): Promise<any> {
  try {
    const response = await http(`${config.base}/${endpoint}`, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: `Bearer ${config.key}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(Math.min(90000, Math.max(60000, timeoutMs))),
      redirect: "error", // Never forward credentials through a redirect.
    });
    // Never expose the provider's error body, URLs, request, or headers.
    if (!response.ok)
      throw new GenerationError(`AI服務請求未完成（HTTP ${response.status}）`);
    let data: any;
    try { data = await response.json(); }
    catch { throw new GenerationError("AI服務回覆不是有效JSON"); }
    if (!data || typeof data !== "object" || data.error)
      throw new GenerationError("AI服務回覆未完成");
    return data;
  } catch (error) {
    if (error instanceof GenerationError) throw error;
    throw new GenerationError("AI服務連線或逾時，未自動重試");
  }
}

export async function listModelIds(
  env: AIEnvironment = process.env,
  http: typeof fetch = fetch
): Promise<string[]> {
  const config = providerConfig(env, false);
  const data = await providerJson(config, "models", http, 60000);
  if (!Array.isArray(data.data))
    throw new GenerationError("AI模型目錄格式不正確");
  // Only IDs may leave this function, never the private raw catalog response.
  return [...new Set<string>(data.data.flatMap((item: any) =>
    typeof item?.id === "string" && /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,199}$/.test(item.id)
      ? [item.id] : []
  ))].sort();
}

export async function checkModel(
  env: AIEnvironment = process.env,
  http: typeof fetch = fetch
): Promise<void> {
  const config = providerConfig(env);
  if (!(await listModelIds(env, http)).includes(config.model!))
    throw new GenerationError("AI_MODEL 未列於自己的API模型目錄；未呼叫付費生成");
  // Being listed is NOT a compatibility test for tokens/reasoning/JSON output.
}

export async function requestCompletion(
  messages: CompletionMessages,
  maxOutput = 1800,
  timeoutMs = 90000,
  env: AIEnvironment = process.env,
  http: typeof fetch = fetch
): Promise<string> {
  const config = providerConfig(env);
  if (!Number.isSafeInteger(maxOutput) || maxOutput < 1)
    throw new GenerationError("AI輸出預算不正確");
  const data = await providerJson(config, "chat/completions", http, timeoutMs, {
    model: config.model,
    messages,
    // Direct OpenAI's completion budget includes reasoning tokens: the original
    // visible targets 1800/3200 get 3000 additional tokens (4800/6200 combined).
    // Users must choose token/effort settings supported by their chosen model.
    [config.tokenParam]: maxOutput + 3000,
    ...(config.effort ? { reasoning_effort: config.effort } : {}),
  });
  const content = data.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim())
    throw new GenerationError("AI服務未提供可用內容", true);
  return content;
}
const themes = [
  "小組分工時，同學對公平有不同理解",
  "一個被誤會的舉動，從不同角度看會有不同意思",
  "分享物品與保留自己的需要之間，怎樣找到合適界線",
  "一次比賽失利後，朋友用不同方式表示關心",
  "每天路過的小地方，仔細留意才發現新的故事",
  "想幫忙卻未先問對方的需要，結果出乎意料",
  "一個看似方便的選擇，對其他人產生意想不到的影響",
  "等待時，每個人可能有不同的原因與心情",
  "嘗試新的興趣時，自己的期待和別人的期待不同",
  "一個小小承諾遇到突發事情，需要重新商量",
  "兩個朋友記得同一件事的不同部分",
  "原來不說話的人也可能正在認真參與",
];
export function dailyTheme(date: string): string {
  if (!isReadingDate(date)) throw new GenerationError("日期格式不正確");
  const ordinal = Math.floor(
    new Date(`${date}T00:00:00Z`).getTime() / 86400000
  );
  return themes[((ordinal % themes.length) + themes.length) % themes.length];
}
const instructions = `你是香港小學五年級的原創閱讀作者，寫一篇約500字的繁體中文短文，目的不是測驗或說教，而是讓11歲孩子願意想一想。創作生活故事、觀察隨筆或想像故事，背景可貼近香港小朋友日常。人物和情節是虛構，不能冒充新聞、真實人物經歷、報刊文章或已查證的科普。避免未查證科學說法、真實人物姓名、危險操作及煽情描寫。文字有畫面、自然對話、清楚事件先後；不堆砌成語，不用大人社論腔。不以道德標語或唯一正確立場收尾，容許合理的不同看法。每天主題及文章日期只是閱讀編排，不是事件發生日期。
文章後只問4條問題，完全不提供答案、解說、選項、評分，也不要求提交。問題依次引導留意文章線索、換位思考、比較選擇及理由、聯繫自己的生活；必須與這篇文章的具體情節相關，不做背誦知識測驗，不用誘導或羞辱語氣，不預設孩子必須同意作者。
只輸出完整JSON，不用Markdown，且只有以下欄位：formatVersion固定2；title（3–60字）；genre（生活故事、觀察隨筆、想像故事三者之一）；paragraphs（3–7段，合共450–550字，不計標點及空白，盡量接近500字）；questions（恰好4個物件，每個只有id與prompt，id依次q1,q2,q3,q4，prompt為8–160字）。不要提供任何answers、sampleAnswer、explanation、options、answerIndex、vocabulary或額外欄位。`;
export async function generateReading(
  date: string,
  claimCall: () => Promise<boolean>,
  complete = requestCompletion
): Promise<ReadingContent> {
  const messages: { role: "system" | "user" | "assistant"; content: string }[] =
    [
      { role: "system", content: instructions },
      {
        role: "user",
        content: JSON.stringify({
          readingDate: date,
          suggestedTheme: dailyTheme(date),
          instruction: "請創作一篇新的故事及4條思考問題。",
        }),
      },
    ];
  for (let attempt = 0; attempt < 2; attempt++) {
    if (!(await claimCall())) throw new GenerationError("已達本日文章生成上限");
    let raw = "";
    try {
      raw = await complete(messages);
      try {
        return parseReading(raw);
      } catch {
        throw new GenerationError("文章篇幅或4條問題未通過檢查", true);
      }
    } catch (error) {
      if (
        !(error instanceof GenerationError) ||
        !error.recoverable ||
        attempt === 1
      )
        throw error;
      if (raw)
        messages.push({ role: "assistant", content: raw.slice(0, 12000) });
      messages.push({
        role: "user",
        content:
          "上一回覆未通過檢查。請重新輸出有效JSON：文章450–550字（不含標點空白）、3–7段、formatVersion2、4個不同的純問題。絕對不要答案、解說、選項或其他欄位。",
      });
    }
  }
  throw new GenerationError("文章暫未完成");
}
