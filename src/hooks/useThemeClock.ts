import { useState, useEffect } from "react";
import { type ThemeMode } from "../components/SettingsPanel";

/**
 * 主题管理 + 顶栏时钟 Hook
 * - 管理主题模式（浅色/深色/跟随系统）
 * - 维护 12 小时制时钟显示
 * - 主题变更时同步 document data-theme 属性
 */
export function useThemeClock() {
  const [theme, setTheme] = useState<ThemeMode>("system");
  const [showSettings, setShowSettings] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [clockTime, setClockTime] = useState("");

  /* 顶栏时钟：每秒更新 */
  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      let h = now.getHours();
      const m = now.getMinutes().toString().padStart(2, "0");
      const period = h >= 12 ? "下午" : "上午";
      h = h % 12 || 12; // 12小时制，0点显示为12
      setClockTime(`${period} ${h}:${m}`);
    };
    updateTime();
    const timer = setInterval(updateTime, 1000);
    return () => clearInterval(timer);
  }, []);

  /** 切换主题：更新 document 的 data-theme 属性 */
  const handleThemeChange = (mode: ThemeMode) => {
    setTheme(mode);
    document.documentElement.setAttribute("data-theme", mode);
  };

  return {
    theme,
    setTheme,
    showSettings,
    setShowSettings,
    sidebarCollapsed,
    setSidebarCollapsed,
    clockTime,
    handleThemeChange,
  };
}
