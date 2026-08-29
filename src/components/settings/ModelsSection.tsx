import {
  formatModelSize,
  type OllamaModel,
  type OllamaStatus,
} from "../../utils/ollama";
import "./settings-models.css";

/* ===== 模型设置区域（Ollama） ===== */
export default function ModelsSection({
  ollamaStatus,
  ollamaModels,
  onRefresh,
}: {
  ollamaStatus: OllamaStatus;
  ollamaModels: OllamaModel[];
  onRefresh: () => void;
}) {
  return (
    <>
      <p className="settings-section-desc">管理本地 Ollama 模型服务连接与已下载模型。</p>

      {/* Ollama 状态卡片 */}
      <div className="ollama-status-card">
        <div className="ollama-status-card__left">
          <span
            className={`ollama-status-dot ollama-status-dot--${ollamaStatus}`}
          />
          <div className="ollama-status-card__info">
            <span className="ollama-status-card__label">Ollama 服务</span>
            <span className="ollama-status-card__text">
              {ollamaStatus === "checking" && "正在检测连接..."}
              {ollamaStatus === "online" && "已连接 (localhost:11434)"}
              {ollamaStatus === "offline" && "未连接 — 请确认 Ollama 服务已启动"}
            </span>
          </div>
        </div>
        <button
          className="ollama-refresh-btn"
          onClick={onRefresh}
          disabled={ollamaStatus === "checking"}
          title="刷新状态"
        >
          {ollamaStatus === "checking" ? "检测中..." : "🔄 刷新"}
        </button>
      </div>

      {/* 模型列表 */}
      {ollamaStatus === "online" && (
        <div className="ollama-models-section">
          <h3 className="ollama-models-title">
            已下载模型
            <span className="ollama-models-count">{ollamaModels.length}</span>
          </h3>

          {ollamaModels.length === 0 ? (
            <div className="ollama-empty">
              <span className="ollama-empty__icon">📦</span>
              <p className="ollama-empty__text">尚未下载任何模型</p>
              <p className="ollama-empty__hint">
                请在终端运行 <code>ollama pull &lt;模型名&gt;</code> 下载模型
              </p>
            </div>
          ) : (
            <ul className="ollama-model-list">
              {ollamaModels.map((model) => (
                <li key={model.name} className="ollama-model-item">
                  <div className="ollama-model-item__info">
                    <span className="ollama-model-item__name">{model.name}</span>
                    <span className="ollama-model-item__meta">
                      {formatModelSize(model.size)}
                    </span>
                  </div>
                  <span className="ollama-model-item__badge">本地</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* 离线提示 */}
      {ollamaStatus === "offline" && (
        <div className="ollama-offline-hint">
          <span className="ollama-offline-hint__icon">⚠️</span>
          <p className="ollama-offline-hint__text">
            Ollama 服务不可用，本地模型功能已暂时禁用。
          </p>
          <p className="ollama-offline-hint__sub">
            启动 Ollama 后点击"刷新"重新检测。云端模型不受影响。
          </p>
        </div>
      )}
    </>
  );
}
