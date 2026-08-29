/** 设置面板共享类型与常量 */

/** 主题模式类型 */
export type ThemeMode = "light" | "dark" | "system";

/** 设置侧边栏菜单项 */
export const SETTINGS_MENU = [
  { id: "theme", label: "主题", icon: "🎨" },
  { id: "models", label: "Ollama模型", icon: "🦙" },
  { id: "cloud", label: "云端模型", icon: "☁️" },
  { id: "personas", label: "角色", icon: "🎭" },
  { id: "mcp", label: "MCP 工具", icon: "🔧" },
] as const;

export type SettingsTab = (typeof SETTINGS_MENU)[number]["id"];

/** 主题选项配置 */
export const THEME_OPTIONS: { value: ThemeMode; label: string; desc: string; icon: string }[] = [
  { value: "light", label: "浅色", desc: "始终使用浅色模式", icon: "☀️" },
  { value: "dark", label: "深色", desc: "始终使用深色模式", icon: "🌙" },
  { value: "system", label: "跟随系统", desc: "自动匹配系统主题", icon: "💻" },
];
