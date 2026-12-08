import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { Router } from "wouter";
import App from "../App";

describe("頁面渲染", () => {
  it.each([
    ["/", "把詞語排好", "待選詞組"],
    ["/mistakes", "我的錯題本", "目前沒有待重練的錯題"],
    ["/progress", "學習紀錄", "各級掌握進度"],
    ["/guide", "重組句子小指南", "句子一定只有一種答案嗎"],
    ["/reading", "每日閱讀", "正在讀取"],
    ["/daily", "每日7題", "正在讀取"],
  ])("在 %s 正常產生中文內容", (path, title, detail) => {
    const html = renderToString(
      <Router ssrPath={path}>
        <App />
      </Router>
    );
    expect(html).toContain(title);
    expect(html).toContain(detail);
    expect(html).not.toContain("Example Page");
  });
});
