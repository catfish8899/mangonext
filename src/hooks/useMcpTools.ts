import { useState, useCallback } from "react";
import { type TavilyConfig } from "../utils/tavily";
import { type ExaConfig } from "../utils/exa";
import { type FirecrawlConfig } from "../utils/firecrawl";
import { type MineruConfig } from "../utils/mineru";
import { type PlaywrightConfig } from "../utils/playwright";

/**
 * MCP 工具配置与槽位状态管理 Hook
 * - 管理 5 种 MCP 工具的全局配置（Tavily/Exa/Firecrawl/MinerU/Playwright）
 * - 管理每个模型槽位的独立开关状态
 * - 提供互斥切换逻辑（同槽位 Tavily/Exa/Firecrawl 三选一）
 * - 提供槽位数量同步方法（模型数量变化时对齐）
 */
export function useMcpTools() {
  /* ===== 全局配置 ===== */
  const [tavilyConfig, setTavilyConfig] = useState<TavilyConfig>({ enabled: false, apiKey: "" });
  const [exaConfig, setExaConfig] = useState<ExaConfig>({ enabled: false, apiKey: "" });
  const [firecrawlConfig, setFirecrawlConfig] = useState<FirecrawlConfig>({ enabled: false, apiKey: "" });
  const [mineruConfig, setMineruConfig] = useState<MineruConfig>({ enabled: false, apiToken: "" });
  const [playwrightConfig, setPlaywrightConfig] = useState<PlaywrightConfig>({ enabled: false });

  /* ===== 各槽位开关状态 ===== */
  const [tavilySlotActive, setTavilySlotActive] = useState<boolean[]>([false]);
  const [exaSlotActive, setExaSlotActive] = useState<boolean[]>([false]);
  const [firecrawlSlotActive, setFirecrawlSlotActive] = useState<boolean[]>([false]);
  const [mineruSlotActive, setMineruSlotActive] = useState<boolean[]>([false]);
  const [playwrightSlotActive, setPlaywrightSlotActive] = useState<boolean[]>([false]);

  /** 同步所有槽位数量（当模型槽位数量变化时调用） */
  const syncSlotCount = useCallback((count: number) => {
    const resize = (prev: boolean[]) => {
      const next = [...prev];
      while (next.length < count) next.push(false);
      return next.slice(0, count);
    };
    setTavilySlotActive(resize);
    setExaSlotActive(resize);
    setFirecrawlSlotActive(resize);
    setMineruSlotActive(resize);
    setPlaywrightSlotActive(resize);
  }, []);

  /* ===== 互斥切换处理（同槽位 Tavily/Exa/Firecrawl 三选一） ===== */

  /** 切换 Tavily 槽位（开启时关闭同槽位 Exa + Firecrawl） */
  const handleTavilySlotToggle = useCallback((index: number) => {
    setTavilySlotActive((prev) => {
      const next = [...prev];
      next[index] = !next[index];
      if (next[index]) {
        setExaSlotActive((ep) => { const en = [...ep]; en[index] = false; return en; });
        setFirecrawlSlotActive((fp) => { const fn = [...fp]; fn[index] = false; return fn; });
      }
      return next;
    });
  }, []);

  /** 切换 Exa 槽位（开启时关闭同槽位 Tavily + Firecrawl） */
  const handleExaSlotToggle = useCallback((index: number) => {
    setExaSlotActive((prev) => {
      const next = [...prev];
      next[index] = !next[index];
      if (next[index]) {
        setTavilySlotActive((tp) => { const tn = [...tp]; tn[index] = false; return tn; });
        setFirecrawlSlotActive((fp) => { const fn = [...fp]; fn[index] = false; return fn; });
      }
      return next;
    });
  }, []);

  /** 切换 Firecrawl 槽位（开启时关闭同槽位 Tavily + Exa） */
  const handleFirecrawlSlotToggle = useCallback((index: number) => {
    setFirecrawlSlotActive((prev) => {
      const next = [...prev];
      next[index] = !next[index];
      if (next[index]) {
        setTavilySlotActive((tp) => { const tn = [...tp]; tn[index] = false; return tn; });
        setExaSlotActive((ep) => { const en = [...ep]; en[index] = false; return en; });
      }
      return next;
    });
  }, []);

  /** 切换 MinerU 槽位 */
  const handleMineruSlotToggle = useCallback((index: number) => {
    setMineruSlotActive((prev) => {
      const next = [...prev];
      next[index] = !next[index];
      return next;
    });
  }, []);

  /** 切换 Playwright 槽位 */
  const handlePlaywrightSlotToggle = useCallback((index: number) => {
    setPlaywrightSlotActive((prev) => {
      const next = [...prev];
      next[index] = !next[index];
      return next;
    });
  }, []);

  return {
    /* 配置 */
    tavilyConfig, setTavilyConfig,
    exaConfig, setExaConfig,
    firecrawlConfig, setFirecrawlConfig,
    mineruConfig, setMineruConfig,
    playwrightConfig, setPlaywrightConfig,
    /* 槽位状态 */
    tavilySlotActive, setTavilySlotActive,
    exaSlotActive, setExaSlotActive,
    firecrawlSlotActive, setFirecrawlSlotActive,
    mineruSlotActive, setMineruSlotActive,
    playwrightSlotActive, setPlaywrightSlotActive,
    /* 方法 */
    syncSlotCount,
    handleTavilySlotToggle,
    handleExaSlotToggle,
    handleFirecrawlSlotToggle,
    handleMineruSlotToggle,
    handlePlaywrightSlotToggle,
  };
}
