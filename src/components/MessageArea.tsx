import { type DragEvent, type RefObject } from "react";
import ChatMessage, { type ChatMessageData } from "./ChatMessage";

interface MessageAreaProps {
  messages: ChatMessageData[];
  isTyping: boolean;
  isMsgAreaDragging: boolean;
  messagesContainerRef: RefObject<HTMLElement | null>;
  onDragEnter: (e: DragEvent) => void;
  onDragOver: (e: DragEvent) => void;
  onDragLeave: (e: DragEvent) => void;
  onDrop: (e: DragEvent) => void;
  onDeleteMessage: (messageId: string) => void;
}

/**
 * 消息列表区域组件
 * - 渲染消息气泡列表
 * - 空状态提示
 * - 打字指示器
 * - 文件拖拽放入遮罩
 */
export default function MessageArea({
  messages,
  isTyping,
  isMsgAreaDragging,
  messagesContainerRef,
  onDragEnter,
  onDragOver,
  onDragLeave,
  onDrop,
  onDeleteMessage,
}: MessageAreaProps) {
  return (
    <main
      className={`app__messages ${isMsgAreaDragging ? "app__messages--dragging" : ""}`}
      ref={messagesContainerRef}
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      {/* 拖拽提示遮罩 */}
      {isMsgAreaDragging && (
        <div className="app__messages-drop-overlay">
          <span className="app__messages-drop-icon">📎</span>
          <span className="app__messages-drop-text">松开以添加文件到对话</span>
        </div>
      )}
      {messages.length === 0 && (
        <div className="app__empty">
          <div className="app__empty-icon">💬</div>
          <p className="app__empty-text">开始一段新对话吧</p>
          <p className="app__empty-hint">输入消息，与 AI 模型交流</p>
        </div>
      )}
      {messages.map((msg) => (
        <ChatMessage key={msg.id} message={msg} onDelete={onDeleteMessage} />
      ))}
      {/* 打字指示器 */}
      {isTyping && (
        <div className="app__typing">
          <span className="app__typing-dot" />
          <span className="app__typing-dot" />
          <span className="app__typing-dot" />
        </div>
      )}
    </main>
  );
}
