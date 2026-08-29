import { type TavilyConfig } from "../../utils/tavily";
import { type ExaConfig } from "../../utils/exa";
import { type FirecrawlConfig } from "../../utils/firecrawl";
import { type MineruConfig } from "../../utils/mineru";
import { type PlaywrightConfig } from "../../utils/playwright";
import TavilyCard from "./mcp/TavilyCard";
import ExaCard from "./mcp/ExaCard";
import FirecrawlCard from "./mcp/FirecrawlCard";
import MineruCard from "./mcp/MineruCard";
import PlaywrightCard from "./mcp/PlaywrightCard";
import "./settings-mcp.css";

/* ===== MCP 工具管理区域（薄壳组件，仅负责组合子卡片） ===== */
export default function McpSection({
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
}: {
  tavilyConfig: TavilyConfig;
  onTavilyConfigChange: (config: TavilyConfig) => void;
  exaConfig: ExaConfig;
  onExaConfigChange: (config: ExaConfig) => void;
  firecrawlConfig: FirecrawlConfig;
  onFirecrawlConfigChange: (config: FirecrawlConfig) => void;
  mineruConfig: MineruConfig;
  onMineruConfigChange: (config: MineruConfig) => void;
  playwrightConfig: PlaywrightConfig;
  onPlaywrightConfigChange: (config: PlaywrightConfig) => void;
}) {
  return (
    <>
      <p className="settings-section-desc">
        管理 MCP（Model Context Protocol）工具插件。启用后可在对话框中开启对应工具增强能力。
      </p>

      {/* Tavily 网络搜索卡片 */}
      <TavilyCard tavilyConfig={tavilyConfig} onTavilyConfigChange={onTavilyConfigChange} />

      {/* Exa 网络搜索卡片 */}
      <ExaCard exaConfig={exaConfig} onExaConfigChange={onExaConfigChange} />

      {/* Firecrawl 网络搜索卡片 */}
      <FirecrawlCard firecrawlConfig={firecrawlConfig} onFirecrawlConfigChange={onFirecrawlConfigChange} />

      {/* MinerU 文档解析卡片 */}
      <MineruCard mineruConfig={mineruConfig} onMineruConfigChange={onMineruConfigChange} />

      {/* Playwright 浏览器自动化卡片 */}
      <PlaywrightCard playwrightConfig={playwrightConfig} onPlaywrightConfigChange={onPlaywrightConfigChange} />
    </>
  );
}
