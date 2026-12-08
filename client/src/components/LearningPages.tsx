import { useState } from "react";
import { Link } from "wouter";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Leaf,
  Lightbulb,
  NotebookPen,
  Target,
} from "lucide-react";
import { questions } from "../data/questions";
import type { Workshop } from "../hooks/useWorkshop";
import { levelInfo, localDate, reference } from "../lib/learning";

export function MistakesPage({ workshop }: { workshop: Workshop }) {
  const [open, setOpen] = useState<string | null>(null);
  const qs = questions.filter(q => workshop.state.mistakes.includes(q.id));
  return (
    <div className="secondary-page">
      <div className="page-intro">
        <span className="eyebrow">每一次再試，都在進步</span>
        <h1>我的錯題本</h1>
        <p>把還不熟悉的句子再練一遍。自己答對後，題目便會從錯題本移除。</p>
      </div>
      {qs.length > 0 ? (
        <>
          <div className="section-heading">
            <h2>
              待掌握的句子 <span className="count-pill">{qs.length}</span>
            </h2>
            <Link
              href="/"
              className="primary-button"
              onClick={() => workshop.start("mistakes", qs.length)}
            >
              開始錯題重練 <ArrowRight size={16} />
            </Link>
          </div>
          <div className="mistake-list">
            {qs.map(q => (
              <article className="mistake-item" key={q.id}>
                <div className="mistake-main">
                  <span className={`level-badge ${levelInfo[q.level].color}`}>
                    {levelInfo[q.level].label}
                  </span>
                  <strong>{q.topic}</strong>
                  <button
                    className="text-button"
                    onClick={() => setOpen(open === q.id ? null : q.id)}
                    aria-expanded={open === q.id}
                  >
                    {open === q.id ? "收起答案" : "看參考答案"}
                    {open === q.id ? (
                      <ChevronUp size={16} />
                    ) : (
                      <ChevronDown size={16} />
                    )}
                  </button>
                </div>
                <p className="mistake-tokens">
                  {q.tokens
                    .filter(t => !/^[，。？！、；：]$/.test(t))
                    .slice()
                    .reverse()
                    .join(" ／ ")}
                </p>
                {open === q.id && (
                  <div className="mistake-answer">
                    <strong>{reference(q)}</strong>
                    <p>{q.explanation}</p>
                  </div>
                )}
              </article>
            ))}
          </div>
        </>
      ) : (
        <div className="empty-state">
          <div className="empty-icon">
            <CheckCircle2 size={36} />
          </div>
          <h2>目前沒有待重練的錯題</h2>
          <p>答錯或查看答案的題目，會自動收藏在這裡。</p>
          <Link href="/" className="primary-button">
            回到練習工房 <ArrowRight size={16} />
          </Link>
        </div>
      )}
    </div>
  );
}
export function ProgressPage({ workshop }: { workshop: Workshop }) {
  const { state } = workshop;
  const correct = state.attempts.filter(a => a.correct).length;
  const accuracy = state.attempts.length
    ? Math.round((correct / state.attempts.length) * 100)
    : 0;
  const recent = [...state.attempts].reverse().slice(0, 30);
  return (
    <div className="secondary-page">
      <div className="page-intro">
        <span className="eyebrow">看見自己的小小累積</span>
        <h1>學習紀錄</h1>
        <p>每題在每回合的首次提交計算一次。重試不會重複增加答題數。</p>
      </div>
      <div className="progress-summary">
        <div>
          <NotebookPen />
          <strong>{state.attempts.length}</strong>
          <span>累積答題次數</span>
        </div>
        <div>
          <Target />
          <strong>
            {accuracy}
            <small>%</small>
          </strong>
          <span>首次提交答對率</span>
        </div>
        <div>
          <Leaf />
          <strong>
            {state.mastered.length}
            <small> / {questions.length}</small>
          </strong>
          <span>已掌握的不同題目</span>
        </div>
      </div>
      <section className="learning-levels">
        <h2>各級掌握進度</h2>
        {(["basic", "standard", "challenge"] as const).map(level => {
          const total = questions.filter(q => q.level === level).length;
          const count = questions.filter(
            q => q.level === level && state.mastered.includes(q.id)
          ).length;
          return (
            <div className="level-progress-row" key={level}>
              <div>
                <strong>{levelInfo[level].label}</strong>
                <span>
                  {count} / {total} 題
                </span>
              </div>
              <div className="round-progress">
                <span style={{ width: `${(count / total) * 100}%` }} />
              </div>
            </div>
          );
        })}
      </section>
      <section className="history-card">
        <div className="section-heading">
          <h2>最近的練習</h2>
          <span>最多顯示 30 次紀錄</span>
        </div>
        {recent.length ? (
          recent.map((a, index) => {
            const q = questions.find(q => q.id === a.id)!;
            return (
              <div className="history-row" key={`${a.date}-${index}`}>
                <div
                  className={`history-result ${a.correct ? "pass" : "retry"}`}
                >
                  {a.correct ? (
                    <CheckCircle2 size={18} />
                  ) : (
                    <NotebookPen size={18} />
                  )}
                </div>
                <div className="history-detail">
                  <strong>{a.topic ?? q.topic}</strong>
                  <span>
                    {levelInfo[q.level].label} ·{" "}
                    {q.level === "standard" && (a.contentVersion ?? 1) < 2
                      ? "舊版 · "
                      : ""}
                    {new Date(a.date).toLocaleString("zh-HK", {
                      month: "numeric",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
                <span className={a.correct ? "pass-label" : "retry-label"}>
                  {a.correct
                    ? a.assisted
                      ? "提示後答對"
                      : "首次答對"
                    : "首次未答對"}
                </span>
              </div>
            );
          })
        ) : (
          <p className="empty-history">
            還沒有答題紀錄。完成第一題，就能看見你的進步。
          </p>
        )}
      </section>
      <p className="privacy-note">
        紀錄只保存在目前的瀏覽器，清除網站資料或換裝置後不會自動保留。
      </p>
    </div>
  );
}
export function GuidePage() {
  return (
    <div className="secondary-page">
      <div className="page-intro">
        <span className="eyebrow">先找線索，再排句子</span>
        <h1>重組句子小指南</h1>
        <p>不用急著猜答案。先讀完所有詞組，再看看它們之間的關係。</p>
      </div>
      <div className="guide-grid">
        <article className="guide-card">
          <span className="guide-number">01</span>
          <BookOpen />
          <h2>找出「誰做甚麼」</h2>
          <p>先找主語，再找動作及對象。例如「同學們／整理／課室」。</p>
          <div className="guide-example">
            同學們 <ArrowRight size={14} /> 整理 <ArrowRight size={14} /> 課室
          </div>
        </article>
        <article className="guide-card">
          <span className="guide-number">02</span>
          <Target />
          <h2>留意時間和地點</h2>
          <p>
            時間可放在句首或主語後；表示動作發生地點的「在……」通常放在動作前。
          </p>
          <div className="guide-example">放學後，我在操場練習跑步。</div>
        </article>
        <article className="guide-card">
          <span className="guide-number">03</span>
          <Lightbulb />
          <h2>把關聯詞配成一對</h2>
          <p>
            「因為……所以……」表示因果；「雖然……但是……」表示轉折。先判斷兩個分句的關係。
          </p>
          <div className="guide-example">雖然下雨，但是我們沒有遲到。</div>
        </article>
        <article className="guide-card">
          <span className="guide-number">04</span>
          <CheckCircle2 />
          <h2>最後讀一遍，檢查標點</h2>
          <p>
            修飾詞要放在合適的詞語前。句子完成後，讀一遍是否自然，並檢查逗號和句末標點。
          </p>
          <div className="guide-example">表示疑問用「？」；陳述句用「。」</div>
        </article>
      </div>
      <section className="help-card">
        <h2>怎樣使用句子小工房？</h2>
        <p>
          點選待選詞組，組合你的句子。點選已選詞組可移除；使用詞卡下的小箭頭可調整位置。使用「重排」可清空作答，「給我提示」會提供句式線索。
        </p>
        <p>
          每回合預設 10
          題。可以切換基礎、進階和挑戰，或開始綜合練習。答錯後可以繼續修改；查看參考答案則會將題目留在錯題本，方便日後獨立重練。
        </p>
        <h3>進階練習：加強版</h3>
        <p>
          進階題目以較細的詞組練習多層修飾、把字與被字結構、先後動作及複合語序。先找出句子主幹，再把描述人物、事物或動作的詞組接好，最後安排分句與標點。每題解說會指出組句步驟及容易混淆的位置。
        </p>
        <p>
          題庫升級後，舊作答紀錄仍會保留並標示為「舊版」，但新版進階的掌握狀態和錯題重新計算。涉及舊進階題目的回合會重新開始，避免舊詞卡位置套用到新句子。
        </p>
        <h3>句子一定只有一種答案嗎？</h3>
        <p>
          不一定。本 App 支援題庫已收錄的合理語序，但不是 AI
          自由判卷。有些未收錄但通順的排序可能未獲識別，請和家長或老師一起對照參考答案，不要只因系統未接受就認定語法錯誤。
        </p>
        <h3>關於題庫與紀錄</h3>
        <p>
          本題庫為原創練習，參考香港小五常見的重組句子題型，並非學校指定試卷。難度是本
          App 的練習分級。練習紀錄保存在本機，毋須登入，但不會跨裝置同步。
        </p>
      </section>
    </div>
  );
}
