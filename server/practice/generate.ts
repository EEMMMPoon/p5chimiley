import { z } from "zod";
import {
  dailyPracticeRanges,
  normalizedSentence,
  type DailyPracticeContent,
} from "../../shared/dailyPractice";
import { isReadingDate } from "../../shared/dailyReading";
import { requestCompletion, GenerationError } from "../reading/generate";
import { questions as originalQuestions } from "../../client/src/data/questions";

const fields = {
  level: z.enum(["basic", "standard", "challenge"]),
  topic: z.string().trim().min(3).max(50),
  tokens: z.array(z.string().trim().min(1).max(20)).min(6).max(20),
  hint: z.string().trim().min(10).max(180),
  explanation: z.string().trim().min(20).max(260),
};
const rawQuestion = z
  .object({
    ...fields,
    alternativeOrders: z
      .array(z.array(z.number().int().min(0)))
      .max(3)
      .default([]),
  })
  .strict();
const storedQuestion = z
  .object({
    ...fields,
    id: z.string(),
    orders: z
      .array(z.array(z.number().int().min(0)))
      .min(1)
      .max(4),
  })
  .strict();
const orderLevels = [
  "basic",
  "basic",
  "standard",
  "standard",
  "standard",
  "challenge",
  "challenge",
];
const baseContentSchema = z
  .object({
    formatVersion: z.literal(1),
    questions: z.array(storedQuestion).length(7),
  })
  .strict()
  .superRefine((content, ctx) => {
    const sentences = new Set<string>();
    content.questions.forEach((q, i) => {
      if (q.level !== orderLevels[i])
        ctx.addIssue({
          code: "custom",
          message: "必須按基本2、進階3、挑戰2排列",
        });
      const [min, max] = dailyPracticeRanges[q.level];
      if (q.tokens.length < min || q.tokens.length > max)
        ctx.addIssue({
          code: "custom",
          message: `${q.level}詞卡數須${min}–${max}`,
        });
      if (
        q.orders.some(
          order =>
            order.length !== q.tokens.length ||
            new Set(order).size !== q.tokens.length ||
            order.some(n => n >= q.tokens.length)
        )
      )
        ctx.addIssue({
          code: "custom",
          message: "參考語序須完整使用每張詞卡一次",
        });
      if (q.orders[0].some((n, index) => n !== index))
        ctx.addIssue({
          code: "custom",
          message: "第一參考語序必須與詞卡原順序一致",
        });
      const sentence = q.tokens.join("");
      if (!/[。？！]$/.test(sentence))
        ctx.addIssue({ code: "custom", message: "句子須有結尾標點" });
      if (
        q.tokens.filter(t => [...t].length > 1).length <
        (q.level === "basic" ? 3 : 5)
      )
        ctx.addIssue({
          code: "custom",
          message: "詞卡不能只按單字切碎，須保留有意義詞組",
        });
      if (
        q.level === "challenge" &&
        ![
          ["因為", "所以"],
          ["雖然", "但是"],
          ["雖然", "卻"],
          ["如果", "就"],
          ["只要", "就"],
          ["只有", "才"],
          ["即使", "也"],
          ["不但", "還"],
          ["不但", "而且"],
          ["無論", "都"],
        ].some(
          ([a, b]) =>
            sentence.indexOf(a) >= 0 &&
            sentence.indexOf(b, sentence.indexOf(a) + a.length) >= 0
        )
      )
        ctx.addIssue({
          code: "custom",
          message: "挑戰題須包含清楚的關聯詞複句結構",
        });
      const variants = new Set(
        q.orders.map(order =>
          normalizedSentence(order.map(index => q.tokens[index]).join(""))
        )
      );
      for (const variant of variants) {
        if (sentences.has(variant))
          ctx.addIssue({
            code: "custom",
            message: "當日句子不可重複，包括其他通順語序",
          });
        sentences.add(variant);
      }
    });
  });
export function validatePracticeContent(
  value: unknown,
  date: string
): DailyPracticeContent {
  if (!isReadingDate(date)) throw new GenerationError("每日句子日期不正確");
  const content = baseContentSchema.parse(value);
  content.questions.forEach((q, i) => {
    if (q.id !== `daily-${date}-${i + 1}`)
      throw new GenerationError("每日句子身份與日期不符");
  });
  return content;
}
export function originalSentences(): string[] {
  return originalQuestions.flatMap(q =>
    q.orders.map(order =>
      normalizedSentence(order.map(i => q.tokens[i]).join(""))
    )
  );
}
export function parseGeneratedPractice(
  raw: string,
  date: string,
  usedSentences: Set<string>
): DailyPracticeContent {
  const text = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  const parsed = z
    .object({
      formatVersion: z.literal(1),
      questions: z.array(rawQuestion).length(7),
    })
    .strict()
    .parse(JSON.parse(text));
  const content = validatePracticeContent(
    {
      formatVersion: 1,
      questions: parsed.questions.map((q, i) => ({
        id: `daily-${date}-${i + 1}`,
        level: q.level,
        topic: q.topic,
        tokens: q.tokens,
        hint: q.hint,
        explanation: q.explanation,
        orders: [q.tokens.map((_, index) => index), ...q.alternativeOrders],
      })),
    },
    date
  );
  for (const q of content.questions) {
    if (
      q.orders.some(order =>
        usedSentences.has(
          normalizedSentence(order.map(i => q.tokens[i]).join(""))
        )
      )
    )
      throw new GenerationError("句子與原有題庫或歷日題目重複", true);
  }
  return content;
}
const instructions = `你是香港小五中文重組句子的原創出題老師。每天創作7條全新的繁體中文句子，不抽用舊題，不只換標點或打亂舊句語序。題材貼近日常生活、校園、家庭、觀察，人物虛構，不涉及未查證新聞。句子自然、語法完整、有清楚主語和動作，不用生硬社論詞彙。
固定順序及數量：第1–2題basic基本（6–9張詞卡，單一事件的基本語序）；第3–5題standard進階（13–18張詞卡，多層修飾、時間地點方式、的地得或把字等較複雜語序，仍然適合小五）；第6–7題challenge挑戰（15–20張詞卡、清楚的關聯词複句，結構比進階更難，含因為所以、雖然但是/卻、如果就、只要就、只有才、即使也、不但還/而且、無論都之一）。不能單純逐字切碎以達詞卡數；動詞與短語要合理分組，標點可獨立成卡，句末有句號等。
每題tokens按正確參考句子順序排列（前端會打亂），alternativeOrders列出0–3個同樣通順而意思相同的其他語序；每個語序須用盡所有從0開始的詞卡索引且各一次。如沒有其他合理語序填[]，不要捏造。hint引導找結構，不直接給完整答案；explanation簡潔解說該句如何組成，不批評孩子，重點指出修飾關係或關聯詞。不是阅读思考问题，這7題是可作答的重組句子，需參考語序。
只輸出JSON：formatVersion固定1；questions恰好7個物件，每個只有level、topic、tokens、alternativeOrders、hint、explanation。不要id、其他欄位或Markdown。`;
export async function generatePractice(
  date: string,
  history: { usedSentences: string[]; recentSentences: string[] },
  claimCall: () => Promise<boolean>,
  complete = requestCompletion
): Promise<DailyPracticeContent> {
  const used = new Set(
    [...originalSentences(), ...history.usedSentences].map(normalizedSentence)
  );
  const ordinal = Math.floor(
    new Date(`${date}T00:00:00Z`).getTime() / 86400000
  );
  const subjects = [
    "小組合作與整理",
    "觀察街坊與日常",
    "圖書館與閱讀",
    "活動準備與分享",
    "天氣與戶外計劃",
    "手工與想像",
    "家庭相處與選擇",
  ];
  const messages: { role: "system" | "user" | "assistant"; content: string }[] =
    [
      { role: "system", content: instructions },
      {
        role: "user",
        content: JSON.stringify({
          date,
          suggestedTheme:
            subjects[
              ((ordinal % subjects.length) + subjects.length) % subjects.length
            ],
          doNotRepeat: history.recentSentences.slice(0, 21),
        }),
      },
    ];
  for (let attempt = 0; attempt < 2; attempt++) {
    if (!(await claimCall())) throw new GenerationError("已達本日7題生成上限");
    let raw = "";
    try {
      raw = await complete(messages, 3200, 90000);
      try {
        return parseGeneratedPractice(raw, date, used);
      } catch (error) {
        const detail =
          error instanceof Error ? error.message.slice(0, 1200) : "格式不正確";
        throw new GenerationError(`每日7題未通過驗證：${detail}`, true);
      }
    } catch (error) {
      if (
        !(error instanceof GenerationError) ||
        !error.recoverable ||
        attempt === 1
      )
        throw error;
      if (raw)
        messages.push({ role: "assistant", content: raw.slice(0, 18000) });
      messages.push({
        role: "user",
        content: `請修復上一回覆。${error.message}。重新完整輸出7題JSON，基本2/進階3/挑戰2，不重複舊題，修正詞卡數及完整語序。`,
      });
    }
  }
  throw new GenerationError("每日7題暫未完成");
}
