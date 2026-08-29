import { useState, useEffect } from "react";
import Sidebar from "./components/Sidebar";
import SettingsPanel, { type ThemeMode } from "./components/SettingsPanel";
import ChatInput from "./components/ChatInput";
import MessageArea from "./components/MessageArea";
import AgentCanvas from "./components/AgentCanvas";
import { useThemeClock } from "./hooks/useThemeClock";
import { useOllama } from "./hooks/useOllama";
import { useMcpTools } from "./hooks/useMcpTools";
import { useConversations } from "./hooks/useConversations";
import { useChatSend } from "./hooks/useChatSend";
import { type CloudProvider } from "./utils/openai";
import { type TavilyConfig } from "./utils/tavily";
import { type ExaConfig } from "./utils/exa";
import { type FirecrawlConfig } from "./utils/firecrawl";
import { type MineruConfig } from "./utils/mineru";
import { type PlaywrightConfig } from "./utils/playwright";
import {
  loadConversationFull,
  listConversations,
  saveAppSettings,
  loadAppSettings,
  savePersonas as persistSavePersonas,
  loadPersonas as persistLoadPersonas,
  saveCloudProviders as persistSaveCloudProviders,
  loadCloudProviders as persistLoadCloudProviders,
  saveMcpSettings,
  loadMcpSettings,
} from "./utils/persistence";
import { type Persona, type Conversation } from "./types";
import "./App.css";

/* 向后兼容：其他组件仍可从 App 导入 Persona 类型 */
export type { Persona } from "./types";

function App() {
  /* ===== 各功能域 Hook ===== */
  const {
    theme, setTheme, showSettings, setShowSettings,
    sidebarCollapsed, setSidebarCollapsed, clockTime, handleThemeChange,
  } = useThemeClock();

  const {
    ollamaStatus, ollamaModels, selectedModels, setSelectedModels,
    refreshOllama, cloudProvidersRef, persistedChatInputRef,
  } = useOllama();

  const mcp = useMcpTools();

  /* ===== 持久化加载状态 ===== */
  const [dataLoaded, setDataLoaded] = useState(false);

  const conv = useConversations(dataLoaded);

  /* ===== 角色设定 & 云端供应商状态 ===== */
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [selectedPersonas, setSelectedPersonas] = useState<string[]>([""]);
  const [cloudProviders, setCloudProviders] = useState<CloudProvider[]>([]);

  /* ===== 聊天发送逻辑 ===== */
  const { handleSend } = useChatSend({
    activeId: conv.activeId,
    setActiveId: conv.setActiveId,
    conversations: conv.conversations,
    setConversations: conv.setConversations,
    updateMessages: conv.updateMessages,
    setIsTyping: conv.setIsTyping,
    personas,
    cloudProviders,
    tavilyConfig: mcp.tavilyConfig,
    exaConfig: mcp.exaConfig,
    firecrawlConfig: mcp.firecrawlConfig,
    mineruConfig: mcp.mineruConfig,
    playwrightConfig: mcp.playwrightConfig,
    savedAssetsRef: conv.savedAssetsRef,
  });

  /* ===== 全局禁止浏览器默认拖拽行为 ===== */
  useEffect(() => {
    const prevent = (e: globalThis.DragEvent) => e.preventDefault();
    window.addEventListener("dragover", prevent);
    window.addEventListener("drop", prevent);
    return () => {
      window.removeEventListener("dragover", prevent);
      window.removeEventListener("drop", prevent);
    };
  }, []);

  /* ===== 启动时从磁盘加载所有持久化数据 ===== */
  useEffect(() => {
    (async () => {
      // 加载全局设置（主题 + 聊天框选择状态）
      const settings = await loadAppSettings();
      if (settings?.theme) {
        const t = settings.theme as ThemeMode;
        setTheme(t);
        document.documentElement.setAttribute("data-theme", t);
      }
      if (settings?.chatInputState) {
        const cis = settings.chatInputState as Record<string, unknown>;
        persistedChatInputRef.current = {
          selectedModels: (cis.selectedModels as string[]) ?? [""],
          selectedPersonas: (cis.selectedPersonas as string[]) ?? [""],
          tavilySlotActive: (cis.tavilySlotActive as boolean[]) ?? [false],
          exaSlotActive: (cis.exaSlotActive as boolean[]) ?? [false],
          firecrawlSlotActive: (cis.firecrawlSlotActive as boolean[]) ?? [false],
          mineruSlotActive: (cis.mineruSlotActive as boolean[]) ?? [false],
          playwrightSlotActive: (cis.playwrightSlotActive as boolean[]) ?? [false],
        };
      }

      // 加载角色设定
      const loadedPersonas = await persistLoadPersonas();
      if (loadedPersonas && Array.isArray(loadedPersonas)) {
        setPersonas(loadedPersonas as Persona[]);
      }

      // 加载云端模型供应商
      const loadedProviders = await persistLoadCloudProviders();
      if (loadedProviders && Array.isArray(loadedProviders)) {
        setCloudProviders(loadedProviders as CloudProvider[]);
        cloudProvidersRef.current = loadedProviders as CloudProvider[];
      }

      // 加载 MCP 工具配置
      const mcpData = await loadMcpSettings();
      if (mcpData?.tavily) mcp.setTavilyConfig(mcpData.tavily as TavilyConfig);
      if (mcpData?.exa) mcp.setExaConfig(mcpData.exa as ExaConfig);
      if (mcpData?.firecrawl) mcp.setFirecrawlConfig(mcpData.firecrawl as FirecrawlConfig);
      if (mcpData?.mineru) mcp.setMineruConfig(mcpData.mineru as MineruConfig);
      if (mcpData?.playwright) mcp.setPlaywrightConfig(mcpData.playwright as PlaywrightConfig);

      // 加载所有对话
      const metas = await listConversations();
      if (metas.length > 0) {
        const loaded: Conversation[] = [];
        for (const meta of metas) {
          const result = await loadConversationFull(meta.id);
          if (result) {
            loaded.push(result.data as unknown as Conversation);
            conv.savedAssetsRef.current.set(meta.id, new Set(result.foundAssetIds));
          }
        }
        // 应用已保存的自定义排序
        const savedOrder = settings?.conversationOrder as string[] | undefined;
        let ordered = loaded;
        if (savedOrder && Array.isArray(savedOrder)) {
          const map = new Map(loaded.map((c) => [c.id, c]));
          const sorted: Conversation[] = [];
          for (const id of savedOrder) {
            const c = map.get(id);
            if (c) { sorted.push(c); map.delete(id); }
          }
          for (const c of map.values()) sorted.push(c);
          ordered = sorted;
        }
        conv.setConversations(ordered);
        conv.setActiveId(ordered[0]?.id ?? null);
      }

      setDataLoaded(true);

      // 数据加载完毕后，携带槽位 setters 刷新 Ollama（恢复持久化选择）
      refreshOllama({
        setSelectedPersonas,
        setTavilySlotActive: mcp.setTavilySlotActive,
        setExaSlotActive: mcp.setExaSlotActive,
        setFirecrawlSlotActive: mcp.setFirecrawlSlotActive,
        setMineruSlotActive: mcp.setMineruSlotActive,
        setPlaywrightSlotActive: mcp.setPlaywrightSlotActive,
      });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ===== 主题变更时持久化 ===== */
  useEffect(() => {
    if (!dataLoaded) return;
    loadAppSettings().then((existing) => {
      saveAppSettings({ ...(existing ?? {}), theme }).catch((err) =>
        console.error("[持久化] 保存设置失败:", err)
      );
    });
  }, [theme, dataLoaded]);

  /* ===== 聊天框选择状态变更时持久化（防抖 800ms） ===== */
  useEffect(() => {
    if (!dataLoaded) return;
    const timer = setTimeout(() => {
      const tavilySlots = mcp.tavilySlotActive.map((v) => v && mcp.tavilyConfig.enabled);
      const exaSlots = mcp.exaSlotActive.map((v) => v && mcp.exaConfig.enabled);
      const firecrawlSlots = mcp.firecrawlSlotActive.map((v) => v && mcp.firecrawlConfig.enabled);
      const mineruSlots = mcp.mineruSlotActive.map((v) => v && mcp.mineruConfig.enabled);
      const playwrightSlots = mcp.playwrightSlotActive.map((v) => v && mcp.playwrightConfig.enabled);
      loadAppSettings().then((existing) => {
        saveAppSettings({
          ...(existing ?? {}),
          theme,
          chatInputState: {
            selectedModels,
            selectedPersonas,
            tavilySlotActive: tavilySlots,
            exaSlotActive: exaSlots,
            firecrawlSlotActive: firecrawlSlots,
            mineruSlotActive: mineruSlots,
            playwrightSlotActive: playwrightSlots,
          },
        }).catch((err) => console.error("[持久化] 保存聊天框选择状态失败:", err));
      });
    }, 800);
    return () => clearTimeout(timer);
  }, [selectedModels, selectedPersonas, mcp.tavilySlotActive, mcp.exaSlotActive, mcp.firecrawlSlotActive, mcp.mineruSlotActive, mcp.playwrightSlotActive, mcp.tavilyConfig.enabled, mcp.exaConfig.enabled, mcp.firecrawlConfig.enabled, mcp.mineruConfig.enabled, mcp.playwrightConfig.enabled, theme, dataLoaded]);

  /* ===== 角色设定变更时持久化 ===== */
  useEffect(() => {
    if (!dataLoaded) return;
    persistSavePersonas(personas).catch((err) =>
      console.error("[持久化] 保存角色设定失败:", err)
    );
  }, [personas, dataLoaded]);

  /* ===== 云端模型供应商变更时持久化 ===== */
  useEffect(() => {
    cloudProvidersRef.current = cloudProviders;
    if (!dataLoaded) return;
    persistSaveCloudProviders(cloudProviders).catch((err) =>
      console.error("[持久化] 保存云端模型配置失败:", err)
    );
  }, [cloudProviders, dataLoaded, cloudProvidersRef]);

  /* ===== MCP 配置变更时持久化 ===== */
  useEffect(() => {
    if (!dataLoaded) return;
    saveMcpSettings({
      tavily: mcp.tavilyConfig, exa: mcp.exaConfig,
      firecrawl: mcp.firecrawlConfig, mineru: mcp.mineruConfig,
      playwright: mcp.playwrightConfig,
    }).catch((err) => console.error("[持久化] 保存 MCP 配置失败:", err));
  }, [mcp.tavilyConfig, mcp.exaConfig, mcp.firecrawlConfig, mcp.mineruConfig, mcp.playwrightConfig, dataLoaded]);

  /* ===== 自动滚动到底部 ===== */
  const activeConv = conv.conversations.find((c) => c.id === conv.activeId) ?? null;
  const messages = activeConv?.messages ?? [];
  useEffect(() => {
    conv.scrollToBottom();
  }, [messages, conv.isTyping, conv.scrollToBottom]);

  /* ===== 模型选择变更时同步角色 + MCP 槽位数量 ===== */
  const handleModelsChange = (models: string[]) => {
    setSelectedModels(models);
    setSelectedPersonas((prev) => {
      const next = [...prev];
      while (next.length < models.length) next.push("");
      return next.slice(0, models.length);
    });
    mcp.syncSlotCount(models.length);
  };

  return (
    <div className="app">
      {/* 侧边栏 */}
      <Sidebar
        conversations={conv.conversations}
        activeId={conv.activeId}
        onNew={conv.handleNew}
        onNewAgent={conv.handleNewAgent}
        onSelect={conv.handleSelect}
        onDelete={conv.handleDelete}
        onReorder={conv.handleReorder}
        collapsed={sidebarCollapsed}
        onToggle={() => setSidebarCollapsed((v) => !v)}
      />

      {/* 主内容区域 */}
      <div className="app__main">
        <header className="app__header">
          <h1 className="app__title">MangoNext</h1>
          <span className="app__subtitle">{clockTime}</span>
          <button className="app__settings-btn" onClick={() => setShowSettings(true)} title="设置">⚙️</button>
        </header>

        {/* 根据对话类型切换：Agent 画布 / 聊天区域 */}
        {activeConv?.type === "agent" ? (
          <AgentCanvas conversationId={activeConv.id} />
        ) : (
          <>
            {/* 消息列表 */}
            <MessageArea
              messages={messages}
              isTyping={conv.isTyping}
              isMsgAreaDragging={conv.isMsgAreaDragging}
              messagesContainerRef={conv.messagesContainerRef}
              onDragEnter={conv.handleMsgDragEnter}
              onDragOver={conv.handleMsgDragOver}
              onDragLeave={conv.handleMsgDragLeave}
              onDrop={conv.handleMsgDrop}
              onDeleteMessage={conv.handleDeleteMessage}
            />

            {/* 输入区 */}
            <ChatInput
              onSend={handleSend}
              disabled={conv.isTyping}
              pendingFiles={conv.pendingFiles}
              onPendingFilesConsumed={() => conv.setPendingFiles([])}
              ollamaStatus={ollamaStatus}
              ollamaModels={ollamaModels}
              cloudProviders={cloudProviders}
              selectedModels={selectedModels}
              onModelsChange={handleModelsChange}
              personas={personas}
              selectedPersonas={selectedPersonas}
              onPersonasChange={setSelectedPersonas}
              tavilyReady={mcp.tavilyConfig.enabled && !!mcp.tavilyConfig.apiKey}
              tavilySlotActive={mcp.tavilySlotActive}
              onTavilySlotToggle={mcp.handleTavilySlotToggle}
              exaReady={mcp.exaConfig.enabled && !!mcp.exaConfig.apiKey}
              exaSlotActive={mcp.exaSlotActive}
              onExaSlotToggle={mcp.handleExaSlotToggle}
              firecrawlReady={mcp.firecrawlConfig.enabled}
              firecrawlSlotActive={mcp.firecrawlSlotActive}
              onFirecrawlSlotToggle={mcp.handleFirecrawlSlotToggle}
              mineruReady={mcp.mineruConfig.enabled}
              mineruSlotActive={mcp.mineruSlotActive}
              onMineruSlotToggle={mcp.handleMineruSlotToggle}
              playwrightReady={mcp.playwrightConfig.enabled}
              playwrightSlotActive={mcp.playwrightSlotActive}
              onPlaywrightSlotToggle={mcp.handlePlaywrightSlotToggle}
            />
          </>
        )}
      </div>

      {/* 设置面板 */}
      {showSettings && (
        <SettingsPanel
          theme={theme}
          onThemeChange={handleThemeChange}
          onClose={() => setShowSettings(false)}
          ollamaStatus={ollamaStatus}
          ollamaModels={ollamaModels}
          onRefreshOllama={() => refreshOllama()}
          personas={personas}
          onPersonasChange={setPersonas}
          cloudProviders={cloudProviders}
          onCloudProvidersChange={setCloudProviders}
          tavilyConfig={mcp.tavilyConfig}
          onTavilyConfigChange={mcp.setTavilyConfig}
          exaConfig={mcp.exaConfig}
          onExaConfigChange={mcp.setExaConfig}
          firecrawlConfig={mcp.firecrawlConfig}
          onFirecrawlConfigChange={mcp.setFirecrawlConfig}
          mineruConfig={mcp.mineruConfig}
          onMineruConfigChange={mcp.setMineruConfig}
          playwrightConfig={mcp.playwrightConfig}
          onPlaywrightConfigChange={mcp.setPlaywrightConfig}
        />
      )}
    </div>
  );
}

export default App;
