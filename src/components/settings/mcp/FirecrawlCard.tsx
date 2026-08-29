import { useState } from "react";
import {
  testFirecrawlConnection,
  type FirecrawlConfig,
} from "../../../utils/firecrawl";

/* ===== Firecrawl 网络搜索 MCP 卡片 ===== */
export default function FirecrawlCard({
  firecrawlConfig,
  onFirecrawlConfigChange,
}: {
  firecrawlConfig: FirecrawlConfig;
  onFirecrawlConfigChange: (config: FirecrawlConfig) => void;
}) {
  /** API 密钥输入框状态 */
  const [apiKeyInput, setApiKeyInput] = useState(firecrawlConfig.apiKey);
  /** 连接测试状态 */
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

  /** 切换 Firecrawl 启用状态 */
  const handleToggleEnabled = () => {
    onFirecrawlConfigChange({ ...firecrawlConfig, enabled: !firecrawlConfig.enabled });
  };

  /** 保存 API 密钥 */
  const handleSaveKey = () => {
    onFirecrawlConfigChange({ ...firecrawlConfig, apiKey: apiKeyInput.trim() });
    setTestResult(null);
  };

  /** 手动检测服务状态 */
  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    const result = await testFirecrawlConnection(apiKeyInput.trim());
    setTestResult(result);
    setTesting(false);
    // 测试成功时自动保存密钥
    if (result.success) {
      onFirecrawlConfigChange({ ...firecrawlConfig, apiKey: apiKeyInput.trim() });
    }
  };

  return (
    <div className="mcp-card">
      <div className="mcp-card__header">
        <div className="mcp-card__info">
          <span className="mcp-card__icon">🔥</span>
          <div className="mcp-card__meta">
            <span className="mcp-card__name">Firecrawl 网络搜索</span>
            <span className="mcp-card__desc">基于 MCP 协议的网页搜索与内容抓取，免费层无需 API 密钥</span>
          </div>
        </div>
        {/* 启用/禁用开关 */}
        <button
          className={`mcp-toggle${firecrawlConfig.enabled ? " mcp-toggle--on" : ""}`}
          onClick={handleToggleEnabled}
          title={firecrawlConfig.enabled ? "点击禁用" : "点击启用"}
        >
          <span className="mcp-toggle__knob" />
        </button>
      </div>

      {/* 展开配置区（仅在启用时显示） */}
      {firecrawlConfig.enabled && (
        <div className="mcp-card__config">
          <div className="mcp-card__field">
            <label className="mcp-card__label">API 密钥（可选）</label>
            <div className="mcp-card__input-row">
              <input
                className="mcp-card__input"
                type="password"
                value={apiKeyInput}
                onChange={(e) => {
                  setApiKeyInput(e.target.value);
                  if (testResult) setTestResult(null);
                }}
                placeholder="输入 Firecrawl API Key（可留空使用免费层）"
              />
              <button
                className="persona-btn persona-btn--primary mcp-card__save-btn"
                onClick={handleSaveKey}
              >
                保存
              </button>
            </div>
            <span className="mcp-card__hint">
              免费层无需密钥，如需更高额度可在 <a href="https://www.firecrawl.dev" target="_blank" rel="noreferrer">firecrawl.dev</a> 获取 API Key
            </span>
          </div>

          {/* 连接测试结果 */}
          {testResult && (
            <div className={`cloud-test-result cloud-test-result--${testResult.success ? "success" : "fail"}`}>
              <span className="cloud-test-result__icon">{testResult.success ? "✅" : "❌"}</span>
              <span className="cloud-test-result__msg">{testResult.message}</span>
            </div>
          )}

          <div className="mcp-card__actions">
            <button
              className="persona-btn"
              onClick={handleTest}
              disabled={testing}
            >
              {testing ? "检测中..." : "🔗 检测服务状态"}
            </button>
          </div>

          {/* 当前配置状态摘要 */}
          <div className="mcp-card__status">
            <span className={`mcp-status-dot${firecrawlConfig.apiKey ? " mcp-status-dot--ok" : " mcp-status-dot--ok"}`} />
            <span className="mcp-card__status-text">
              {firecrawlConfig.apiKey ? "API 密钥已配置" : "免费模式（无需密钥）"}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
