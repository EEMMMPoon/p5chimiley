import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import type {
  DailyReading as ReadingDocument,
  ReadingContent,
  ReadingResponse,
} from "@shared/dailyReading";
import DailyReading, {
  isReadingResponse,
  ReadingArticle,
} from "../pages/DailyReading";

const content: ReadingContent = {
  formatVersion: 2,
  title: "雨後的小花園",
  genre: "生活故事",
  paragraphs: [
    "小晴在雨後走進花園，看見葉尖掛着一顆水珠。",
    "她停下腳步，把那一刻留在心裏。",
  ],
  questions: [
    { id: "notice", prompt: "你曾經留意過哪些容易被忽略的小事？" },
    { id: "feel", prompt: "你覺得小晴停下來時，心裏會有甚麼感覺？" },
    { id: "imagine", prompt: "如果你是一顆水珠，你想去哪裏看看？" },
    { id: "share", prompt: "你想和家人分享花園裏的甚麼？" },
  ],
};
const reading: ReadingDocument & { content: ReadingContent } = {
  date: "2026-12-07",
  status: "ready",
  message: "",
  content,
  preparedAt: "2026-12-07T01:55:00.000Z",
};
const response: ReadingResponse = {
  reading,
  archive: [{ date: reading.date, status: "ready", title: content.title }],
  schedule: {
    active: false,
    time: "10:00",
    preparationTime: "09:55",
    timezone: "Asia/Hong_Kong",
  },
};

function withContent(value: unknown): unknown {
  return { ...response, reading: { ...reading, content: value } };
}

describe("純閱讀文章與四個思考問題", () => {
  it("顯示文章和全部四問，不提供任何作答或完成操作", () => {
    const html = renderToString(
      <ReadingArticle reading={reading} today={reading.date} />
    );
    expect(html).toContain(content.title);
    expect(html).toContain("AI輔助原創 · 約500字");
    expect(html).toContain("想一想");
    expect(html).toContain(
      "不用填答案，也沒有標準答案。你可以在心裏慢慢想，或和家人聊聊。"
    );
    for (const paragraph of content.paragraphs)
      expect(html).toContain(paragraph);
    for (const question of content.questions)
      expect(html).toContain(question.prompt);
    expect(html.match(/class="reading-question"/g)).toHaveLength(4);
    expect(html).not.toMatch(/<(input|textarea|button|form|fieldset|select)\b/);
    expect(html).not.toMatch(
      /參考答案|解說|單選|提交|評分|打卡|已完成|五題|新聞事實|作者觀點|詞語筆記|明報|MingPao|社評/
    );
    expect(html).not.toMatch(/reading-(options|answer|completion|quiz)/);
    expect(html).not.toContain("問題5");
  });

  it("過往日期明確標示，絕不稱作今天的文章", () => {
    const html = renderToString(
      <ReadingArticle reading={reading} today="2026-12-08" />
    );
    expect(html).toContain("2026年12月7日");
    expect(html).toContain("過往日期文章");
    expect(html).toContain("並非今天的內容");
    expect(html).not.toContain("今天的文章");
  });

  it("文章及問題的內容以文字安全呈現", () => {
    const html = renderToString(
      <ReadingArticle
        reading={{
          ...reading,
          content: {
            ...content,
            paragraphs: ["<script>alert(1)</script>"],
            questions: content.questions.map(question => ({
              ...question,
              prompt: "<img src=x onerror=alert(1)>",
            })),
          },
        }}
        today={reading.date}
      />
    );
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("&lt;img");
    expect(html).not.toMatch(/<(script|img)\b/);
  });

  it("主頁SSR初始只呈現載入狀態與輕聲頁首", () => {
    const html = renderToString(<DailyReading />);
    expect(html).toContain("每天讀一篇，留下四個問題，慢慢想。");
    expect(html).toContain("正在讀取");
    expect(html).toContain("內容更新由GitHub Actions處理");
    expect(html).toContain("是否已啟用定時更新，請在GitHub Actions查看");
    expect(html).toContain("09:35");
    expect(html).toContain("目標（可能延遲）");
    expect(html).toContain("最新內容日期");
    expect(html).toContain("頁面準備時間");
    expect(html).not.toMatch(/每日排程已啟用|每日排程未啟用|依伺服器狀態|09:55/);
    expect(html).not.toContain(content.title);
    expect(html).not.toContain('reading-question"');
    expect(html).not.toMatch(/<(textarea|form)\b/);
  });
});

describe("formatVersion 2 資料契約", () => {
  it("接受四個純問題，不在前端強制文章字數", () => {
    expect(isReadingResponse(response)).toBe(true);
    expect(
      isReadingResponse({
        ...response,
        reading: {
          ...reading,
          status: "pending",
          content: null,
          preparedAt: null,
        },
      })
    ).toBe(true);
  });

  it("拒絕舊格式、五問、少問及含作答資料的問題", () => {
    expect(
      isReadingResponse(withContent({ ...content, formatVersion: 1 }))
    ).toBe(false);
    expect(
      isReadingResponse(
        withContent({
          ...content,
          questions: [...content.questions, { id: "fifth", prompt: "第五問" }],
        })
      )
    ).toBe(false);
    expect(
      isReadingResponse(
        withContent({ ...content, questions: content.questions.slice(0, 3) })
      )
    ).toBe(false);
    for (const extra of [
      { options: ["A", "B"] },
      { sampleAnswer: "某個答案" },
      { explanation: "說明" },
      { answerIndex: 0 },
    ]) {
      expect(
        isReadingResponse(
          withContent({
            ...content,
            questions: content.questions.map(question => ({
              ...question,
              ...extra,
            })),
          })
        )
      ).toBe(false);
    }
  });

  it("拒絕空白、重複問題及不合法的必要欄位", () => {
    expect(
      isReadingResponse(
        withContent({
          ...content,
          questions: content.questions.map(question => ({
            ...question,
            id: "same",
          })),
        })
      )
    ).toBe(false);
    expect(
      isReadingResponse(
        withContent({
          ...content,
          questions: content.questions.map(question => ({
            ...question,
            prompt: " ",
          })),
        })
      )
    ).toBe(false);
    expect(
      isReadingResponse(withContent({ ...content, genre: ["生活故事"] }))
    ).toBe(false);
    expect(isReadingResponse(withContent({ ...content, paragraphs: [] }))).toBe(
      false
    );
    expect(
      isReadingResponse({ ...response, reading: { ...reading, content: null } })
    ).toBe(false);
    expect(
      isReadingResponse({
        ...response,
        reading: { ...reading, date: "2026-02-30" },
      })
    ).toBe(false);
    expect(
      isReadingResponse({
        ...response,
        schedule: { ...response.schedule, active: "false" },
      })
    ).toBe(false);
  });
});
