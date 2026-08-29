import { useState } from "react";
import {
  testExaConnection,
  type ExaConfig,
} from "../../../utils/exa";

/* ===== Exa 网络搜索 MCP 卡片 ===== */
export default function ExaCard({
  exaConfig,
  onExaConfigChange,
}: {
  exaConfig: ExaConfig;
  onExaConfigChange: (config: ExaConfig) => void;
}) {
  /** API 密钥输入框状态 */
  const [apiKeyInput, setApiKeyInput] = useState(exaConfig.apiKey);
  /** 连接测试状态 */
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

  /** 切换 Exa 启用状态 */
  const handleToggleEnabled = () => {
    onExaConfigChange({ ...exaConfig, enabled: !exaConfig.enabled });
  };

  /** 保存 API 密钥 */
  const handleSaveKey = () => {
    onExaConfigChange({ ...exaConfig, apiKey: apiKeyInput.trim() });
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
    const result = await testExaConnection(key);
    setTestResult(result);
    setTesting(false);
    // 测试成功时自动保存密钥
    if (result.success) {
      onExaConfigChange({ ...exaConfig, apiKey: key });
    }
  };

  return (
    <div className="mcp-card">
      <div className="mcp-card__header">
        <div className="mcp-card__info">
          <span className="mcp-card__icon">🌐</span>
          <div className="mcp-card__meta">
            <span className="mcp-card__name">Exa 网络搜索</span>
            <span className="mcp-card__desc">基于 MCP 协议的语义网络搜索，为模型提供高质量网页检索能力</span>
          </div>
        </div>
        {/* 启用/禁用开关 */}
        <button
          className={`mcp-toggle${exaConfig.enabled ? " mcp-toggle--on" : ""}`}
          onClick={handleToggleEnabled}
          title={exaConfig.enabled ? "点击禁用" : "点击启用"}
        >
          <span className="mcp-toggle__knob" />
        </button>
      </div>

      {/* 展开配置区（仅在启用时显示） */}
      {exaConfig.enabled && (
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
                placeholder="输入 Exa API Key"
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
              在 <a href="https://dashboard.exa.ai" target="_blank" rel="noreferrer">dashboard.exa.ai</a> 注册获取 API Key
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
            <span className={`mcp-status-dot${exaConfig.apiKey ? " mcp-status-dot--ok" : ""}`} />
            <span className="mcp-card__status-text">
              {exaConfig.apiKey ? "API 密钥已配置" : "尚未配置 API 密钥"}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
