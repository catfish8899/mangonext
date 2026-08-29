import { THEME_OPTIONS, type ThemeMode } from "./types";
import "./settings-theme.css";

/* ===== 主题设置区域 ===== */
export default function ThemeSection({ theme, onThemeChange }: { theme: ThemeMode; onThemeChange: (m: ThemeMode) => void }) {
  return (
    <>
      <p className="settings-section-desc">选择应用的外观主题，更改将立即生效。</p>
      <div className="theme-options">
        {THEME_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            className={`theme-card${theme === opt.value ? " theme-card--active" : ""}`}
            onClick={() => onThemeChange(opt.value)}
          >
            <span className="theme-card__icon">{opt.icon}</span>
            <span className="theme-card__label">{opt.label}</span>
            <span className="theme-card__desc">{opt.desc}</span>
            {theme === opt.value && <span className="theme-card__check">✓</span>}
          </button>
        ))}
      </div>
    </>
  );
}
