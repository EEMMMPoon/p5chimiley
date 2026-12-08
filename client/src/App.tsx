import { useState } from "react";
import { Link, Route, Switch, useLocation } from "wouter";
import {
  BookOpen,
  ChevronRight,
  CircleHelp,
  Clock3,
  Leaf,
  Menu,
  NotebookPen,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import ErrorBoundary from "./components/ErrorBoundary";
import NotFound from "./pages/NotFound";
import Home from "./pages/Home";
import DailyReading from "./pages/DailyReading";
import DailyPractice from "./pages/DailyPractice";
import {
  GuidePage,
  MistakesPage,
  ProgressPage,
} from "./components/LearningPages";
import { useWorkshop } from "./hooks/useWorkshop";
import { questions } from "./data/questions";

const navItems = [
  { path: "/", label: "練習工房", icon: BookOpen },
  { path: "/daily", label: "每日7題", icon: Sparkles },
  { path: "/reading", label: "每日閱讀", icon: BookOpen },
  { path: "/mistakes", label: "我的錯題本", icon: NotebookPen },
  { path: "/progress", label: "學習紀錄", icon: Leaf },
  { path: "/guide", label: "學習指南", icon: CircleHelp },
];
function WorkshopApp() {
  const workshop = useWorkshop();
  const [location] = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const active = navItems.find(n => n.path === location);
  const mastered = workshop.state.mastered.length;
  return (
    <div className="app-shell">
      <aside className={`sidebar ${menuOpen ? "menu-open" : ""}`}>
        <Link href="/" className="brand" onClick={() => setMenuOpen(false)}>
          <img src="/favicon.svg" alt="" />
          <div>
            <strong>句子小工房</strong>
            <span>一詞一句，慢慢進步</span>
          </div>
        </Link>
        <button
          className="mobile-close icon-button"
          onClick={() => setMenuOpen(false)}
          aria-label="關閉選單"
        >
          <X size={22} />
        </button>
        <div className="sidebar-grade">
          <span>P5</span>
          <div>
            <strong>小學五年級</strong>
            <small>中國語文・重組句子</small>
          </div>
        </div>
        <span className="nav-caption">我的學習天地</span>
        <nav>
          {navItems.map(({ path, label, icon: Icon }) => (
            <Link
              key={path}
              href={path}
              className={`nav-link ${location === path ? "active" : ""}`}
              aria-current={location === path ? "page" : undefined}
              onClick={() => setMenuOpen(false)}
            >
              <Icon size={19} />
              <span>{label}</span>
              {path === "/mistakes" && workshop.state.mistakes.length > 0 && (
                <span className="nav-count">
                  {workshop.state.mistakes.length}
                </span>
              )}
              {location === path && (
                <ChevronRight className="nav-chevron" size={15} />
              )}
            </Link>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="reading-nav-note">
            <Clock3 size={14} />
            <span>每日10時目標 · 香港時間</span>
          </div>
          <div className="growth-card">
            <div className="growth-leaf">
              <Leaf size={26} />
            </div>
            <strong>你的語感，正在成長</strong>
            <p>
              不用一次做到完美，
              <br />
              每一次練習都算數。
            </p>
            <div className="growth-progress">
              <span
                style={{ width: `${(mastered / questions.length) * 100}%` }}
              />
            </div>
            <span className="growth-count">
              已掌握 {mastered} / {questions.length} 題
            </span>
          </div>
          <div className="local-status">
            <span />
            <ShieldCheck size={14} />
            {workshop.storageAvailable
              ? "學習紀錄自動儲存於本機"
              : "目前無法保存學習紀錄"}
          </div>
          <span className="sidebar-copyright">句子小工房 · 小五中文練習</span>
        </div>
      </aside>
      {menuOpen && (
        <button
          className="menu-overlay"
          onClick={() => setMenuOpen(false)}
          aria-label="關閉導覽選單"
        />
      )}
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="mobile-menu icon-button"
              onClick={() => setMenuOpen(true)}
              aria-label="開啟選單"
            >
              <Menu size={22} />
            </button>
            <span>我的學習天地</span>
            <ChevronRight size={13} />
            <strong>{active?.label || "句子小工房"}</strong>
          </div>
          <div className="topbar-right">
            <span className="language-chip">繁體中文</span>
            <span className="learner-avatar">
              <Sparkles size={19} />
            </span>
          </div>
        </header>
        <main className="main-content">
          {!workshop.storageAvailable && (
            <div className="storage-warning" role="alert">
              這個瀏覽器目前無法保存資料。你仍可練習，但關閉或重新整理後紀錄可能遺失。
            </div>
          )}
          <Switch>
            <Route path="/">
              <Home workshop={workshop} />
            </Route>
            <Route path="/daily">
              <DailyPractice />
            </Route>
            <Route path="/reading">
              <DailyReading />
            </Route>
            <Route path="/mistakes">
              <MistakesPage workshop={workshop} />
            </Route>
            <Route path="/progress">
              <ProgressPage workshop={workshop} />
            </Route>
            <Route path="/guide">
              <GuidePage />
            </Route>
            <Route component={NotFound} />
          </Switch>
          <footer className="main-footer">
            <span>把每一個詞，放在剛剛好的位置。</span>
            <span>
              <ShieldCheck size={13} />
              毋須登入 · 本機保存
            </span>
          </footer>
        </main>
      </div>
    </div>
  );
}
export default function App() {
  return (
    <ErrorBoundary>
      <WorkshopApp />
    </ErrorBoundary>
  );
}
