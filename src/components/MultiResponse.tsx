import type { ResponsePanel } from "./ChatMessage";
import MarkdownRenderer from "./MarkdownRenderer";
import "./MultiResponse.css";

interface MultiResponseProps {
  /** 多模型回答面板列表（1~3 个） */
  responses: ResponsePanel[];
}

/** 多模型并排回答展示组件 */
export default function MultiResponse({ responses }: MultiResponseProps) {
  /** 根据面板数量决定列数类名 */
  const colClass = `multi-response--cols-${Math.min(responses.length, 3)}`;

  return (
    <div className={`multi-response ${colClass}`}>
      {responses.map((panel) => (
        <div key={panel.id} className="multi-response__panel">
          {/* 面板头部：模型名称 + 状态 */}
          <div className="multi-response__panel-header">
            <span className="multi-response__model-name" title={panel.model}>
              🐭 {panel.model}
            </span>
            <span
              className={`multi-response__status multi-response__status--${panel.status}`}
            >
              {panel.status === "loading"
                ? "生成中..."
                : panel.status === "error"
                ? "出错"
                : "完成"}
            </span>
          </div>
          {/* 面板内容 */}
          <div className="multi-response__content">
            {panel.status === "loading" && !panel.content && (
              <div className="multi-response__loading">
                <span className="multi-response__dot" />
                <span className="multi-response__dot" />
                <span className="multi-response__dot" />
              </div>
            )}
            {panel.content && (
              <MarkdownRenderer content={panel.content} compact />
            )}
            {panel.status === "error" && !panel.content && (
              <p className="multi-response__error-text">⚠️ 请求失败</p>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
