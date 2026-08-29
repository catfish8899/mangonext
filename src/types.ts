import { type ChatMessageData } from "./components/ChatMessage";
import { type ConversationMeta } from "./components/Sidebar";

/** 角色设定数据结构 */
export interface Persona {
  id: string;
  /** 角色名字（唯一） */
  name: string;
  /** 角色系统提示词 */
  systemPrompt: string;
}

/** 对话类型：普通聊天 | Agent 画布 */
export type ConversationType = "chat" | "agent";

/** 单个对话的完整数据 */
export interface Conversation extends ConversationMeta {
  /** 对话类型（默认 chat） */
  type?: ConversationType;
  messages: ChatMessageData[];
  /** 最后更新时间戳（用于持久化排序） */
  updatedAt?: number;
}

/** 持久化的聊天框选择状态（启动恢复用） */
export interface PersistedChatInput {
  selectedModels: string[];
  selectedPersonas: string[];
  tavilySlotActive: boolean[];
  exaSlotActive: boolean[];
  firecrawlSlotActive: boolean[];
  mineruSlotActive: boolean[];
  playwrightSlotActive: boolean[];
}

/** 生成简易唯一 ID */
export function genId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
