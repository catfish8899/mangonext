import { useState } from "react";
import type { OllamaModel, OllamaStatus } from "../utils/ollama";
import type { CloudProvider } from "../utils/openai";
import type { TavilyConfig } from "../utils/tavily";
import type { ExaConfig } from "../utils/exa";
import type { FirecrawlConfig } from "../utils/firecrawl";
import type { MineruConfig } from "../utils/mineru";
import type { PlaywrightConfig } from "../utils/playwright";
import type { Persona } from "../App";
import { SETTINGS_MENU, type SettingsTab, type ThemeMode } from "./settings/types";
import ThemeSection from "./settings/ThemeSection";
import ModelsSection from "./settings/ModelsSection";
import CloudModelsSection from "./settings/CloudModelsSection";
import PersonasSection from "./settings/PersonasSection";
import McpSection from "./settings/McpSection";
import "./SettingsPanel.css";

/** 重新导出 ThemeMode 供外部使用 */
export type { ThemeMode } from "./settings/types";

interface SettingsPanelProps {
  theme: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
  onClose: () => void;
  /** 当前 Ollama 状态 */
  ollamaStatus: OllamaStatus;
  /** 已下载的 Ollama 模型列表 */
  ollamaModels: OllamaModel[];
  /** 刷新 Ollama 状态与模型列表 */
  onRefreshOllama: () => void;
  /** 角色设定列表 */
  personas: Persona[];
  /** 角色设定变更回调 */
  onPersonasChange: (personas: Persona[]) => void;
  /** 云端模型供应商列表 */
  cloudProviders: CloudProvider[];
  /** 云端模型供应商变更回调 */
  onCloudProvidersChange: (providers: CloudProvider[]) => void;
  /** Tavily MCP 配置 */
  tavilyConfig: TavilyConfig;
  /** Tavily 配置变更回调 */
  onTavilyConfigChange: (config: TavilyConfig) => void;
  /** Exa MCP 配置 */
  exaConfig: ExaConfig;
  /** Exa 配置变更回调 */
  onExaConfigChange: (config: ExaConfig) => void;
  /** Firecrawl MCP 配置 */
  firecrawlConfig: FirecrawlConfig;
  /** Firecrawl 配置变更回调 */
  onFirecrawlConfigChange: (config: FirecrawlConfig) => void;
  /** MinerU MCP 配置 */
  mineruConfig: MineruConfig;
  /** MinerU 配置变更回调 */
  onMineruConfigChange: (config: MineruConfig) => void;
  /** Playwright MCP 配置 */
  playwrightConfig: PlaywrightConfig;
  /** Playwright 配置变更回调 */
  onPlaywrightConfigChange: (config: PlaywrightConfig) => void;
}

/** 设置面板 —— 全屏覆盖，含侧边栏导航 */
export default function SettingsPanel({
  theme,
  onThemeChange,
  onClose,
  ollamaStatus,
  ollamaModels,
  onRefreshOllama,
  personas,
  onPersonasChange,
  cloudProviders,
  onCloudProvidersChange,
  tavilyConfig,
  onTavilyConfigChange,
  exaConfig,
  onExaConfigChange,
  firecrawlConfig,
  onFirecrawlConfigChange,
  mineruConfig,
  onMineruConfigChange,
  playwrightConfig,
  onPlaywrightConfigChange,
}: SettingsPanelProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>("theme");

  /** 当前标签页标题 */
  const tabTitle = SETTINGS_MENU.find((m) => m.id === activeTab)?.label ?? "";

  return (
    <div className="settings-overlay">
      <div className="settings-panel">
        {/* 设置侧边栏 */}
        <aside className="settings-sidebar">
          <div className="settings-sidebar__header">
            <span className="settings-sidebar__title">设置</span>
          </div>
          <nav className="settings-sidebar__nav">
            {SETTINGS_MENU.map((item) => (
              <div
                key={item.id}
                className={`settings-sidebar__item${activeTab === item.id ? " settings-sidebar__item--active" : ""}`}
                onClick={() => setActiveTab(item.id)}
              >
                <span className="settings-sidebar__item-icon">{item.icon}</span>
                <span className="settings-sidebar__item-label">{item.label}</span>
              </div>
            ))}
          </nav>
        </aside>

        {/* 设置内容区 */}
        <div className="settings-content">
          {/* 内容区顶栏 */}
          <header className="settings-content__header">
            <h2 className="settings-content__title">{tabTitle}</h2>
            <button className="settings-close-btn" onClick={onClose} title="关闭设置">
              ✕
            </button>
          </header>

          {/* 根据标签页渲染不同内容 */}
          <div className="settings-content__body">
            {activeTab === "theme" && (
              <ThemeSection theme={theme} onThemeChange={onThemeChange} />
            )}
            {activeTab === "models" && (
              <ModelsSection
                ollamaStatus={ollamaStatus}
                ollamaModels={ollamaModels}
                onRefresh={onRefreshOllama}
              />
            )}
            {activeTab === "cloud" && (
              <CloudModelsSection
                cloudProviders={cloudProviders}
                onCloudProvidersChange={onCloudProvidersChange}
              />
            )}
            {activeTab === "personas" && (
              <PersonasSection
                personas={personas}
                onPersonasChange={onPersonasChange}
              />
            )}
            {activeTab === "mcp" && (
              <McpSection
                tavilyConfig={tavilyConfig}
                onTavilyConfigChange={onTavilyConfigChange}
                exaConfig={exaConfig}
                onExaConfigChange={onExaConfigChange}
                firecrawlConfig={firecrawlConfig}
                onFirecrawlConfigChange={onFirecrawlConfigChange}
                mineruConfig={mineruConfig}
                onMineruConfigChange={onMineruConfigChange}
                playwrightConfig={playwrightConfig}
                onPlaywrightConfigChange={onPlaywrightConfigChange}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
