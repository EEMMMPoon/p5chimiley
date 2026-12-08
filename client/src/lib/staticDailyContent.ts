import type {
  DailyReading,
  ReadingContent,
  ReadingResponse,
} from "@shared/dailyReading";
import { hongKongDate, isReadingDate } from "@shared/dailyReading";
import type {
  DailyPracticeDocument,
  DailyPracticeResponse,
} from "@shared/dailyPractice";
import { isDailyQuestions } from "./dailyPracticeProgress";

type StaticStatus = "ready" | "pending" | "generation_failed";
interface ManifestDay {
  date: string;
  readingStatus: StaticStatus;
  practiceStatus: StaticStatus;
  title: string;
}
interface StaticManifest {
  formatVersion: 1;
  generatedAt: string;
  days: ManifestDay[];
}
export interface StaticContentInfo {
  latestContentDate: string | null;
  generatedAt: string | null;
}
export type StaticReadingResponse = ReadingResponse & {
  staticInfo: StaticContentInfo;
};
export type StaticPracticeResponse = DailyPracticeResponse & {
  staticInfo: StaticContentInfo;
};

// These legacy fields satisfy the shared response contract only. They are not
// evidence that a remote scheduler is enabled, and the exported UI ignores them.
const compatibilitySchedule = {
  active: false,
  time: "10:00",
  preparationTime: "09:55",
  timezone: "Asia/Hong_Kong",
} as const;
const missingMessage =
  "這天尚未有完整內容。若已設定GitHub Actions，請查看當次執行是否成功。你可以選擇過往已準備好的內容。";
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;
const onlyKeys = (value: Record<string, unknown>, keys: string[]) =>
  Object.keys(value).every(key => keys.includes(key));
const status = (value: unknown): value is StaticStatus =>
  value === "ready" || value === "pending" || value === "generation_failed";

function isoTimestamp(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const parts = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:Z|[+-](\d{2}):(\d{2}))$/.exec(value);
  return !!parts && isReadingDate(parts[1]) &&
    Number(parts[2]) < 24 && Number(parts[3]) < 60 && Number(parts[4]) < 60 &&
    (parts[5] === undefined || (Number(parts[5]) < 24 && Number(parts[6]) < 60)) &&
    Number.isFinite(Date.parse(value));
}
function validManifest(value: unknown): value is StaticManifest {
  return record(value) &&
    onlyKeys(value, ["formatVersion", "generatedAt", "days"]) &&
    value.formatVersion === 1 && isoTimestamp(value.generatedAt) &&
    Array.isArray(value.days) && value.days.every(day =>
      record(day) && onlyKeys(day, ["date", "readingStatus", "practiceStatus", "title"]) &&
      typeof day.date === "string" && isReadingDate(day.date) &&
      status(day.readingStatus) && status(day.practiceStatus) &&
      typeof day.title === "string"
    ) && new Set(value.days.map(day => day.date)).size === value.days.length;
}

export function isStaticReadingContent(value: unknown): value is ReadingContent {
  return record(value) &&
    onlyKeys(value, ["formatVersion", "title", "genre", "paragraphs", "questions"]) &&
    value.formatVersion === 2 && text(value.title) &&
    typeof value.genre === "string" &&
    ["生活故事", "觀察隨筆", "想像故事"].includes(value.genre) &&
    Array.isArray(value.paragraphs) && value.paragraphs.length > 0 &&
    value.paragraphs.every(text) && Array.isArray(value.questions) &&
    value.questions.length === 4 && value.questions.every(question =>
      record(question) && onlyKeys(question, ["id", "prompt"]) &&
      text(question.id) && text(question.prompt)
    ) && new Set(value.questions.map(question => question.id.trim())).size === 4;
}
function basicDocument(value: unknown): value is Record<string, unknown> & {
  date: string;
  status: StaticStatus;
  message: string;
  preparedAt: string | null;
} {
  return record(value) &&
    onlyKeys(value, ["date", "status", "message", "content", "preparedAt"]) &&
    typeof value.date === "string" && isReadingDate(value.date) &&
    status(value.status) && typeof value.message === "string" &&
    (value.preparedAt === null || isoTimestamp(value.preparedAt));
}

async function getJson(
  path: string,
  label: string,
  signal?: AbortSignal
): Promise<unknown | null> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal,
    });
  } catch (cause) {
    if (signal?.aborted) throw cause;
    throw new Error(`目前未能讀取${label}。請確認網絡連線，再重新讀取。`);
  }
  if (response.status === 404) return null;
  if (!response.ok)
    throw new Error(`暫時未能讀取${label}（HTTP ${response.status}），請稍後重新讀取。`);
  const mime = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (!mime || !/^application\/(?:json|[\w.+-]+\+json)$/.test(mime))
    throw new Error(`${label}不是JSON資料，可能返回了網站HTML頁面。請檢查靜態資料是否部署完整。`);
  try {
    const value: unknown = await response.json();
    if (value === null) throw new Error("null document");
    return value;
  } catch (cause) {
    if (signal?.aborted) throw cause;
    throw new Error(`${label}的JSON格式損壞，請檢查靜態資料或重新讀取。`);
  }
}
async function getManifest(date: string, signal?: AbortSignal) {
  const today = hongKongDate();
  if (!isReadingDate(date))
    throw new Error("日期格式不合法，請選擇有效的閱讀或練習日期。");
  if (date > today)
    throw new Error("不能讀取未來日期，請選擇香港今天或過往日期。");
  const value = await getJson("/data/manifest.json", "內容清單", signal);
  if (value === null) return { manifest: null, today };
  if (!validManifest(value))
    throw new Error("內容清單格式不合法：請檢查版本、日期、內容狀態及ISO準備時間。");
  return { manifest: value, today };
}
function contentInfo(
  manifest: StaticManifest | null,
  today: string,
  kind: "readingStatus" | "practiceStatus",
  missingDate?: string
): StaticContentInfo {
  return {
    latestContentDate: manifest?.days.filter(day =>
      day.date <= today && day.date !== missingDate && day[kind] === "ready"
    ).map(day => day.date).sort().at(-1) ?? null,
    generatedAt: manifest?.generatedAt ?? null,
  };
}
function pastDays(manifest: StaticManifest | null, today: string) {
  return (manifest?.days ?? []).filter(day => day.date < today)
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30);
}

export async function loadStaticReading(
  date: string,
  signal?: AbortSignal
): Promise<StaticReadingResponse> {
  const { manifest, today } = await getManifest(date, signal);
  const day = manifest?.days.find(item => item.date === date);
  let reading: DailyReading = {
    date,
    status: day?.readingStatus === "generation_failed" ? "generation_failed" : "pending",
    message: missingMessage,
    content: null,
    preparedAt: null,
  };
  if (day?.readingStatus === "ready") {
    // Paths always derive from a validated date, never a manifest-supplied URL.
    const value = await getJson(`/data/reading/${date}.json`, "閱讀內容", signal);
    if (value !== null) {
      if (record(value) && typeof value.date === "string" && value.date !== date)
        throw new Error("靜態閱讀返回的日期與所選日期不同，未顯示這篇文章。請重新讀取。");
      if (!basicDocument(value) || (value.status === "ready"
        ? !isStaticReadingContent(value.content) : value.content !== null))
        throw new Error("閱讀資料格式未完整，需要一篇v2文章及四個純思考問題。請重新讀取。");
      if (value.status !== day.readingStatus)
        throw new Error("閱讀內容狀態與內容清單不一致，請重新讀取或查看GitHub Actions。");
      reading = value as unknown as DailyReading;
    }
  }
  return {
    reading,
    archive: pastDays(manifest, today).map(item => ({
      date: item.date,
      status: item.date === date ? reading.status : item.readingStatus,
      title: item.title,
    })),
    schedule: { ...compatibilitySchedule },
    staticInfo: contentInfo(manifest, today, "readingStatus", reading.status === "ready" ? undefined : date),
  };
}

export async function loadStaticPractice(
  date: string,
  signal?: AbortSignal
): Promise<StaticPracticeResponse> {
  const { manifest, today } = await getManifest(date, signal);
  const day = manifest?.days.find(item => item.date === date);
  let practice: DailyPracticeDocument = {
    date,
    status: day?.practiceStatus === "generation_failed" ? "generation_failed" : "pending",
    message: missingMessage,
    content: null,
    preparedAt: null,
  };
  if (day?.practiceStatus === "ready") {
    const value = await getJson(`/data/practice/${date}.json`, "每日練習內容", signal);
    if (value !== null) {
      if (record(value) && typeof value.date === "string" && value.date !== date)
        throw new Error("靜態練習返回的日期與所選日期不同，未顯示這組題目。請重新讀取。");
      if (!basicDocument(value) || (value.status === "ready"
        ? !record(value.content) || !onlyKeys(value.content, ["formatVersion", "questions"]) ||
          value.content.formatVersion !== 1 || !isDailyQuestions(date, value.content.questions)
        : value.content !== null))
        throw new Error("每日練習資料未完整，需要v1基本2題、進階3題、挑戰2題及完整詞卡參考。請重新讀取。");
      if (value.status !== day.practiceStatus)
        throw new Error("練習內容狀態與內容清單不一致，請重新讀取或查看GitHub Actions。");
      practice = value as unknown as DailyPracticeDocument;
    }
  }
  return {
    practice,
    archive: pastDays(manifest, today).map(item => ({
      date: item.date,
      status: item.date === date ? practice.status : item.practiceStatus,
    })),
    schedule: { ...compatibilitySchedule },
    staticInfo: contentInfo(manifest, today, "practiceStatus", practice.status === "ready" ? undefined : date),
  };
}

export function staticPreparationLabel(value: string | null | undefined): string {
  if (!value || !isoTimestamp(value)) return "尚未讀取到準備時間";
  return new Intl.DateTimeFormat("zh-HK", {
    timeZone: "Asia/Hong_Kong",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(new Date(value)) + "（香港時間）";
}
