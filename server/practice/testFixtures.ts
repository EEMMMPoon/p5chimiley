export function rawFixture() {
  return {
    formatVersion: 1,
    questions: [
      "basic",
      "basic",
      "standard",
      "standard",
      "standard",
      "challenge",
      "challenge",
    ].map((level, i) => ({
      level,
      topic: `第${i + 1}題練習句式`,
      tokens:
        level === "basic"
          ? [
              "清晨",
              `小美${i + 1}`,
              "在家中",
              "安靜地",
              "閱讀",
              "新借來的故事書",
              "。",
            ]
          : level === "standard"
            ? [
                "星期三",
                "放學",
                "以後",
                "，",
                `小敏${i + 1}`,
                "把",
                "剛借來的",
                "故事書",
                "小心地",
                "放在",
                "靠近",
                "窗邊的",
                "小書架上",
                "。",
              ]
            : [
                "雖然",
                "今天",
                "下午",
                "下起了",
                "細雨",
                "，",
                "但是",
                `小朗${i + 1}`,
                "仍然",
                "和",
                "姐姐",
                "在",
                "家中",
                "一起",
                "閱讀",
                "。",
              ],
      alternativeOrders: [],
      hint: "先找出主語與動作，再看看修飾詞應放在哪裏。",
      explanation:
        "這個句子先交代情境，再說明人物做的事情。地點和方式放在動詞前，使語意完整清楚。",
    })),
  };
}
