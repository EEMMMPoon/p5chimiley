export type DailyPracticeLevel = "basic" | "standard" | "challenge";
export interface DailySentenceQuestion {
  id: string;
  level: DailyPracticeLevel;
  topic: string;
  tokens: string[];
  orders: number[][];
  hint: string;
  explanation: string;
}
export interface DailyPracticeContent {
  formatVersion: 1;
  questions: DailySentenceQuestion[];
}
export interface DailyPracticeDocument {
  date: string;
  status: "ready" | "pending" | "generation_failed";
  message: string;
  content: DailyPracticeContent | null;
  preparedAt: string | null;
}
export interface DailyPracticeResponse {
  practice: DailyPracticeDocument;
  archive: { date: string; status: DailyPracticeDocument["status"] }[];
  schedule: {
    active: boolean;
    time: "10:00";
    preparationTime: "09:55";
    timezone: "Asia/Hong_Kong";
  };
}
export const dailyPracticeCounts = {
  basic: 2,
  standard: 3,
  challenge: 2,
} as const;
export const dailyPracticeRanges = {
  basic: [6, 9],
  standard: [13, 18],
  challenge: [15, 20],
} as const;
export function normalizedSentence(sentence: string): string {
  return sentence.normalize("NFKC").replace(/[\s\p{P}]/gu, "");
}
