export type ReadingStatus =
  | "ready"
  | "pending"
  | "source_unavailable"
  | "date_mismatch"
  | "generation_failed";
export type ReadingGenre = "生活故事" | "觀察隨筆" | "想像故事";
export interface ReadingQuestion {
  id: string;
  prompt: string;
}
export interface ReadingContent {
  formatVersion: 2;
  title: string;
  genre: ReadingGenre;
  paragraphs: string[];
  questions: ReadingQuestion[];
}
export interface DailyReading {
  date: string;
  status: ReadingStatus;
  message: string;
  content: ReadingContent | null;
  preparedAt: string | null;
}
export interface ReadingListItem {
  date: string;
  status: ReadingStatus;
  title: string;
}
export interface ReadingResponse {
  reading: DailyReading;
  archive: ReadingListItem[];
  schedule: {
    active: boolean;
    time: "10:00";
    preparationTime: "09:55";
    timezone: "Asia/Hong_Kong";
  };
}
export const readingStatusLabels: Record<ReadingStatus, string> = {
  ready: "文章已準備好",
  pending: "文章準備中",
  source_unavailable: "文章暫未提供",
  date_mismatch: "文章日期待確認",
  generation_failed: "文章暫未完成",
};
export function hongKongDate(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Hong_Kong",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  return ["year", "month", "day"]
    .map(type => parts.find(part => part.type === type)!.value)
    .join("-");
}
export function isReadingDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === date
  );
}
export function articleCharacterCount(paragraphs: string[]): number {
  return [...paragraphs.join("").replace(/[\s\p{P}]/gu, "")].length;
}
