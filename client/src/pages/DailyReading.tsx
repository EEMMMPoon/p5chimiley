import { useEffect, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  CalendarDays,
  ChevronDown,
  Clock3,
  Leaf,
  LoaderCircle,
  RefreshCw,
} from "lucide-react";
import {
  hongKongDate,
  isReadingDate,
  readingStatusLabels,
  type DailyReading as ReadingDocument,
  type ReadingContent,
  type ReadingListItem,
  type ReadingResponse,
  type ReadingStatus,
} from "@shared/dailyReading";
import {
  isStaticReadingContent,
  loadStaticReading,
  staticPreparationLabel,
  type StaticReadingResponse,
} from "../lib/staticDailyContent";
import "../daily-reading.css";

function dateLabel(date: string): string {
  const [year, month, day] = date.split("-");
  return `${year}年${Number(month)}月${Number(day)}日`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(value: Record<string, unknown>, keys: string[]): boolean {
  return Object.keys(value).every(key => keys.includes(key));
}

function isStatus(value: unknown): value is ReadingStatus {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(readingStatusLabels, value)
  );
}

export function isReadingResponse(value: unknown): value is ReadingResponse {
  if (!isRecord(value) || !isRecord(value.reading) || !isRecord(value.schedule))
    return false;
  const reading = value.reading;
  return (
    hasOnlyKeys(reading, [
      "date",
      "status",
      "message",
      "content",
      "preparedAt",
    ]) &&
    typeof reading.date === "string" &&
    isReadingDate(reading.date) &&
    isStatus(reading.status) &&
    typeof reading.message === "string" &&
    (reading.preparedAt === null || typeof reading.preparedAt === "string") &&
    (reading.status === "ready"
      ? isStaticReadingContent(reading.content)
      : reading.content === null) &&
    Array.isArray(value.archive) &&
    value.archive.every(
      item =>
        isRecord(item) &&
        typeof item.date === "string" &&
        isReadingDate(item.date) &&
        isStatus(item.status) &&
        typeof item.title === "string"
    ) &&
    typeof value.schedule.active === "boolean" &&
    value.schedule.time === "10:00" &&
    value.schedule.preparationTime === "09:55" &&
    value.schedule.timezone === "Asia/Hong_Kong"
  );
}

function ReadingUnavailable({
  reading,
  today,
}: {
  reading: ReadingDocument;
  today: string;
}) {
  const descriptions: Record<Exclude<ReadingStatus, "ready">, string> = {
    pending:
      "這天尚未有完整內容。若已設定GitHub Actions，請查看當次執行是否成功。",
    source_unavailable:
      "這一天暫時沒有可供閱讀的文章。你可以從過往日期選一篇，慢慢讀。",
    date_mismatch:
      "文章日期仍待確認，因此暫不顯示。我們不會用另一日期的文章代替這一天的閱讀。",
    generation_failed:
      "這天尚未有完整內容。若已設定GitHub Actions，請查看當次執行是否成功。你也可以看看過往文章。",
  };
  const status =
    reading.status === "ready" ? "generation_failed" : reading.status;
  return (
    <section
      className="reading-unavailable"
      aria-labelledby="reading-status-title"
    >
      <div className="reading-state-icon">
        <BookOpen size={30} aria-hidden="true" />
      </div>
      <span className="reading-eyebrow">
        <time dateTime={reading.date}>{dateLabel(reading.date)}</time>
        {reading.date !== today && " · 過往日期"}
      </span>
      <h2 id="reading-status-title">{readingStatusLabels[status]}</h2>
      <p>{descriptions[status]}</p>
      {reading.message && (
        <p className="reading-server-message">{reading.message}</p>
      )}
      <small>重新讀取只查看已有資料，不會即時生成文章。</small>
    </section>
  );
}

export function ReadingArticle({
  reading,
  today,
}: {
  reading: ReadingDocument & { content: ReadingContent };
  today: string;
}) {
  const { content } = reading;
  const isToday = reading.date === today;
  return (
    <div className="reading-article-view">
      <div className="reading-date-heading">
        <span>
          <CalendarDays size={16} aria-hidden="true" />
          <time dateTime={reading.date}>{dateLabel(reading.date)}</time>
        </span>
        <span className="reading-status-badge is-active">
          {isToday ? "今天的文章" : "過往日期文章"}
        </span>
      </div>
      {!isToday && (
        <p className="reading-past-note">
          你正在閱讀 {dateLabel(reading.date)} 的文章，並非今天的內容。
        </p>
      )}
      <article
        className="reading-paper"
        aria-labelledby="reading-article-title"
      >
        <div className="reading-paper-top">
          <span className="reading-eyebrow">{content.genre}</span>
          <BookOpen size={20} aria-hidden="true" />
        </div>
        <h2 id="reading-article-title">{content.title}</h2>
        <p className="reading-original-label">AI輔助原創 · 約500字</p>
        <div className="reading-paragraphs">
          {content.paragraphs.map((paragraph, index) => (
            <p key={index}>{paragraph}</p>
          ))}
        </div>
      </article>
      <section
        className="reading-thought-section"
        aria-labelledby="reading-thought-title"
      >
        <div className="reading-section-heading">
          <Leaf size={21} aria-hidden="true" />
          <h2 id="reading-thought-title">想一想</h2>
        </div>
        <p className="reading-thought-intro">
          不用填答案，也沒有標準答案。你可以在心裏慢慢想，或和家人聊聊。
        </p>
        <ol className="reading-questions" role="list">
          {content.questions.map((question, index) => (
            <li
              className="reading-question"
              key={question.id}
              aria-label={`問題${index + 1}`}
            >
              <span className="reading-question-number" aria-hidden="true">
                {String(index + 1).padStart(2, "0")}
              </span>
              <p>{question.prompt}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

type LoadState =
  | { phase: "loading"; date: string; revision: number }
  | { phase: "error"; date: string; revision: number; message: string }
  | {
      phase: "loaded";
      date: string;
      revision: number;
      response: StaticReadingResponse;
    };

export default function DailyReading() {
  const [today, setToday] = useState(hongKongDate);
  const [request, setRequest] = useState({ date: today, revision: 0 });
  const [loadState, setLoadState] = useState<LoadState>({
    phase: "loading",
    date: today,
    revision: 0,
  });
  const [archive, setArchive] = useState<ReadingListItem[]>([]);
  const selectedDate = request.date;

  useEffect(() => {
    const clock = window.setInterval(() => setToday(hongKongDate()), 60_000);
    return () => window.clearInterval(clock);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { date, revision } = request;
    setLoadState({ phase: "loading", date, revision });
    async function getReading() {
      try {
        const data = await loadStaticReading(date, controller.signal);
        if (!isReadingResponse(data))
          throw new Error(
            "閱讀資料格式未完整，需要一篇文章及四個思考問題。請重新讀取。"
          );
        if (data.reading.date !== date)
          throw new Error(
            "靜態閱讀返回的日期與所選日期不同，未顯示這篇文章。請重新讀取。"
          );
        if (controller.signal.aborted) return;
        setLoadState({ phase: "loaded", date, revision, response: data });
        setArchive(
          [...new Map(data.archive.map(item => [item.date, item])).values()]
            .filter(item => item.date < hongKongDate())
            .sort((a, b) => b.date.localeCompare(a.date))
            .slice(0, 30)
        );
      } catch (cause) {
        if (!controller.signal.aborted) {
          setLoadState({
            phase: "error",
            date,
            revision,
            message:
              cause instanceof Error &&
              !["TypeError", "SyntaxError"].includes(cause.name)
                ? cause.message
                : "目前未能讀取閱讀資料。請確認網絡連線，再重新讀取。",
          });
        }
      }
    }
    void getReading();
    return () => controller.abort();
  }, [request.date, request.revision]);

  // A changed date or refresh hides the previous article before the effect starts.
  const matchesRequest =
    loadState.date === selectedDate && loadState.revision === request.revision;
  const loading = !matchesRequest || loadState.phase === "loading";
  const error =
    matchesRequest && loadState.phase === "error" ? loadState.message : null;
  const response =
    matchesRequest && loadState.phase === "loaded" ? loadState.response : null;
  const reading = response?.reading;
  const staticInfo = response?.staticInfo;
  const selectDate = (date: string) => {
    if (isReadingDate(date) && date <= hongKongDate())
      setRequest(current => ({ date, revision: current.revision + 1 }));
  };
  const reload = () =>
    setRequest(current => ({ ...current, revision: current.revision + 1 }));
  const goToday = () => {
    const date = hongKongDate();
    setToday(date);
    selectDate(date);
  };

  return (
    <div className="daily-reading-page">
      <header className="reading-hero">
        <div className="reading-hero-copy">
          <span className="reading-eyebrow">
            <span className="reading-kicker-dot" />
            給自己一點閱讀時光
          </span>
          <h1>每日閱讀</h1>
          <p>每天讀一篇，留下四個問題，慢慢想。</p>
          <div className="reading-schedule-line">
            <Clock3 size={15} aria-hidden="true" />
            <span>
              香港時間 · <strong>09:35</strong>提前準備 · <strong>10:00</strong>目標（可能延遲）
            </span>
          </div>
        </div>
        <div className="reading-schedule-card">
          <span className="reading-schedule-icon">
            <BookOpen size={27} aria-hidden="true" />
          </span>
          <span className="reading-status-badge is-waiting">
            <span aria-hidden="true" />
            內容更新由GitHub Actions處理
          </span>
          <small>
            最新內容日期：{staticInfo?.latestContentDate ? dateLabel(staticInfo.latestContentDate) : "尚未讀取到已準備內容"}
          </small>
          <small>
            頁面準備時間：{staticPreparationLabel(staticInfo?.generatedAt)}
          </small>
          <small>
            是否已啟用定時更新，請在GitHub Actions查看；網站只顯示已準備的內容。
          </small>
        </div>
      </header>

      <section className="reading-toolbar" aria-label="選擇閱讀日期">
        <div className="reading-date-controls">
          <button
            className={`reading-button ${selectedDate === today ? "is-current" : ""}`}
            onClick={goToday}
          >
            今天
          </button>
          <label className="reading-date-picker" htmlFor="reading-date">
            <CalendarDays size={17} aria-hidden="true" />
            <span>閱讀日期</span>
            <input
              id="reading-date"
              type="date"
              max={today}
              value={selectedDate}
              onChange={event => selectDate(event.target.value)}
            />
          </label>
        </div>
        <button className="reading-button" onClick={reload} disabled={loading}>
          <RefreshCw size={15} aria-hidden="true" />
          重新讀取
        </button>
        <p className="reading-toolbar-note">
          香港今天：<time dateTime={today}>{dateLabel(today)}</time> ·
          重新讀取只取得已有資料，不會生成文章。
        </p>
      </section>

      {archive.length > 0 && (
        <details className="reading-archive">
          <summary>
            <span>
              <CalendarDays size={16} aria-hidden="true" />
              過往閱讀
              <span className="reading-archive-count">最近最多30篇</span>
            </span>
            <ChevronDown size={17} aria-hidden="true" />
          </summary>
          <div className="reading-archive-list">
            {archive.map(item => (
              <button
                key={item.date}
                className={`reading-archive-item ${item.date === selectedDate ? "is-selected" : ""}`}
                onClick={() => selectDate(item.date)}
                aria-pressed={item.date === selectedDate}
              >
                <time dateTime={item.date}>
                  {dateLabel(item.date)}
                  {item.date === today ? " · 今天" : " · 過往日期"}
                </time>
                <strong>
                  {item.title || readingStatusLabels[item.status]}
                </strong>
                <span className={item.status === "ready" ? "is-ready" : ""}>
                  {readingStatusLabels[item.status]}
                </span>
              </button>
            ))}
          </div>
        </details>
      )}

      {loading ? (
        <section
          className="reading-loading"
          role="status"
          aria-live="polite"
          aria-busy="true"
        >
          <LoaderCircle
            size={26}
            className="reading-spinner"
            aria-hidden="true"
          />
          <h2>正在讀取 {dateLabel(selectedDate)} 的閱讀</h2>
          <p>正在取得這一天的文章與四個問題，請稍候。</p>
        </section>
      ) : error ? (
        <section className="reading-error" role="alert">
          <AlertCircle size={27} aria-hidden="true" />
          <h2>暫時未能讀取資料</h2>
          <p>{error}</p>
          <button className="reading-button" onClick={reload}>
            <RefreshCw size={15} aria-hidden="true" />
            重新讀取
          </button>
        </section>
      ) : reading?.status === "ready" && reading.content ? (
        <ReadingArticle
          reading={{ ...reading, content: reading.content }}
          today={today}
        />
      ) : reading ? (
        <ReadingUnavailable reading={reading} today={today} />
      ) : null}
    </div>
  );
}
