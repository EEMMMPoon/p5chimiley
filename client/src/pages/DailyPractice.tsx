import { useEffect, useState } from "react";
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Clock3,
  Leaf,
  LoaderCircle,
  RefreshCw,
  Sparkles,
  Trophy,
} from "lucide-react";
import type {
  DailyPracticeDocument,
  DailyPracticeResponse,
  DailySentenceQuestion,
} from "@shared/dailyPractice";
import { hongKongDate, isReadingDate } from "@shared/dailyReading";
import Exercise from "../components/Exercise";
import { useDailyWorkshop } from "../hooks/useDailyWorkshop";
import {
  dailyQuestionIdentity,
  isDailyQuestions,
} from "../lib/dailyPracticeProgress";
import type { Mode } from "../lib/learning";
import {
  loadStaticPractice,
  staticPreparationLabel,
  type StaticContentInfo,
  type StaticPracticeResponse,
} from "../lib/staticDailyContent";
import "../daily-practice.css";

export const dailyStatusLabels: Record<
  DailyPracticeDocument["status"],
  string
> = {
  ready: "七題已準備好",
  pending: "題目準備中",
  generation_failed: "題目尚未準備完整",
};
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isStatus = (value: unknown): value is DailyPracticeDocument["status"] =>
  typeof value === "string" &&
  Object.prototype.hasOwnProperty.call(dailyStatusLabels, value);
export function isDailyPracticeResponse(
  value: unknown
): value is DailyPracticeResponse {
  if (!record(value) || !record(value.practice) || !record(value.schedule))
    return false;
  const p = value.practice,
    schedule = value.schedule;
  return (
    typeof p.date === "string" &&
    isReadingDate(p.date) &&
    isStatus(p.status) &&
    typeof p.message === "string" &&
    (p.preparedAt === null ||
      (typeof p.preparedAt === "string" &&
        Number.isFinite(Date.parse(p.preparedAt)))) &&
    (p.status === "ready"
      ? record(p.content) &&
        p.content.formatVersion === 1 &&
        isDailyQuestions(p.date, p.content.questions)
      : p.content === null) &&
    Array.isArray(value.archive) &&
    value.archive.every(
      item =>
        record(item) &&
        typeof item.date === "string" &&
        isReadingDate(item.date) &&
        isStatus(item.status)
    ) &&
    typeof schedule.active === "boolean" &&
    schedule.time === "10:00" &&
    schedule.preparationTime === "09:55" &&
    schedule.timezone === "Asia/Hong_Kong"
  );
}
export async function fetchDailyPractice(
  date: string,
  signal?: AbortSignal
): Promise<StaticPracticeResponse> {
  const value = await loadStaticPractice(date, signal);
  if (!isDailyPracticeResponse(value))
    throw new Error(
      "每日練習資料未完整，需要基本2題、進階3題及挑戰2題；暫不顯示題目。"
    );
  if (value.practice.date !== date)
    throw new Error(
      "靜態練習返回的日期與所選日期不同，未顯示這組題目。請重新讀取。"
    );
  return value;
}
export function dateLabel(date: string): string {
  const [year, month, day] = date.split("-");
  return `${year}年${Number(month)}月${Number(day)}日`;
}
export function DailySchedule({
  info,
}: {
  info?: StaticContentInfo;
}) {
  return (
    <div className="daily-schedule-card">
      <span className="daily-schedule-icon">
        <Leaf size={26} aria-hidden="true" />
      </span>
      <span className="daily-status-badge is-waiting">
        內容更新由GitHub Actions處理
      </span>
      <small>
        最新內容日期：{info?.latestContentDate ? dateLabel(info.latestContentDate) : "尚未讀取到已準備內容"}
      </small>
      <small>
        頁面準備時間：{staticPreparationLabel(info?.generatedAt)}
      </small>
      <small>
        是否已啟用定時更新，請在GitHub Actions查看；網站只顯示已準備的內容。
      </small>
    </div>
  );
}
export function DailyUnavailable({
  practice,
  today,
}: {
  practice: DailyPracticeDocument;
  today: string;
}) {
  return (
    <section
      className="daily-state-card"
      aria-labelledby="daily-unavailable-title"
    >
      <Leaf size={30} aria-hidden="true" />
      <time dateTime={practice.date}>
        {dateLabel(practice.date)}
        {practice.date !== today && " · 過往日期"}
      </time>
      <h2 id="daily-unavailable-title">{dailyStatusLabels[practice.status]}</h2>
      <p>
        這天尚未有完整內容。若已設定GitHub Actions，請查看當次執行是否成功。
        不會用其他日期或原有題庫代替；你可以從過往日期選擇已準備好的七題。
      </p>
      {practice.message && (
        <p className="daily-server-message">{practice.message}</p>
      )}
      <small>重新讀取只查看已有資料，不會即時呼叫AI或生成題目。</small>
    </section>
  );
}

const modes: { mode: Mode; label: string }[] = [
  { mode: "mixed", label: "本日全組（7題）" },
  { mode: "basic", label: "基本（2題）" },
  { mode: "standard", label: "進階（3題）" },
  { mode: "challenge", label: "挑戰（2題）" },
];
export function DailyPracticeSet({
  date,
  questions,
  today,
}: {
  date: string;
  questions: DailySentenceQuestion[];
  today: string;
}) {
  const workshop = useDailyWorkshop(date, questions);
  const { state } = workshop,
    s = state.session;
  const submitted = new Set(state.attempts.map(a => a.id)).size;
  return (
    <div className="daily-practice-set">
      <div className="daily-set-heading">
        <span>
          <CalendarDays size={16} aria-hidden="true" />
          <time dateTime={date}>{dateLabel(date)}</time>
        </span>
        <span className="daily-status-badge is-active">
          {date === today ? "今天的七題" : "過往日期七題"}
        </span>
      </div>
      {date !== today && (
        <p className="daily-past-note">
          你正在練習 {dateLabel(date)} 的同一組七題，並非今天的新題。
        </p>
      )}
      <p className="daily-independent-note">
        每日錯題紀錄獨立保存在這天，不會改動原有錯題本。每天製作新七題；「重做」及「重練」只練這天的同一組，不會產生新題。
      </p>
      {(!workshop.storageAvailable || workshop.storageMessage) && (
        <div className="storage-warning" role="status">
          {workshop.storageMessage ||
            "目前無法保存每日紀錄。你仍可練習，但關閉或重新整理後進度可能遺失。"}
        </div>
      )}
      <section className="daily-overview" aria-label="本日七題進度">
        <div className="daily-overview-heading">
          <h2>這天的七個小步</h2>
          <span>
            首次提交 {submitted} / 7 · 自行掌握 {state.mastered.length} / 7
          </span>
        </div>
        <ol className="daily-position-list">
          {questions.map((q, i) => {
            const active = !s.completed && workshop.question?.id === q.id;
            const status = state.mastered.includes(q.id)
              ? "已掌握"
              : state.mistakes.includes(q.id)
                ? "待重練"
                : active
                  ? "練習中"
                  : "未練習";
            return (
              <li
                key={q.id}
                className={`${q.level} ${active ? "is-current" : ""}`}
                aria-current={active ? "step" : undefined}
              >
                <span className="daily-position-number">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <strong>
                  {q.level === "basic"
                    ? "基本"
                    : q.level === "standard"
                      ? "進階"
                      : "挑戰"}
                </strong>
                <small>{status}</small>
                <span className="daily-position-topic">{q.topic}</span>
              </li>
            );
          })}
        </ol>
        <div className="daily-mode-actions" aria-label="練習本日同一題組">
          {modes.map(({ mode, label }) => (
            <button
              key={mode}
              className={`daily-button ${s.mode === mode ? "is-current" : ""}`}
              onClick={() => workshop.start(mode)}
              aria-pressed={s.mode === mode}
            >
              {label}
            </button>
          ))}
          <button
            className="daily-button"
            onClick={() => workshop.start("mistakes")}
            disabled={!state.mistakes.length}
          >
            重練這天錯題（{state.mistakes.length}）
          </button>
        </div>
        <p className="daily-round-note">
          本回合 {s.queue.length} 題 ·{" "}
          {s.mode === "mixed"
            ? "本日全組"
            : s.mode === "mistakes"
              ? "這天的錯題"
              : "難度分組"}
          ；每天的配置仍是基本2題、進階3題、挑戰2題。
        </p>
      </section>
      {s.completed ? (
        <section
          className="exercise-card completion"
          aria-label="每日練習回合成果"
        >
          <div className="completion-icon">
            <Trophy size={38} aria-hidden="true" />
          </div>
          <span className="eyebrow">一詞一句，慢慢進步</span>
          <h2>
            {s.queue.length === 7
              ? "這天的七題完成了！"
              : s.queue.length
                ? "這個分組回合完成了！"
                : "這天沒有待重練的錯題"}
          </h2>
          <p>
            本回合共 {s.queue.length} 題，首次提交自行答對 {s.firstCorrect}{" "}
            題。使用提示或參考答案的題目會保留在這天的錯題紀錄，供你再試。
          </p>
          <div className="completion-actions">
            <button
              className="primary-button"
              onClick={() => workshop.start("mixed")}
            >
              <RefreshCw size={17} />
              重做這天同一組7題
            </button>
            {state.mistakes.length > 0 && (
              <button
                className="secondary-button"
                onClick={() => workshop.start("mistakes")}
              >
                重練這天錯題（{state.mistakes.length}）
              </button>
            )}
          </div>
          <small className="daily-completion-note">
            每日錯題紀錄獨立保存在這天，不會改動原有錯題本。重做同組不是製作新題。
          </small>
        </section>
      ) : (
        <Exercise workshop={workshop} />
      )}
      <p className="daily-local-note">
        <CheckCircle2 size={14} aria-hidden="true" />
        此頁進度只存於這個瀏覽器及所選日期，沒有上傳或合併原有學習紀錄。
      </p>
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
      response: StaticPracticeResponse;
    };
export default function DailyPractice() {
  const [today, setToday] = useState(hongKongDate);
  const [request, setRequest] = useState({ date: today, revision: 0 });
  const [loadState, setLoadState] = useState<LoadState>({
    phase: "loading",
    date: today,
    revision: 0,
  });
  const [archive, setArchive] = useState<DailyPracticeResponse["archive"]>([]);
  useEffect(() => {
    const timer = window.setInterval(() => setToday(hongKongDate()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const { date, revision } = request;
    setLoadState({ phase: "loading", date, revision });
    void fetchDailyPractice(date, controller.signal)
      .then(response => {
        if (controller.signal.aborted) return;
        setLoadState({ phase: "loaded", date, revision, response });
        setArchive(
          [...new Map(response.archive.map(item => [item.date, item])).values()]
            .filter(item => item.date < hongKongDate())
            .sort((a, b) => b.date.localeCompare(a.date))
            .slice(0, 30)
        );
      })
      .catch(cause => {
        if (!controller.signal.aborted)
          setLoadState({
            phase: "error",
            date,
            revision,
            message:
              cause instanceof Error &&
              !["TypeError", "SyntaxError"].includes(cause.name)
                ? cause.message
                : "目前未能讀取每日題目。請確認網絡連線，再重新讀取。",
          });
      });
    return () => controller.abort();
  }, [request.date, request.revision]);
  const matches =
    loadState.date === request.date && loadState.revision === request.revision;
  const loading = !matches || loadState.phase === "loading";
  const response =
    matches && loadState.phase === "loaded" ? loadState.response : null;
  const error =
    matches && loadState.phase === "error" ? loadState.message : null;
  const selectDate = (date: string) => {
    if (isReadingDate(date) && date <= hongKongDate())
      setRequest(prev => ({ date, revision: prev.revision + 1 }));
  };
  const reload = () =>
    setRequest(prev => ({ ...prev, revision: prev.revision + 1 }));
  return (
    <div className="daily-practice-page">
      <header className="daily-hero">
        <div className="daily-hero-copy">
          <span className="daily-eyebrow">
            <Sparkles size={14} aria-hidden="true" />
            每天七句，一點新發現
          </span>
          <h1>每日7題</h1>
          <p>每天新製作七條重組句子，從暖身到挑戰，慢慢排出好句子。</p>
          <div className="daily-config-badges">
            <span className="basic">基本 2題</span>
            <span className="standard">進階 3題</span>
            <span className="challenge">挑戰 2題</span>
            <span className="daily-original">AI輔助原創</span>
          </div>
          <div className="daily-schedule-line">
            <Clock3 size={15} aria-hidden="true" />
            <span>
              香港時間 · <strong>09:35</strong>提前準備 · <strong>10:00</strong>目標（可能延遲）
            </span>
          </div>
        </div>
        <DailySchedule info={response?.staticInfo} />
      </header>
      <section className="daily-toolbar" aria-label="選擇每日七題日期">
        <div className="daily-date-controls">
          <button
            className={`daily-button ${request.date === today ? "is-current" : ""}`}
            onClick={() => {
              const date = hongKongDate();
              setToday(date);
              selectDate(date);
            }}
          >
            今天
          </button>
          <label className="daily-date-picker" htmlFor="daily-practice-date">
            <CalendarDays size={17} aria-hidden="true" />
            <span>練習日期</span>
            <input
              id="daily-practice-date"
              type="date"
              max={today}
              value={request.date}
              onChange={event => selectDate(event.target.value)}
            />
          </label>
        </div>
        <button className="daily-button" onClick={reload} disabled={loading}>
          <RefreshCw size={15} aria-hidden="true" />
          重新讀取
        </button>
        <p className="daily-toolbar-note">
          香港今天：<time dateTime={today}>{dateLabel(today)}</time> ·
          只讀取已保存的每日七題，不會即時生成題目。
        </p>
      </section>
      <details className="daily-archive">
        <summary>
          <span>
            <CalendarDays size={16} aria-hidden="true" />
            過往七題 <small>最近最多30天 · 唯讀題目存檔</small>
          </span>
          <ChevronDown size={17} aria-hidden="true" />
        </summary>
        <div className="daily-archive-list">
          {archive.length ? (
            archive.map(item => (
              <button
                key={item.date}
                className={`daily-archive-item ${item.date === request.date ? "is-selected" : ""}`}
                onClick={() => selectDate(item.date)}
                aria-pressed={item.date === request.date}
              >
                <time dateTime={item.date}>
                  {dateLabel(item.date)}
                  {item.date === today ? " · 今天" : " · 過往日期"}
                </time>
                <span className={item.status === "ready" ? "is-ready" : ""}>
                  {dailyStatusLabels[item.status]}
                </span>
              </button>
            ))
          ) : (
            <p>目前尚未讀取到過往日期。重新讀取只查看已有存檔。</p>
          )}
        </div>
      </details>
      {loading ? (
        <section
          className="daily-state-card"
          role="status"
          aria-live="polite"
          aria-busy="true"
        >
          <LoaderCircle
            size={26}
            className="daily-spinner"
            aria-hidden="true"
          />
          <h2>正在讀取 {dateLabel(request.date)} 的七題</h2>
          <p>正在取得這天完整的七條句子，請稍候。</p>
        </section>
      ) : error ? (
        <section className="daily-state-card is-error" role="alert">
          <AlertCircle size={27} aria-hidden="true" />
          <h2>暫時未能讀取每日題目</h2>
          <p>{error}</p>
          <button className="daily-button" onClick={reload}>
            <RefreshCw size={15} aria-hidden="true" />
            重新讀取
          </button>
        </section>
      ) : response?.practice.status === "ready" && response.practice.content ? (
        <DailyPracticeSet
          key={`${request.date}:${dailyQuestionIdentity(response.practice.content.questions)}`}
          date={request.date}
          questions={response.practice.content.questions}
          today={today}
        />
      ) : response ? (
        <DailyUnavailable practice={response.practice} today={today} />
      ) : null}
    </div>
  );
}
