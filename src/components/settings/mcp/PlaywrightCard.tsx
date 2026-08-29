import { useState } from "react";
import {
  testPlaywrightConnection,
  stopPlaywrightServer,
  type PlaywrightConfig,
} from "../../../utils/playwright";

/* ===== Playwright 浏览器自动化 MCP 卡片 ===== */
export default function PlaywrightCard({
  playwrightConfig,
  onPlaywrightConfigChange,
}: {
  playwrightConfig: PlaywrightConfig;
  onPlaywrightConfigChange: (config: PlaywrightConfig) => void;
}) {
  /** 连接测试状态 */
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

  /** 切换 Playwright 启用状态 */
  const handleToggleEnabled = () => {
    const newEnabled = !playwrightConfig.enabled;
    onPlaywrightConfigChange({ ...playwrightConfig, enabled: newEnabled });
    // 禁用时停止已运行的服务器进程
    if (!newEnabled) {
      stopPlaywrightServer().catch(() => {});
    }
  };

  /** 手动检测服务状态（启动进程并初始化 MCP 会话） */
  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    const result = await testPlaywrightConnection();
    setTestResult(result);
    setTesting(false);
  };

  return (
    <div className="mcp-card">
      <div className="mcp-card__header">
        <div className="mcp-card__info">
          <span className="mcp-card__icon">🎭</span>
          <div className="mcp-card__meta">
            <span className="mcp-card__name">Playwright 浏览器自动化</span>
            <span className="mcp-card__desc">基于 MCP 协议的有头浏览器自动化操作，让 AI 可以访问网页、点击、输入、截图等</span>
          </div>
        </div>
        {/* 启用/禁用开关 */}
        <button
          className={`mcp-toggle${playwrightConfig.enabled ? " mcp-toggle--on" : ""}`}
          onClick={handleToggleEnabled}
          title={playwrightConfig.enabled ? "点击禁用" : "点击启用"}
        >
          <span className="mcp-toggle__knob" />
        </button>
      </div>

      {/* 展开配置区（仅在启用时显示） */}
      {playwrightConfig.enabled && (
        <div className="mcp-card__config">
          <div className="mcp-card__field">
            <span className="mcp-card__hint">
              需要本地已安装 Node.js 环境。启用后 AI 可操作有头浏览器（可见窗口）进行网页自动化。
              首次使用会通过 npx 自动下载 @playwright/mcp 包。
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
              {testing ? "检测中..." : "🔗 启动并检测服务"}
            </button>
          </div>

          {/* 当前配置状态摘要 */}
          <div className="mcp-card__status">
            <span className="mcp-status-dot mcp-status-dot--ok" />
            <span className="mcp-card__status-text">
              有头浏览器模式（无需 API 密钥，需 Node.js 环境）
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
