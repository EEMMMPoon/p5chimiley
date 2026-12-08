import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Lightbulb,
  RotateCcw,
  Sparkles,
  Trophy,
  Undo2,
} from "lucide-react";
import type { Workshop } from "../hooks/useWorkshop";
import { levelInfo, reference } from "../lib/learning";

export default function Exercise({ workshop }: { workshop: Workshop }) {
  const {
    state,
    question: q,
    add,
    remove,
    move,
    undo,
    clear,
    check,
    reveal,
    next,
    hint,
    start,
  } = workshop;
  const s = state.session;
  if (s.completed || !q)
    return (
      <section className="exercise-card completion">
        <div className="completion-icon">
          <Trophy size={38} />
        </div>
        <span className="eyebrow">一小步，也是一大進步</span>
        <h2>{s.queue.length ? "這一回合完成了！" : "錯題都掌握了！"}</h2>
        <p>
          {s.queue.length
            ? `共完成 ${s.queue.length} 題，首次提交答對 ${s.firstCorrect} 題。`
            : "繼續練習新句式，讓你的中文更上一層樓。"}
        </p>
        <div className="completion-actions">
          <button
            className="primary-button"
            onClick={() => start(s.mode === "mistakes" ? "mixed" : s.mode)}
          >
            再練一回合 <ArrowRight size={17} />
          </button>
          {state.mistakes.length > 0 && (
            <button
              className="secondary-button"
              onClick={() => start("mistakes")}
            >
              重練錯題（{state.mistakes.length}）
            </button>
          )}
        </div>
      </section>
    );
  const locked = s.feedback === "correct" || s.feedback === "revealed";
  const complete = s.selected.length === q.tokens.length;
  const pct = ((s.index + (locked ? 1 : 0)) / s.queue.length) * 100;
  return (
    <section className="exercise-card" aria-label="重組句子練習">
      <div className="exercise-top">
        <div className={`level-badge ${levelInfo[q.level].color}`}>
          <span />
          {levelInfo[q.level].label}
        </div>
        <span className="question-counter">
          第 <strong>{String(s.index + 1).padStart(2, "0")}</strong> 題{" "}
          <span>/ {String(s.queue.length).padStart(2, "0")}</span>
        </span>
      </div>
      <div
        className="round-progress"
        role="progressbar"
        aria-label="回合進度"
        aria-valuenow={Math.round(pct)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <span style={{ width: `${pct}%` }} />
      </div>
      <div className="question-heading">
        <h2>把詞組排成通順的句子</h2>
        <span>{q.topic}</span>
      </div>
      <p className="question-instruction">
        依次點選下方詞組，別忘了加上標點符號。
      </p>
      <div className="token-label">
        <span>待選詞組</span>
        <small>{q.tokens.length - s.selected.length} 個待選</small>
      </div>
      <div className="token-pool" aria-label="待選詞組">
        {s.pool.map(id => (
          <button
            key={id}
            type="button"
            className={`word-token ${s.selected.includes(id) ? "used" : ""} ${/^[，。？！、；：]$/.test(q.tokens[id]) ? "punctuation" : ""}`}
            disabled={s.selected.includes(id) || locked}
            onClick={() => add(id)}
            aria-label={`選取詞組：${q.tokens[id]}`}
          >
            {q.tokens[id]}
            {s.selected.includes(id) && <Check size={12} />}
          </button>
        ))}
      </div>
      <div className="token-label answer-label">
        <span>你的句子</span>
        <small>點選可移除，箭頭可調整位置</small>
      </div>
      <div
        className={`answer-board ${s.feedback === "wrong" ? "is-wrong" : ""} ${s.feedback === "correct" ? "is-correct" : ""}`}
        aria-label="你的句子"
      >
        {s.selected.length === 0 ? (
          <div className="answer-placeholder">
            <span className="placeholder-plus">＋</span>
            <p>點選上方詞組，開始組合你的句子吧</p>
          </div>
        ) : (
          <div className="selected-tokens">
            {s.selected.map((id, index) => (
              <div className="selected-token" key={id}>
                <button
                  className="selected-word"
                  disabled={locked}
                  onClick={() => remove(id)}
                  aria-label={`移除詞組：${q.tokens[id]}`}
                >
                  {q.tokens[id]}
                </button>
                {!locked && (
                  <div className="token-controls">
                    <button
                      disabled={index === 0}
                      onClick={() => move(index, -1)}
                      aria-label={`將${q.tokens[id]}左移`}
                    >
                      <ChevronLeft size={12} />
                    </button>
                    <span>{index + 1}</span>
                    <button
                      disabled={index === s.selected.length - 1}
                      onClick={() => move(index, 1)}
                      aria-label={`將${q.tokens[id]}右移`}
                    >
                      <ChevronRight size={12} />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
      {s.selected.length > 0 && (
        <p className="sentence-preview">
          {s.selected.map(id => q.tokens[id]).join("")}
        </p>
      )}
      <div aria-live="polite">
        {s.hinted && !locked && (
          <div className="feedback hint-feedback">
            <Lightbulb size={19} />
            <div>
              <strong>給你一點提示</strong>
              <p>{q.hint}</p>
            </div>
          </div>
        )}
        {s.feedback === "wrong" && (
          <div className="feedback wrong-feedback">
            <RotateCcw size={19} />
            <div>
              <strong>再想一想，你可以的！</strong>
              <p>
                這個排序與已收錄的通順語序不同。檢查詞組位置和標點，再試一次。
              </p>
              <button className="text-button" onClick={reveal}>
                查看參考答案及解說 <ArrowRight size={14} />
              </button>
            </div>
          </div>
        )}
        {locked && (
          <div
            className={`feedback ${s.feedback === "correct" ? "correct-feedback" : "hint-feedback"}`}
          >
            <CheckCircle2 size={21} />
            <div>
              <strong>
                {s.feedback === "correct"
                  ? "答對了！句子很通順。"
                  : "一起看看參考答案"}
              </strong>
              <p className="reference-answer">{reference(q)}</p>
              <p>{q.explanation}</p>
              {s.feedback === "revealed" && (
                <small>這題已加入錯題本，稍後再自己練一次吧。</small>
              )}
            </div>
          </div>
        )}
      </div>
      <div className="exercise-actions">
        <div className="helper-actions">
          <button
            className="helper-button"
            onClick={hint}
            disabled={s.hinted || locked}
          >
            <Lightbulb size={17} />
            {s.hinted ? "已顯示提示" : "給我提示"}
          </button>
          <button
            className="icon-button"
            onClick={undo}
            disabled={!s.selected.length || locked}
            aria-label="撤回最後一個詞組"
            title="撤回"
          >
            <Undo2 size={18} />
          </button>
          <button
            className="helper-button reset-button"
            onClick={clear}
            disabled={!s.selected.length || locked}
          >
            <RotateCcw size={16} />
            重排
          </button>
        </div>
        {locked ? (
          <button className="primary-button" onClick={next}>
            {s.index + 1 === s.queue.length ? "查看本回合成果" : "下一題"}{" "}
            <ArrowRight size={17} />
          </button>
        ) : (
          <button
            className="primary-button"
            onClick={check}
            disabled={!complete}
          >
            <Check size={17} />
            檢查答案
          </button>
        )}
      </div>
      <div className="exercise-footnote">
        <Sparkles size={13} />
        <span>慢慢想，排好一句就是一次進步。</span>
      </div>
    </section>
  );
}
