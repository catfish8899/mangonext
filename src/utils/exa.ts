/**
 * Exa MCP 网络搜索工具模块
 * 通过 MCP（Model Context Protocol）协议连接 Exa 远程 MCP 服务器
 * 支持 web_search_exa / web_fetch_exa 工具调用
 * 认证方式：API Key（x-api-key 头部）
 * MCP 地址：https://mcp.exa.ai/mcp
 */

/* Tauri HTTP 插件：绕过 WebView CORS 限制 */
import { fetch } from "@tauri-apps/plugin-http";

/** Exa MCP 配置数据结构 */
export interface ExaConfig {
  /** 是否启用 Exa（设置面板中的总开关） */
  enabled: boolean;
  /** Exa API 密钥（从 dashboard.exa.ai 获取） */
  apiKey: string;
}

/** Exa 搜索结果条目 */
export interface ExaSearchResult {
  title: string;
  url: string;
  /** 搜索结果摘要/内容片段 */
  text: string;
}

/** MCP JSON-RPC 请求结构 */
interface McpJsonRpcRequest {
  jsonrpc: "2.0";
  id: number;
  method: string;
  params?: Record<string, unknown>;
}

/** MCP JSON-RPC 响应结构 */
interface McpJsonRpcResponse {
  jsonrpc: "2.0";
  id: number;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

/** Exa MCP 服务器地址 */
const EXA_MCP_URL = "https://mcp.exa.ai/mcp";

/** 请求超时（毫秒） */
const REQUEST_TIMEOUT = 20000;

/** JSON-RPC 请求 ID 自增计数器 */
let rpcIdCounter = 0;

/**
 * 发送 MCP JSON-RPC 请求到 Exa 服务器
 * @param apiKey Exa API 密钥
 * @param method RPC 方法名
 * @param params 方法参数
 * @returns 解析后的 result 字段
 */
async function mcpRequest(
  apiKey: string,
  method: string,
  params?: Record<string, unknown>
): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);

  const body: McpJsonRpcRequest = {
    jsonrpc: "2.0",
    id: ++rpcIdCounter,
    method,
    ...(params ? { params } : {}),
  };

  try {
    const res = await fetch(EXA_MCP_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "x-api-key": apiKey.trim(),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        throw new Error("Exa API 密钥无效或已过期");
      }
      throw new Error(`Exa MCP 请求失败 (HTTP ${res.status})`);
    }

    const contentType = res.headers.get("content-type") || "";

    // 处理 SSE 响应格式
    if (contentType.includes("text/event-stream")) {
      const text = await res.text();
      return parseSseResponse(text);
    }

    // 标准 JSON 响应
    const data = (await res.json()) as McpJsonRpcResponse;
    if (data.error) {
      throw new Error(`Exa MCP 错误: ${data.error.message}`);
    }
    return data.result;
  } catch (err) {
    clearTimeout(timeout);
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error("Exa MCP 请求超时");
    }
    throw err;
  }
}

/**
 * 解析 SSE 格式的 MCP 响应
 * 从 event-stream 文本中提取 JSON-RPC 结果
 */
function parseSseResponse(text: string): unknown {
  // SSE 格式：每行 "data: {...}" 或 "event: ..."
  const lines = text.split("\n");
  for (const line of lines) {
    if (line.startsWith("data: ")) {
      const jsonStr = line.slice(6).trim();
      if (jsonStr) {
        try {
          const data = JSON.parse(jsonStr) as McpJsonRpcResponse;
          if (data.error) {
            throw new Error(`Exa MCP 错误: ${data.error.message}`);
          }
          if (data.result !== undefined) {
            return data.result;
          }
        } catch (e) {
          if (e instanceof SyntaxError) continue;
          throw e;
        }
      }
    }
  }
  throw new Error("Exa MCP 响应解析失败：未找到有效结果");
}

/**
 * 检测 Exa MCP 服务连接状态
 * 通过初始化 MCP 会话验证 API 密钥是否有效
 * @returns 成功/失败结果及消息
 */
export async function testExaConnection(
  apiKey: string
): Promise<{ success: boolean; message: string }> {
  if (!apiKey.trim()) {
    return { success: false, message: "API 密钥不能为空" };
  }
  try {
    // 尝试初始化 MCP 会话
    const result = await mcpRequest(apiKey, "initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "mangonext", version: "0.1.0" },
    });
    if (result) {
      return { success: true, message: "Exa MCP 服务连接正常，API 密钥有效" };
    }
    return { success: true, message: "Exa MCP 服务连接正常" };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "未知错误";
    if (msg.includes("密钥无效") || msg.includes("401") || msg.includes("403")) {
      return { success: false, message: "API 密钥无效或已过期，请检查后重试" };
    }
    if (msg.includes("超时")) {
      return { success: false, message: "连接超时，请检查网络后重试" };
    }
    return { success: false, message: `连接失败: ${msg}` };
  }
}

/**
 * 调用 Exa MCP 的 web_search_exa 工具进行网络搜索
 * @param apiKey Exa API 密钥
 * @param query 搜索关键词
 * @param numResults 最大返回结果数（默认 5）
 * @returns 搜索结果列表
 */
export async function exaSearch(
  apiKey: string,
  query: string,
  numResults = 5
): Promise<ExaSearchResult[]> {
  const result = await mcpRequest(apiKey, "tools/call", {
    name: "web_search_exa",
    arguments: {
      query,
      numResults,
    },
  });

  return parseExaSearchResult(result);
}

/**
 * 解析 Exa MCP web_search_exa 工具返回的结果
 * MCP 工具调用返回格式：{ content: [{ type: "text", text: "..." }] }
 */
function parseExaSearchResult(result: unknown): ExaSearchResult[] {
  if (!result || typeof result !== "object") return [];

  const res = result as Record<string, unknown>;

  // MCP 工具调用标准返回格式：{ content: [{ type: "text", text: "..." }] }
  if (Array.isArray(res.content)) {
    const texts: string[] = [];
    for (const item of res.content) {
      if (item && typeof item === "object" && (item as Record<string, unknown>).type === "text") {
        const text = (item as Record<string, unknown>).text;
        if (typeof text === "string") texts.push(text);
      }
    }
    // 尝试从文本中解析结构化搜索结果
    return parseSearchText(texts.join("\n"));
  }

  // 兼容直接返回结果数组的情况
  if (Array.isArray(res.results)) {
    return (res.results as Array<Record<string, unknown>>).map((r) => ({
      title: String(r.title || ""),
      url: String(r.url || ""),
      text: String(r.text || r.snippet || r.description || ""),
    }));
  }

  return [];
}

/**
 * 从 Exa 返回的纯文本中解析搜索结果
 * Exa 可能以格式化文本形式返回搜索结果
 */
function parseSearchText(text: string): ExaSearchResult[] {
  if (!text.trim()) return [];

  const results: ExaSearchResult[] = [];

  // 尝试解析 JSON 格式的文本
  try {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) {
      return parsed.map((item: Record<string, unknown>) => ({
        title: String(item.title || ""),
        url: String(item.url || ""),
        text: String(item.text || item.snippet || item.description || ""),
      }));
    }
    if (parsed && typeof parsed === "object" && Array.isArray(parsed.results)) {
      return (parsed.results as Array<Record<string, unknown>>).map((r) => ({
        title: String(r.title || ""),
        url: String(r.url || ""),
        text: String(r.text || r.snippet || r.description || ""),
      }));
    }
  } catch {
    // 非 JSON，按文本格式解析
  }

  // 按段落分割，尝试提取标题和 URL
  const blocks = text.split(/\n{2,}/);
  for (const block of blocks) {
    const lines = block.trim().split("\n");
    if (lines.length === 0) continue;

    let title = "";
    let url = "";
    let content = "";

    for (const line of lines) {
      const urlMatch = line.match(/https?:\/\/[^\s]+/);
      if (urlMatch && !url) {
        url = urlMatch[0];
      }
      if (!title && line.trim() && !line.startsWith("http")) {
        title = line.replace(/^[#\-*\d.]+\s*/, "").trim();
      }
      if (line.trim() && line !== title && !line.startsWith("http")) {
        content += (content ? "\n" : "") + line.trim();
      }
    }

    if (title || url || content) {
      results.push({
        title: title || url || "搜索结果",
        url: url || "",
        text: content || title,
      });
    }
  }

  // 如果解析失败但有内容，作为单条结果返回
  if (results.length === 0 && text.trim()) {
    results.push({
      title: "Exa 搜索结果",
      url: "",
      text: text.slice(0, 2000),
    });
  }

  return results;
}

/**
 * 将 Exa 搜索结果格式化为以用户身份发送的搜索结果消息
 * 与 Tavily 的多轮搜索框架兼容
 * @param results Exa 搜索结果
 * @param query 本轮使用的搜索关键词
 * @param round 当前搜索轮次
 * @param remainingRounds 剩余搜索轮数
 * @returns 格式化后的搜索结果文本
 */
export function formatExaSearchResults(
  results: ExaSearchResult[],
  query: string,
  round: number,
  remainingRounds: number
): string {
  if (results.length === 0) {
    return (
      `[Exa 搜索结果（第 ${round} 轮，关键词："${query}"）：未找到相关结果。]\n\n` +
      `[请基于已有信息和自身知识继续回答。` +
      (remainingRounds > 0
        ? `你还可以进行 ${remainingRounds} 轮搜索，如需搜索请输出 [SEARCH]关键词[/SEARCH]，否则直接回答。]`
        : `搜索轮次已用完，请直接输出最终回答。]`)
    );
  }

  const sections = results.map(
    (r, i) => `[${i + 1}] ${r.title}\n来源: ${r.url}\n${r.text}`
  );

  const header = `[Exa 搜索结果（第 ${round} 轮，关键词："${query}"）：]\n`;
  const footer =
    remainingRounds > 0
      ? `\n\n[以上是搜索结果。你可以基于这些信息回答，也可以继续搜索（剩余 ${remainingRounds} 轮）。` +
        `如需继续搜索请仅输出 [SEARCH]关键词[/SEARCH]，否则直接输出最终回答。]`
      : `\n\n[以上是搜索结果。搜索轮次已用完，请结合所有搜索结果和你的知识，直接输出最终回答。]`;

  return header + sections.join("\n\n") + footer;
}
