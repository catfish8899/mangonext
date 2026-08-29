/**
 * Tavily 网络搜索工具模块
 * 封装 Tavily Search API 调用、连接状态检测
 * 支持模型自主构建搜索提示词的多轮搜索框架
 */

/* Tauri HTTP 插件：绕过 WebView CORS 限制 */
import { fetch } from "@tauri-apps/plugin-http";

/** Tavily MCP 配置数据结构 */
export interface TavilyConfig {
  /** 是否启用 Tavily（设置面板中的总开关） */
  enabled: boolean;
  /** Tavily API 密钥 */
  apiKey: string;
}

/** Tavily 搜索结果条目 */
export interface TavilySearchResult {
  title: string;
  url: string;
  content: string;
  score: number;
}

/** Tavily 搜索 API 响应 */
interface TavilySearchResponse {
  query: string;
  answer?: string;
  results: TavilySearchResult[];
}

/** Tavily API 端点 */
const TAVILY_API_URL = "https://api.tavily.com/search";

/** 每个模型槽位最大搜索轮数 */
export const MAX_SEARCH_ROUNDS = 3;

/**
 * 检测 Tavily 服务连接状态
 * 使用一个简单查询验证 API 密钥是否有效
 * @returns 成功/失败结果及消息
 */
export async function testTavilyConnection(
  apiKey: string
): Promise<{ success: boolean; message: string }> {
  if (!apiKey.trim()) {
    return { success: false, message: "API 密钥不能为空" };
  }
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    const res = await fetch(TAVILY_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: apiKey.trim(),
        query: "test",
        max_results: 1,
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (res.ok) {
      return { success: true, message: "Tavily 服务连接正常，API 密钥有效" };
    }
    if (res.status === 401 || res.status === 403) {
      return { success: false, message: "API 密钥无效或已过期，请检查后重试" };
    }
    return { success: false, message: `服务异常 (HTTP ${res.status})，请稍后重试` };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return { success: false, message: "连接超时，请检查网络后重试" };
    }
    return { success: false, message: "网络连接失败，请检查网络设置" };
  }
}

/**
 * 调用 Tavily 搜索 API 获取网络搜索结果
 * @param apiKey Tavily API 密钥
 * @param query 搜索关键词（由模型构建）
 * @param maxResults 最大返回结果数（默认 5）
 * @returns 搜索结果列表
 */
export async function tavilySearch(
  apiKey: string,
  query: string,
  maxResults = 5
): Promise<TavilySearchResult[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const res = await fetch(TAVILY_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: apiKey.trim(),
        query,
        max_results: maxResults,
        include_answer: false,
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!res.ok) {
      throw new Error(`Tavily 搜索失败 (HTTP ${res.status})`);
    }

    const data = (await res.json()) as TavilySearchResponse;
    return data.results ?? [];
  } catch (err) {
    clearTimeout(timeout);
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error("Tavily 搜索超时");
    }
    throw err;
  }
}

/* ===== 多轮搜索框架（模型自主构建搜索提示词） ===== */

/**
 * 生成附加在用户消息后的搜索能力指令
 * 告知模型可以请求网络搜索，并规定交互格式
 * 注意：此指令以用户身份追加在用户消息后面，而非放入系统提示词
 * @param remainingRounds 剩余可用搜索轮数
 * @returns 搜索指令文本
 */
export function formatSearchInstruction(remainingRounds: number): string {
  return (
    "\n\n[你拥有网络搜索能力。如果你认为需要搜索网络来获取最新或补充信息以更好地回答，" +
    "请仅输出以下格式的搜索请求（不要输出其他任何内容）：\n" +
    "[SEARCH]你的搜索关键词[/SEARCH]\n\n" +
    "规则：\n" +
    "- 搜索关键词应当精准、简洁，由你根据上下文自主构建\n" +
    `- 你最多还可以进行 ${remainingRounds} 轮搜索\n` +
    "- 如果你认为不需要搜索（已有足够信息可以回答），请直接输出最终回答\n" +
    "- 每次仅输出一个搜索请求或直接回答，不要混合输出]"
  );
}

/** 搜索请求解析结果 */
export interface SearchRequestParseResult {
  /** 是否包含搜索请求 */
  hasSearch: boolean;
  /** 提取的搜索关键词（hasSearch 为 true 时有效） */
  query: string;
}

/**
 * 解析模型回复中的搜索请求
 * 检测 [SEARCH]...[/SEARCH] 标记并提取搜索关键词
 * @param response 模型的完整回复文本
 * @returns 解析结果：是否包含搜索请求及关键词
 */
export function parseSearchRequest(response: string): SearchRequestParseResult {
  const match = response.match(/\[SEARCH\]([\s\S]*?)\[\/SEARCH\]/);
  if (match && match[1].trim()) {
    return { hasSearch: true, query: match[1].trim() };
  }
  return { hasSearch: false, query: "" };
}

/**
 * 将 Tavily 搜索结果格式化为以用户身份发送的搜索结果消息
 * 符合经典行动框架中「工具结果以用户身份回传」的互动关系
 * @param results Tavily 搜索结果
 * @param query 本轮使用的搜索关键词
 * @param round 当前搜索轮次
 * @param remainingRounds 剩余搜索轮数
 * @returns 格式化后的搜索结果文本（作为 user 角色消息发送）
 */
export function formatSearchResults(
  results: TavilySearchResult[],
  query: string,
  round: number,
  remainingRounds: number
): string {
  if (results.length === 0) {
    return (
      `[搜索结果（第 ${round} 轮，关键词："${query}"）：未找到相关结果。]\n\n` +
      `[请基于已有信息和自身知识继续回答。` +
      (remainingRounds > 0
        ? `你还可以进行 ${remainingRounds} 轮搜索，如需搜索请输出 [SEARCH]关键词[/SEARCH]，否则直接回答。]`
        : `搜索轮次已用完，请直接输出最终回答。]`)
    );
  }

  const sections = results.map(
    (r, i) => `[${i + 1}] ${r.title}\n来源: ${r.url}\n${r.content}`
  );

  const header = `[搜索结果（第 ${round} 轮，关键词："${query}"）：]\n`;
  const footer =
    remainingRounds > 0
      ? `\n\n[以上是搜索结果。你可以基于这些信息回答，也可以继续搜索（剩余 ${remainingRounds} 轮）。` +
        `如需继续搜索请仅输出 [SEARCH]关键词[/SEARCH]，否则直接输出最终回答。]`
      : `\n\n[以上是搜索结果。搜索轮次已用完，请结合所有搜索结果和你的知识，直接输出最终回答。]`;

  return header + sections.join("\n\n") + footer;
}
