import { useState } from "react";
import {
  testMineruConnection,
  type MineruConfig,
} from "../../../utils/mineru";

/* ===== MinerU 文档解析 MCP 卡片 ===== */
export default function MineruCard({
  mineruConfig,
  onMineruConfigChange,
}: {
  mineruConfig: MineruConfig;
  onMineruConfigChange: (config: MineruConfig) => void;
}) {
  /** API 令牌输入框状态 */
  const [tokenInput, setTokenInput] = useState(mineruConfig.apiToken);
  /** 连接测试状态 */
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

  /** 切换 MinerU 启用状态 */
  const handleToggleEnabled = () => {
    onMineruConfigChange({ ...mineruConfig, enabled: !mineruConfig.enabled });
  };

  /** 保存 API 令牌 */
  const handleSaveToken = () => {
    onMineruConfigChange({ ...mineruConfig, apiToken: tokenInput.trim() });
    setTestResult(null);
  };

  /** 手动检测服务状态 */
  const handleTest = async () => {
    const token = tokenInput.trim();
    if (!token) {
      setTestResult({ success: false, message: "请先输入 API 令牌" });
      return;
    }
    setTesting(true);
    setTestResult(null);
    const result = await testMineruConnection(token);
    setTestResult(result);
    setTesting(false);
    // 测试成功时自动保存令牌
    if (result.success) {
      onMineruConfigChange({ ...mineruConfig, apiToken: token });
    }
  };

  return (
    <div className="mcp-card">
      <div className="mcp-card__header">
        <div className="mcp-card__info">
          <span className="mcp-card__icon">📄</span>
          <div className="mcp-card__meta">
            <span className="mcp-card__name">MinerU 文档解析</span>
            <span className="mcp-card__desc">基于 MCP 协议的智能文档解析，将 PDF/图片/Office 文档转为结构化 Markdown</span>
          </div>
        </div>
        {/* 启用/禁用开关 */}
        <button
          className={`mcp-toggle${mineruConfig.enabled ? " mcp-toggle--on" : ""}`}
          onClick={handleToggleEnabled}
          title={mineruConfig.enabled ? "点击禁用" : "点击启用"}
        >
          <span className="mcp-toggle__knob" />
        </button>
      </div>

      {/* 展开配置区（仅在启用时显示） */}
      {mineruConfig.enabled && (
        <div className="mcp-card__config">
          <div className="mcp-card__field">
            <label className="mcp-card__label">API 令牌（可选）</label>
            <div className="mcp-card__input-row">
              <input
                className="mcp-card__input"
                type="password"
                value={tokenInput}
                onChange={(e) => {
                  setTokenInput(e.target.value);
                  if (testResult) setTestResult(null);
                }}
                placeholder="输入 MinerU API Token（可留空使用免费轻量解析）"
              />
              <button
                className="persona-btn persona-btn--primary mcp-card__save-btn"
                onClick={handleSaveToken}
              >
                保存
              </button>
            </div>
            <span className="mcp-card__hint">
              在 <a href="https://mineru.net/apiManage/docs" target="_blank" rel="noreferrer">mineru.net/apiManage/docs</a> 获取令牌，填写后解锁精准解析（支持更大文件、更高精度）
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
              disabled={testing || !tokenInput.trim()}
            >
              {testing ? "检测中..." : "🔗 检测服务状态"}
            </button>
          </div>

          {/* 当前配置状态摘要 */}
          <div className="mcp-card__status">
            <span className={`mcp-status-dot${mineruConfig.apiToken ? " mcp-status-dot--ok" : " mcp-status-dot--ok"}`} />
            <span className="mcp-card__status-text">
              {mineruConfig.apiToken ? "API 令牌已配置（精准解析模式）" : "免费轻量解析模式（无需令牌）"}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
