/**
 * 数据持久化工具层
 * 封装 Tauri IPC 调用，实现对话、资产、设置、角色、云端模型的本地持久化
 */
import { invoke } from "@tauri-apps/api/core";
import type { FileAttachment } from "../components/ChatMessage";

/* ===== 数据结构 ===== */

/** 持久化资产条目（传给 Rust 层） */
export interface PersistAsset {
  /** 资产唯一 ID（即文件名） */
  assetId: string;
  /** base64 编码的文件二进制数据 */
  dataBase64: string;
}

/** 对话加载结果（Rust 层返回） */
interface ConversationDataRaw {
  /** 对话 JSON 字符串 */
  json: string;
  /** 关联的资产列表 */
  assets: { asset_id: string; data_base64: string }[];
  /** 磁盘上实际存在的资产 ID 列表 */
  found_asset_ids: string[];
}

/** 对话元数据（列表用） */
export interface ConversationMetaPersisted {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
}

/* ===== 对话管理 ===== */

/** 保存对话 JSON 到磁盘 */
export async function saveConversation(
  conversationId: string,
  data: Record<string, unknown>
): Promise<void> {
  await invoke("save_conversation", {
    conversationId,
    json: JSON.stringify(data),
  });
}

/** 对话加载结果（含磁盘资产 ID 信息） */
export interface ConversationLoadResult {
  /** 解析后的完整对话对象（附件 dataUrl 已从磁盘回填） */
  data: Record<string, unknown>;
  /** 磁盘上实际存在的资产 ID 列表 */
  foundAssetIds: string[];
}

/** 加载单个对话（JSON + 资产文件），返回解析后的完整对话对象及磁盘资产信息 */
export async function loadConversationFull(
  conversationId: string
): Promise<ConversationLoadResult | null> {
  try {
    const raw = await invoke<ConversationDataRaw>("load_conversation", {
      conversationId,
    });
    const data = JSON.parse(raw.json) as Record<string, unknown>;

    // 将资产 base64 数据回填到对应消息的附件中
    if (raw.assets.length > 0) {
      const assetMap = new Map<string, string>();
      for (const a of raw.assets) {
        assetMap.set(a.asset_id, a.data_base64);
      }
      const messages = data.messages as Array<{
        attachments?: FileAttachment[];
      }>;
      if (Array.isArray(messages)) {
        for (const msg of messages) {
          if (msg.attachments) {
            for (const att of msg.attachments) {
              const b64 = assetMap.get(att.id);
              if (b64) {
                att.dataUrl = `data:${att.mimeType};base64,${b64}`;
              }
            }
          }
        }
      }
    }

    return { data, foundAssetIds: raw.found_asset_ids ?? [] };
  } catch {
    return null;
  }
}

/** 删除对话（JSON + 关联资产文件） */
export async function deleteConversationPersist(
  conversationId: string
): Promise<void> {
  await invoke("delete_conversation", { conversationId });
}

/** 列出所有已保存对话的元数据 */
export async function listConversations(): Promise<
  ConversationMetaPersisted[]
> {
  try {
    return await invoke<ConversationMetaPersisted[]>("list_conversations");
  } catch {
    return [];
  }
}

/* ===== 多模态资产 ===== */

/** 保存多模态资产文件（base64 → 磁盘二进制） */
export async function saveAssets(
  conversationId: string,
  assets: PersistAsset[]
): Promise<void> {
  if (assets.length === 0) return;
  await invoke("save_assets", { conversationId, assets });
}

/**
 * 从 FileAttachment 列表提取待持久化的资产数据
 * 将 dataUrl 中的 base64 部分分离出来
 */
export function extractAssetsFromAttachments(
  attachments: FileAttachment[]
): PersistAsset[] {
  return attachments
    .filter((att) => att.dataUrl && att.dataUrl.includes(","))
    .map((att) => ({
      assetId: att.id,
      dataBase64: att.dataUrl.split(",")[1] || "",
    }));
}

/* ===== 全局设置 ===== */

/** 保存全局设置（主题等） */
export async function saveAppSettings(
  settings: Record<string, unknown>
): Promise<void> {
  await invoke("save_app_settings", {
    settingsJson: JSON.stringify(settings),
  });
}

/** 加载全局设置 */
export async function loadAppSettings(): Promise<Record<
  string,
  unknown
> | null> {
  try {
    const raw = await invoke<string | null>("load_app_settings");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/* ===== 角色设定 ===== */

/** 保存角色设定列表 */
export async function savePersonas(
  personas: unknown[]
): Promise<void> {
  await invoke("save_personas", {
    personasJson: JSON.stringify(personas),
  });
}

/** 加载角色设定列表 */
export async function loadPersonas(): Promise<unknown[] | null> {
  try {
    const raw = await invoke<string | null>("load_personas");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/* ===== 云端模型供应商 ===== */

/** 保存云端模型供应商配置 */
export async function saveCloudProviders(
  providers: unknown[]
): Promise<void> {
  await invoke("save_cloud_providers", {
    providersJson: JSON.stringify(providers),
  });
}

/** 加载云端模型供应商配置 */
export async function loadCloudProviders(): Promise<unknown[] | null> {
  try {
    const raw = await invoke<string | null>("load_cloud_providers");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/* ===== MCP 工具配置 ===== */

/** 保存 MCP 工具配置（Tavily 等）—— 复用 save_app_settings 命令，写入独立文件 mcp_settings.json */
export async function saveMcpSettings(
  mcpConfig: Record<string, unknown>
): Promise<void> {
  await invoke("save_mcp_settings", {
    mcpJson: JSON.stringify(mcpConfig),
  });
}

/** 加载 MCP 工具配置 */
export async function loadMcpSettings(): Promise<Record<
  string,
  unknown
> | null> {
  try {
    const raw = await invoke<string | null>("load_mcp_settings");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/* ===== 调试历史持久化 ===== */

/** 调试历史持久化数据结构 */
export interface DebugHistoryData {
  /** 槽位数据（最多 5 个） */
  slots: unknown[];
  /** 持久化开关状态（始终保存） */
  persistEnabled: boolean;
}

/** 保存调试历史 */
export async function saveDebugHistory(data: DebugHistoryData): Promise<void> {
  await invoke("save_debug_history", { json: JSON.stringify(data) });
}

/** 加载调试历史 */
export async function loadDebugHistory(): Promise<DebugHistoryData | null> {
  try {
    const raw = await invoke<string | null>("load_debug_history");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
