import { useState } from "react";
import { Link } from "wouter";
import {
  ArrowRight,
  BookOpen,
  ChevronRight,
  Flame,
  Layers3,
  Lightbulb,
  NotebookPen,
  Sparkles,
  Target,
} from "lucide-react";
import { questions, type Level } from "../data/questions";
import type { Workshop } from "../hooks/useWorkshop";
import { levelInfo, localDate, type Mode } from "../lib/learning";
import Exercise from "../components/Exercise";

export default function Home({ workshop }: { workshop: Workshop }) {
  const [count, setCount] = useState(10);
  const { state } = workshop;
  const today = state.attempts.filter(
    a => localDate(a.date) === localDate(new Date().toISOString())
  );
  const accuracy = state.attempts.length
    ? Math.round(
        (state.attempts.filter(a => a.correct).length / state.attempts.length) *
          100
      )
    : null;
  const mode = state.session.mode;
  function selectMode(selected: Mode) {
    workshop.start(selected, count);
  }
  return (
    <>
      <section className="welcome-banner">
        <div className="welcome-copy">
          <div className="welcome-tag">
            <span />
            小五・中文重組句子
          </div>
          <h1>
            把詞語排好，
            <br />
            讓句子更有意思<span>。</span>
          </h1>
          <p>每天一點點練習，寫出通順又完整的句子。</p>
          <div className="hero-caption">
            <Sparkles size={15} />
            動動腦，把每一句變成你的拿手好句。
          </div>
        </div>
        <img
          className="hero-art"
          src="/assets/hero.webp"
          alt="紙飛機、筆記本與鉛筆的紙藝插畫"
        />
      </section>
      <div className="daily-stats">
        <div className="stat-item">
          <span className="stat-icon green">
            <BookOpen size={21} />
          </span>
          <div>
            <span className="stat-label">今日已練習</span>
            <strong>
              {today.length}
              <small> 題</small>
            </strong>
          </div>
          <span className="stat-side">一點點，累積進步</span>
        </div>
        <div className="stat-item">
          <span className="stat-icon orange">
            <Target size={21} />
          </span>
          <div>
            <span className="stat-label">首次答對率</span>
            <strong>
              {accuracy === null ? "—" : accuracy}
              <small>{accuracy === null ? "" : "%"}</small>
            </strong>
          </div>
        </div>
        <Link href="/mistakes" className="stat-item">
          <span className="stat-icon purple">
            <NotebookPen size={21} />
          </span>
          <div>
            <span className="stat-label">待重練錯題</span>
            <strong>
              {state.mistakes.length}
              <small> 題</small>
            </strong>
          </div>
          <ChevronRight className="stat-arrow" size={17} />
        </Link>
      </div>
      <section className="practice-section">
        <div className="section-heading">
          <div>
            <span className="section-kicker">每日語感練習</span>
            <h2>今天，也來排一句</h2>
          </div>
          <label className="round-selector">
            每回合{" "}
            <select
              value={count}
              onChange={e => setCount(Number(e.target.value))}
              aria-label="新回合題數"
            >
              <option value={5}>5 題</option>
              <option value={10}>10 題</option>
              <option value={48}>全部</option>
            </select>
          </label>
        </div>
        <div className="level-tabs" role="group" aria-label="選擇練習難度">
          {(["basic", "standard", "challenge"] as Level[]).map(
            (level, index) => (
              <button
                key={level}
                className={`level-tab ${mode === level ? "active" : ""}`}
                aria-pressed={mode === level}
                onClick={() => selectMode(level)}
              >
                <span className={`level-tab-icon ${levelInfo[level].color}`}>
                  {index === 0 ? (
                    <BookOpen size={18} />
                  ) : index === 1 ? (
                    <Layers3 size={18} />
                  ) : (
                    <Sparkles size={18} />
                  )}
                </span>
                <div>
                  <strong>{levelInfo[level].label}</strong>
                  <small>{levelInfo[level].subtitle}</small>
                </div>
                <span className="tab-count">
                  {questions.filter(q => q.level === level).length} 題
                </span>
                {mode === level && <span className="tab-check">✓</span>}
              </button>
            )
          )}
        </div>
        <div className="practice-workspace">
          <Exercise workshop={workshop} />
          <aside className="practice-aside">
            <article className="tip-card">
              <span className="tip-icon">
                <Lightbulb size={22} />
              </span>
              <span className="eyebrow">句子小貼士</span>
              <h3>
                先找「誰」，
                <br />
                再看「做甚麼」
              </h3>
              <p>找到句子的主語和動作，其他詞組就更容易放到合適的位置。</p>
              <div className="tip-example">
                <span>誰？</span>
                <ArrowRight size={13} />
                <span>做甚麼？</span>
              </div>
              <Link href="/guide">
                看看更多小技巧 <ArrowRight size={14} />
              </Link>
            </article>
            <article className="daily-goal">
              <div>
                <span className="goal-icon">
                  <Flame size={19} />
                </span>
                <strong>今天的小目標</strong>
              </div>
              <p>練習 10 題，讓語感慢慢成長。</p>
              <div
                className="goal-segments"
                aria-label={`今日目標已完成 ${Math.min(today.length, 10)} / 10 題`}
              >
                {Array.from({ length: 10 }, (_, i) => (
                  <span key={i} className={i < today.length ? "filled" : ""} />
                ))}
              </div>
              <span className="goal-count">
                {Math.min(today.length, 10)} / 10 題
                {today.length >= 10 ? " · 達成了！" : " · 不用急，慢慢來"}
              </span>
            </article>
            <button
              className={`mixed-button ${mode === "mixed" ? "selected" : ""}`}
              onClick={() => selectMode("mixed")}
            >
              <Layers3 size={18} />
              <div>
                <strong>綜合練習</strong>
                <span>混合三個難度，試試你的實力</span>
              </div>
              <ArrowRight size={17} />
            </button>
          </aside>
        </div>
        <p className="practice-note">
          切換難度或開始綜合練習會開啟新回合；已完成的答題紀錄仍會保留。
        </p>
      </section>
    </>
  );
}
