/**
 * 调试窗口事件工具
 * - 主窗口在每次模型 API 调用时发射完整上下文快照
 * - 调试窗口监听并只显示最新一次
 */
import { emit, listen, type UnlistenFn } from "@tauri-apps/api/event";

/** 调试事件名称 */
export const DEBUG_EVENT = "debug:model-context";

/** 单条消息（与 Ollama/OpenAI 格式对齐） */
export interface DebugMessage {
  role: "system" | "user" | "assistant";
  content: string;
  /** Ollama 多模态图片（base64，调试面板中仅显示占位） */
  images?: string[];
}

/** 调试快照载荷 */
export interface DebugPayload {
  /** 本次用户行动的唯一标识（同一次发送消息内的多轮 API 调用共享同一 actionId） */
  actionId: string;
  /** 模型显示名称 */
  model: string;
  /** 调用类型 */
  via: "ollama" | "openai";
  /** 对话 ID */
  conversationId: string;
  /** 本次调用看到的完整消息上下文 */
  messages: DebugMessage[];
  /** 时间戳 */
  timestamp: number;
}

/** 发射调试快照（主窗口调用） */
export function emitDebugContext(payload: DebugPayload): void {
  emit(DEBUG_EVENT, payload).catch((err) =>
    console.warn("[调试] 发射事件失败:", err)
  );
}

/** 监听调试快照（调试窗口调用），返回取消监听函数 */
export function onDebugContext(callback: (payload: DebugPayload) => void): Promise<UnlistenFn> {
  return listen<DebugPayload>(DEBUG_EVENT, (event) => {
    callback(event.payload);
  });
}
