/**
 * Ollama 本地服务 API 工具模块
 * 通过 Ollama REST API（默认 localhost:11434）检测在线状态、获取模型列表
 */

/** Ollama 默认服务地址 */
const OLLAMA_BASE_URL = "http://localhost:11434";

/** 请求超时时间（毫秒） */
const REQUEST_TIMEOUT = 5000;

/** Ollama 模型信息 */
export interface OllamaModel {
  /** 模型完整名称（含标签，如 llama3:8b） */
  name: string;
  /** 模型大小（字节） */
  size: number;
  /** 最后修改时间 */
  modified_at: string;
}

/** Ollama 服务状态 */
export type OllamaStatus = "online" | "offline" | "checking";

/**
 * 带超时的 fetch 封装
 */
async function fetchWithTimeout(url: string, timeout: number = REQUEST_TIMEOUT): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(url, { signal: controller.signal });
    return res;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 检测 Ollama 服务是否在线
 * @returns true 表示在线，false 表示离线或不可达
 */
export async function checkOllamaStatus(): Promise<boolean> {
  try {
    const res = await fetchWithTimeout(`${OLLAMA_BASE_URL}/api/tags`);
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * 获取已下载的 Ollama 模型列表
 * @returns 模型数组；若服务不在线则返回空数组
 */
export async function fetchOllamaModels(): Promise<OllamaModel[]> {
  try {
    const res = await fetchWithTimeout(`${OLLAMA_BASE_URL}/api/tags`);
    if (!res.ok) return [];
    const data = await res.json();
    return (data.models ?? []) as OllamaModel[];
  } catch {
    return [];
  }
}

/** Ollama 对话消息格式（支持多模态 images 字段） */
export interface OllamaChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
  /** 图片附件（base64 编码，不含 data URL 前缀），仅支持视觉模型 */
  images?: string[];
}

/** 流式对话回调：每收到一段新内容时调用 */
export type StreamCallback = (chunk: string, fullText: string) => void;

/**
 * 调用 Ollama /api/chat 接口进行流式对话
 * @param model 模型名称（如 llama3:8b）
 * @param messages 对话历史消息数组
 * @param onChunk 每收到一段增量文本时的回调
 * @param signal 可选的 AbortSignal，用于取消请求
 * @returns 完整的助手回复文本
 */
export async function streamOllamaChat(
  model: string,
  messages: OllamaChatMessage[],
  onChunk: StreamCallback,
  signal?: AbortSignal
): Promise<string> {
  const res = await fetch(`${OLLAMA_BASE_URL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, messages, stream: true }),
    signal,
  });

  if (!res.ok) {
    throw new Error(`Ollama 请求失败: ${res.status} ${res.statusText}`);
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
    // Ollama 流式返回 NDJSON（每行一个 JSON 对象）
    const lines = buffer.split("\n");
    // 最后一行可能不完整，留在 buffer 中
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const json = JSON.parse(trimmed);
        const content: string = json.message?.content ?? "";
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
    try {
      const json = JSON.parse(buffer.trim());
      const content: string = json.message?.content ?? "";
      if (content) {
        fullText += content;
        onChunk(content, fullText);
      }
    } catch {
      // 忽略
    }
  }

  return fullText;
}

/**
 * 格式化模型大小为可读字符串
 */
export function formatModelSize(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) {
    return (bytes / (1024 * 1024 * 1024)).toFixed(1) + " GB";
  }
  if (bytes >= 1024 * 1024) {
    return (bytes / (1024 * 1024)).toFixed(0) + " MB";
  }
  return (bytes / 1024).toFixed(0) + " KB";
}
