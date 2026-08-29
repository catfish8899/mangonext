/**
 * OpenAI 兼容云端模型 API 工具模块
 * 支持 DeepSeek、Gemini 等符合 OpenAI API 规范的云端模型
 * 提供流式对话、连接测试等功能
 */

/* Tauri HTTP 插件：绕过 WebView CORS 限制 */
import { fetch } from "@tauri-apps/plugin-http";

/** 云端模型供应商配置（同一供应商可包含多个模型） */
export interface CloudProvider {
  /** 唯一标识 */
  id: string;
  /** 供应商名称（唯一，如 DeepSeek、Gemini） */
  providerName: string;
  /** 该供应商下的模型名称列表（如 ["deepseek-chat", "deepseek-reasoner"]） */
  models: string[];
  /** API 服务地址（如 https://api.deepseek.com/v1） */
  baseUrl: string;
  /** API 密钥 */
  apiKey: string;
}

/** 多模态内容片段（图片） */
export interface ContentPartImageUrl {
  type: "image_url";
  image_url: { url: string };
}

/** 多模态内容片段（文本） */
export interface ContentPartText {
  type: "text";
  text: string;
}

/** 多模态内容片段联合类型 */
export type ContentPart = ContentPartText | ContentPartImageUrl;

/** 对话消息格式（与 OpenAI 规范一致，支持纯文本或多模态 content parts） */
export interface OpenAIChatMessage {
  role: "system" | "user" | "assistant";
  content: string | ContentPart[];
}

/** 流式对话回调：每收到一段新内容时调用 */
export type StreamCallback = (chunk: string, fullText: string) => void;

/** 连接测试结果 */
export interface ConnectionTestResult {
  success: boolean;
  message: string;
}

/** 云端模型在聊天选择器中的标识前缀 */
export const CLOUD_MODEL_PREFIX = "cloud:";

/**
 * 生成云端模型在选择器中的唯一标识
 * 格式：cloud:<providerId>:<modelName>
 */
export function getCloudModelId(providerId: string, modelName: string): string {
  return `${CLOUD_MODEL_PREFIX}${providerId}:${modelName}`;
}

/**
 * 判断模型标识是否为云端模型
 */
export function isCloudModel(modelId: string): boolean {
  return modelId.startsWith(CLOUD_MODEL_PREFIX);
}

/**
 * 从模型标识中提取供应商 ID 和模型名称
 * @returns { providerId, modelName }
 */
export function parseCloudModelId(modelId: string): { providerId: string; modelName: string } {
  const raw = modelId.slice(CLOUD_MODEL_PREFIX.length);
  const sepIdx = raw.indexOf(":");
  if (sepIdx === -1) return { providerId: raw, modelName: "" };
  return { providerId: raw.slice(0, sepIdx), modelName: raw.slice(sepIdx + 1) };
}

/**
 * 规范化 baseUrl：去除末尾斜杠，确保以 /v1 结尾（若用户未填写）
 */
function normalizeBaseUrl(url: string): string {
  let normalized = url.trim().replace(/\/+$/, "");
  // 若用户填写的地址不以 /v1 结尾，自动补充（兼容多数 OpenAI 兼容服务）
  if (!normalized.endsWith("/v1")) {
    normalized += "/v1";
  }
  return normalized;
}

/**
 * 调用 OpenAI 兼容接口进行流式对话（SSE 格式）
 * @param provider 云端模型供应商配置
 * @param messages 对话历史消息数组
 * @param onChunk 每收到一段增量文本时的回调
 * @param signal 可选的 AbortSignal，用于取消请求
 * @returns 完整的助手回复文本
 */
export async function streamOpenAIChat(
  provider: CloudProvider,
  modelName: string,
  messages: OpenAIChatMessage[],
  onChunk: StreamCallback,
  signal?: AbortSignal
): Promise<string> {
  const baseUrl = normalizeBaseUrl(provider.baseUrl);

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${provider.apiKey}`,
    },
    body: JSON.stringify({
      model: modelName,
      messages,
      stream: true,
    }),
    signal,
  });

  if (!res.ok) {
    // 尝试读取错误详情
    let errorDetail = `${res.status} ${res.statusText}`;
    try {
      const errBody = await res.json();
      if (errBody.error?.message) {
        errorDetail = errBody.error.message;
      }
    } catch {
      // 无法解析错误体时使用默认信息
    }
    throw new Error(`云端模型请求失败: ${errorDetail}`);
  }

  const reader = res.body?.getReader();
  if (!reader) {
    throw new Error("无法获取响应流");
  }

  const decoder = new TextDecoder();
  let fullText = "";
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    // OpenAI SSE 格式：每行以 "data: " 开头
    const lines = buffer.split("\n");
    // 最后一行可能不完整，留在 buffer 中
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      // SSE 数据行以 "data: " 开头
      if (!trimmed.startsWith("data: ")) continue;
      const data = trimmed.slice(6);
      // 流结束标志
      if (data === "[DONE]") continue;
      try {
        const json = JSON.parse(data);
        const content: string = json.choices?.[0]?.delta?.content ?? "";
        if (content) {
          fullText += content;
          onChunk(content, fullText);
        }
      } catch {
        // 忽略无法解析的行
      }
    }
  }

  // 处理 buffer 中可能残留的最后一行
  if (buffer.trim()) {
    const trimmed = buffer.trim();
    if (trimmed.startsWith("data: ")) {
      const data = trimmed.slice(6);
      if (data !== "[DONE]") {
        try {
          const json = JSON.parse(data);
          const content: string = json.choices?.[0]?.delta?.content ?? "";
          if (content) {
            fullText += content;
            onChunk(content, fullText);
          }
        } catch {
          // 忽略
        }
      }
    }
  }

  return fullText;
}

/**
 * 测试云端模型连接是否可用
 * 发送一个简单请求验证 API 地址与密钥是否有效
 * @param provider 云端模型供应商配置
 * @returns 连接测试结果
 */
export async function testCloudConnection(
  provider: CloudProvider
): Promise<ConnectionTestResult> {
  const baseUrl = normalizeBaseUrl(provider.baseUrl);

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);

    const res = await fetch(`${baseUrl}/models`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${provider.apiKey}`,
      },
      signal: controller.signal,
    });

    clearTimeout(timer);

    if (res.ok) {
      return { success: true, message: "连接成功，API 可用" };
    }

    // 尝试读取错误详情
    let errorDetail = `${res.status} ${res.statusText}`;
    try {
      const errBody = await res.json();
      if (errBody.error?.message) {
        errorDetail = errBody.error.message;
      }
    } catch {
      // 无法解析
    }

    if (res.status === 401) {
      return { success: false, message: "认证失败：API 密钥无效或已过期" };
    }
    if (res.status === 403) {
      return { success: false, message: "权限不足：请检查 API 密钥权限" };
    }
    if (res.status === 404) {
      return { success: false, message: "接口不存在：请检查服务地址是否正确" };
    }
    return { success: false, message: `连接失败: ${errorDetail}` };
  } catch (err: unknown) {
    if (err instanceof Error && err.name === "AbortError") {
      return { success: false, message: "连接超时：请检查服务地址是否可达" };
    }
    const msg = err instanceof Error ? err.message : "未知错误";
    return { success: false, message: `连接失败: ${msg}` };
  }
}
