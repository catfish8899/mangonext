import MultiResponse from "./MultiResponse";
import MarkdownRenderer from "./MarkdownRenderer";
import "./ChatMessage.css";

/** 消息角色类型 */
export type MessageRole = "user" | "assistant";

/** 文件附件分类 */
export type FileCategory = "image" | "audio" | "document" | "other";

/** 文件附件数据结构 */
export interface FileAttachment {
  /** 唯一标识 */
  id: string;
  /** 文件名 */
  name: string;
  /** MIME 类型（如 image/png、audio/mp3） */
  mimeType: string;
  /** 文件大小（字节） */
  size: number;
  /** Base64 Data URL（用于预览与 API 传输） */
  dataUrl: string;
  /** 文件分类 */
  category: FileCategory;
}

/** 根据 MIME 类型判断文件分类 */
export function getFileCategory(mimeType: string): FileCategory {
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType.startsWith("audio/")) return "audio";
  if (
    mimeType.startsWith("text/") ||
    mimeType.includes("pdf") ||
    mimeType.includes("document") ||
    mimeType.includes("sheet") ||
    mimeType.includes("presentation")
  )
    return "document";
  return "other";
}

/** 格式化文件大小为可读字符串 */
export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  if (bytes >= 1024) return (bytes / 1024).toFixed(0) + " KB";
  return bytes + " B";
}

/** 单个模型的回答面板数据 */
export interface ResponsePanel {
  /** 面板唯一 ID */
  id: string;
  /** 使用的模型名称 */
  model: string;
  /** 回答内容（流式填充） */
  content: string;
  /** 面板状态 */
  status: "loading" | "done" | "error";
}

/** 单条消息数据结构 */
export interface ChatMessageData {
  id: string;
  role: MessageRole;
  content: string;
  timestamp: number;
  /** 多模型回答面板（仅 assistant 消息使用，为空则回退到 content 字段） */
  responses?: ResponsePanel[];
  /** 用户消息附带的文件附件列表 */
  attachments?: FileAttachment[];
  /** 该消息发送时是否使用了 Tavily 网络搜索（仅用户消息） */
  usedTavily?: boolean;
  /** 该消息发送时是否使用了 Exa 网络搜索（仅用户消息） */
  usedExa?: boolean;
  /** 该消息发送时是否使用了 Firecrawl 网络搜索（仅用户消息） */
  usedFirecrawl?: boolean;
  /** 该消息发送时是否使用了 MinerU 文档解析（仅用户消息） */
  usedMineru?: boolean;
  /** 该消息发送时是否使用了 Playwright 浏览器自动化（仅用户消息） */
  usedPlaywright?: boolean;
}

interface ChatMessageProps {
  message: ChatMessageData;
  /** 删除该消息及其后续所有消息的回调（仅用户消息显示） */
  onDelete?: (messageId: string) => void;
}

/** 格式化时间戳为 HH:mm */
function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** 渲染附件列表 */
function AttachmentList({ attachments }: { attachments: FileAttachment[] }) {
  return (
    <div className="chat-message__attachments">
      {attachments.map((file) => {
        if (file.category === "image") {
          return (
            <div key={file.id} className="chat-message__attach-item chat-message__attach-image">
              <img src={file.dataUrl} alt={file.name} title={file.name} />
            </div>
          );
        }
        if (file.category === "audio") {
          return (
            <div key={file.id} className="chat-message__attach-item chat-message__attach-audio">
              <span className="chat-message__attach-icon">🎵</span>
              <span className="chat-message__attach-name">{file.name}</span>
              <audio controls src={file.dataUrl} className="chat-message__audio-player" />
            </div>
          );
        }
        // 文档 / 其他类型
        const icon = file.category === "document" ? "📄" : "📎";
        return (
          <div key={file.id} className="chat-message__attach-item chat-message__attach-doc">
            <span className="chat-message__attach-icon">{icon}</span>
            <div className="chat-message__attach-info">
              <span className="chat-message__attach-name">{file.name}</span>
              <span className="chat-message__attach-size">{formatFileSize(file.size)}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** 单条聊天消息气泡 */
export default function ChatMessage({ message, onDelete }: ChatMessageProps) {
  const isUser = message.role === "user";

  /* 助手消息且包含多模型回答面板时，渲染并排面板 */
  if (!isUser && message.responses && message.responses.length > 0) {
    return (
      <div className="chat-message chat-message--assistant">
        <div className="chat-message__avatar">🐭</div>
        <div className="chat-message__body chat-message__body--multi">
          <MultiResponse responses={message.responses} />
          <span className="chat-message__time">{formatTime(message.timestamp)}</span>
        </div>
      </div>
    );
  }

  const hasAttachments = message.attachments && message.attachments.length > 0;

  return (
    <div className={`chat-message ${isUser ? "chat-message--user" : "chat-message--assistant"}`}>
      <div className="chat-message__avatar">
        {isUser ? "👨🏽" : "🐭"}
      </div>
      <div className="chat-message__body">
        <div className="chat-message__bubble">
          {/* 用户消息删除按钮（悬停显示） */}
          {isUser && onDelete && (
            <button
              className="chat-message__delete-btn"
              title="删除此消息及后续所有对话"
              onClick={() => onDelete(message.id)}
            >
              🗑️
            </button>
          )}
          {/* 文件附件展示 */}
          {hasAttachments && <AttachmentList attachments={message.attachments!} />}
          {/* 文本内容（有附件但无文本时不渲染空段落） */}
          {message.content && (
            isUser ? (
              <p className="chat-message__text">{message.content}</p>
            ) : (
              <MarkdownRenderer content={message.content} />
            )
          )}
          {/* Tavily 网络搜索使用标记（仅显示曾调用，不显示附加的提示词内容） */}
          {message.usedTavily && (
            <span className="chat-message__tavily-badge">🔍 已使用 Tavily 网络搜索</span>
          )}
          {/* Exa 网络搜索使用标记 */}
          {message.usedExa && (
            <span className="chat-message__exa-badge">🌐 已使用 Exa 网络搜索</span>
          )}
          {/* Firecrawl 网络搜索使用标记 */}
          {message.usedFirecrawl && (
            <span className="chat-message__firecrawl-badge">🔥 已使用 Firecrawl 网络搜索</span>
          )}
          {/* MinerU 文档解析使用标记 */}
          {message.usedMineru && (
            <span className="chat-message__mineru-badge">📄 已使用 MinerU 文档解析</span>
          )}
          {/* Playwright 浏览器自动化使用标记 */}
          {message.usedPlaywright && (
            <span className="chat-message__playwright-badge">🎭 已使用 Playwright 浏览器操作</span>
          )}
        </div>
        <span className="chat-message__time">{formatTime(message.timestamp)}</span>
      </div>
    </div>
  );
}
