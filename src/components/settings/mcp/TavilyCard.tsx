import { useState } from "react";
import {
  testTavilyConnection,
  type TavilyConfig,
} from "../../../utils/tavily";

/* ===== Tavily 网络搜索 MCP 卡片 ===== */
export default function TavilyCard({
  tavilyConfig,
  onTavilyConfigChange,
}: {
  tavilyConfig: TavilyConfig;
  onTavilyConfigChange: (config: TavilyConfig) => void;
}) {
  /** API 密钥输入框状态 */
  const [apiKeyInput, setApiKeyInput] = useState(tavilyConfig.apiKey);
  /** 连接测试状态 */
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

  /** 切换 Tavily 启用状态 */
  const handleToggleEnabled = () => {
    onTavilyConfigChange({ ...tavilyConfig, enabled: !tavilyConfig.enabled });
  };

  /** 保存 API 密钥 */
  const handleSaveKey = () => {
    onTavilyConfigChange({ ...tavilyConfig, apiKey: apiKeyInput.trim() });
    setTestResult(null);
  };

  /** 手动检测服务状态 */
  const handleTest = async () => {
    const key = apiKeyInput.trim();
    if (!key) {
      setTestResult({ success: false, message: "请先输入 API 密钥" });
      return;
    }
    setTesting(true);
    setTestResult(null);
    const result = await testTavilyConnection(key);
    setTestResult(result);
    setTesting(false);
    // 测试成功时自动保存密钥
    if (result.success) {
      onTavilyConfigChange({ ...tavilyConfig, apiKey: key });
    }
  };

  return (
    <div className="mcp-card">
      <div className="mcp-card__header">
        <div className="mcp-card__info">
          <span className="mcp-card__icon">🔍</span>
          <div className="mcp-card__meta">
            <span className="mcp-card__name">Tavily 网络搜索</span>
            <span className="mcp-card__desc">实时检索互联网信息，为模型提供最新网络数据支持</span>
          </div>
        </div>
        {/* 启用/禁用开关 */}
        <button
          className={`mcp-toggle${tavilyConfig.enabled ? " mcp-toggle--on" : ""}`}
          onClick={handleToggleEnabled}
          title={tavilyConfig.enabled ? "点击禁用" : "点击启用"}
        >
          <span className="mcp-toggle__knob" />
        </button>
      </div>

      {/* 展开配置区（仅在启用时显示） */}
      {tavilyConfig.enabled && (
        <div className="mcp-card__config">
          <div className="mcp-card__field">
            <label className="mcp-card__label">API 密钥</label>
            <div className="mcp-card__input-row">
              <input
                className="mcp-card__input"
                type="password"
                value={apiKeyInput}
                onChange={(e) => {
                  setApiKeyInput(e.target.value);
                  if (testResult) setTestResult(null);
                }}
                placeholder="输入 Tavily API Key（tvly-...）"
              />
              <button
                className="persona-btn persona-btn--primary mcp-card__save-btn"
                onClick={handleSaveKey}
                disabled={!apiKeyInput.trim()}
              >
                保存
              </button>
            </div>
            <span className="mcp-card__hint">
              在 <a href="https://app.tavily.com" target="_blank" rel="noreferrer">app.tavily.com</a> 注册获取 API Key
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
              disabled={testing || !apiKeyInput.trim()}
            >
              {testing ? "检测中..." : "🔗 检测服务状态"}
            </button>
          </div>

          {/* 当前配置状态摘要 */}
          <div className="mcp-card__status">
            <span className={`mcp-status-dot${tavilyConfig.apiKey ? " mcp-status-dot--ok" : ""}`} />
            <span className="mcp-card__status-text">
              {tavilyConfig.apiKey ? "API 密钥已配置" : "尚未配置 API 密钥"}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
