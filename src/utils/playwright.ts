/**
 * Playwright MCP 浏览器自动化工具模块
 * 通过 Tauri IPC 管理本地 Playwright MCP 服务器进程（有头浏览器）
 * 支持 AI 自主构建浏览器操作指令的多轮交互框架
 */

import { invoke } from "@tauri-apps/api/core";

/** Playwright MCP 配置数据结构 */
export interface PlaywrightConfig {
  /** 是否启用 Playwright（设置面板中的总开关） */
  enabled: boolean;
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

/** JSON-RPC 请求 ID 自增计数器 */
let rpcIdCounter = 0;

/** 每个模型槽位最大浏览器操作轮数 */
export const MAX_BROWSER_ROUNDS = 10;

/* ===== 进程生命周期管理（通过 Tauri IPC） ===== */

/**
 * 启动 Playwright MCP 服务器进程（有头浏览器模式）
 * @returns 成功/失败消息
 */
export async function startPlaywrightServer(): Promise<{ success: boolean; message: string }> {
  try {
    const msg = await invoke<string>("playwright_start");
    return { success: true, message: msg };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, message: `启动失败: ${msg}` };
  }
}

/**
 * 停止 Playwright MCP 服务器进程
 */
export async function stopPlaywrightServer(): Promise<{ success: boolean; message: string }> {
  try {
    const msg = await invoke<string>("playwright_stop");
    return { success: true, message: msg };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, message: `停止失败: ${msg}` };
  }
}

/**
 * 检测 Playwright MCP 进程是否正在运行
 */
export async function isPlaywrightRunning(): Promise<boolean> {
  try {
    return await invoke<boolean>("playwright_is_running");
  } catch {
    return false;
  }
}

/**
 * 检测 Playwright MCP 服务连接状态
 * 尝试启动进程并初始化 MCP 会话，验证 npx + @playwright/mcp 是否可用
 * @returns 成功/失败结果及消息
 */
export async function testPlaywrightConnection(): Promise<{ success: boolean; message: string }> {
  try {
    // 尝试启动进程
    const startResult = await startPlaywrightServer();
    if (!startResult.success) {
      return startResult;
    }

    // 等待进程就绪（给予 npx 解析/启动时间）
    await new Promise((resolve) => setTimeout(resolve, 5000));

    // 尝试 MCP 初始化握手
    const initResult = await mcpRequest("initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "mangonext", version: "0.1.0" },
    });

    if (initResult) {
      return { success: true, message: "Playwright MCP 服务连接正常（有头浏览器已就绪）" };
    }
    return { success: true, message: "Playwright MCP 服务已启动" };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("npx") || msg.includes("ENOENT") || msg.includes("不是内部")) {
      return { success: false, message: "未找到 npx 命令，请确保已安装 Node.js 并加入 PATH" };
    }
    if (msg.includes("超时")) {
      return { success: false, message: "连接超时，请检查网络或 Node.js 环境" };
    }
    return { success: false, message: `连接失败: ${msg}` };
  }
}

/* ===== MCP JSON-RPC 通信 ===== */

/**
 * 发送 MCP JSON-RPC 请求到 Playwright 进程并等待响应
 * @param method RPC 方法名
 * @param params 方法参数
 * @returns 解析后的 result 字段
 */
async function mcpRequest(
  method: string,
  params?: Record<string, unknown>
): Promise<unknown> {
  const body: McpJsonRpcRequest = {
    jsonrpc: "2.0",
    id: ++rpcIdCounter,
    method,
    ...(params ? { params } : {}),
  };

  const responseStr = await invoke<string>("playwright_send", {
    message: JSON.stringify(body),
  });

  if (!responseStr || !responseStr.trim()) {
    throw new Error("Playwright MCP 返回空响应");
  }

  const data = JSON.parse(responseStr) as McpJsonRpcResponse;
  if (data.error) {
    throw new Error(`Playwright MCP 错误: ${data.error.message}`);
  }
  return data.result;
}

/**
 * 初始化 MCP 会话（在首次使用前调用）
 */
export async function initializeMcpSession(): Promise<void> {
  await mcpRequest("initialize", {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "mangonext", version: "0.1.0" },
  });
}

/**
 * 调用 Playwright MCP 工具
 * @param toolName 工具名称（如 browser_navigate、browser_click 等）
 * @param args 工具参数
 * @returns 工具执行结果文本
 */
export async function callPlaywrightTool(
  toolName: string,
  args: Record<string, unknown>
): Promise<string> {
  const result = await mcpRequest("tools/call", {
    name: toolName,
    arguments: args,
  });

  // MCP 工具返回格式：{ content: [{ type: "text", text: "..." }] }
  if (result && typeof result === "object") {
    const res = result as Record<string, unknown>;
    if (Array.isArray(res.content)) {
      const texts: string[] = [];
      for (const item of res.content) {
        if (item && typeof item === "object") {
          const it = item as Record<string, unknown>;
          if (it.type === "text" && typeof it.text === "string") {
            texts.push(it.text);
          }
        }
      }
      if (texts.length > 0) return texts.join("\n");
    }
  }

  return JSON.stringify(result, null, 2);
}

/* ===== 多轮浏览器操作框架（AI 自主构建操作指令） ===== */

/** AI 浏览器操作请求解析结果 */
export interface BrowserActionParseResult {
  /** 是否包含浏览器操作请求 */
  hasAction: boolean;
  /** 工具名称（hasAction 为 true 时有效） */
  tool: string;
  /** 工具参数 */
  args: Record<string, unknown>;
}

/**
 * 生成附加在用户消息后的浏览器操作能力指令
 * 告知模型可以请求浏览器操作，并规定交互格式
 * @param remainingRounds 剩余可用操作轮数
 * @returns 浏览器操作指令文本
 */
export function formatBrowserInstruction(remainingRounds: number): string {
  return (
    "\n\n[你拥有浏览器自动化操作能力（Playwright 有头浏览器）。如果你认为需要操作浏览器来完成任务，" +
    "请仅输出以下格式的浏览器操作请求（不要输出其他任何内容）：\n" +
    '[BROWSER_ACTION]{"tool":"工具名","args":{参数}}[/BROWSER_ACTION]\n\n' +
    "可用工具：\n" +
    '- browser_navigate: 导航到URL。参数: {"url":"https://..."}\n' +
    '- browser_click: 点击元素。参数: {"element":"元素描述","ref":"元素引用ID"}\n' +
    '- browser_type: 在输入框中输入文字。参数: {"element":"元素描述","ref":"元素引用ID","text":"要输入的文字"}\n' +
    '- browser_screenshot: 截取当前页面截图。参数: {}\n' +
    '- browser_snapshot: 获取页面无障碍快照（含元素引用ID）。参数: {}\n' +
    '- browser_hover: 悬停在元素上。参数: {"element":"元素描述","ref":"元素引用ID"}\n' +
    '- browser_select_option: 选择下拉选项。参数: {"element":"元素描述","ref":"元素引用ID","values":["选项值"]}\n' +
    '- browser_press_key: 按下键盘按键。参数: {"key":"Enter"}\n' +
    '- browser_scroll: 滚动页面。参数: {"direction":"down","amount":3}\n' +
    '- browser_wait: 等待指定时间。参数: {"time":2000}\n' +
    '- browser_go_back: 后退。参数: {}\n' +
    '- browser_go_forward: 前进。参数: {}\n' +
    '- browser_tab_new: 新建标签页。参数: {"url":"https://..."}\n' +
    '- browser_tab_list: 列出所有标签页。参数: {}\n' +
    '- browser_tab_select: 切换标签页。参数: {"index":0}\n' +
    '- browser_tab_close: 关闭标签页。参数: {"index":0}\n\n' +
    "规则：\n" +
    "- 建议先用 browser_snapshot 获取页面结构和元素引用ID，再进行精确操作\n" +
    "- 操作完成后会返回执行结果，你可以据此决定下一步操作\n" +
    `- 你最多还可以进行 ${remainingRounds} 轮浏览器操作\n` +
    "- 如果你认为任务已完成或不需要浏览器操作，请直接输出最终回答\n" +
    "- 每次仅输出一个操作请求或直接回答，不要混合输出]"
  );
}

/**
 * 解析模型回复中的浏览器操作请求
 * 检测 [BROWSER_ACTION]...[/BROWSER_ACTION] 标记并提取操作信息
 * @param response 模型的完整回复文本
 * @returns 解析结果
 */
export function parseBrowserAction(response: string): BrowserActionParseResult {
  const match = response.match(/\[BROWSER_ACTION\]([\s\S]*?)\[\/BROWSER_ACTION\]/);
  if (match && match[1].trim()) {
    try {
      const parsed = JSON.parse(match[1].trim()) as { tool?: string; args?: Record<string, unknown> };
      if (parsed.tool) {
        return {
          hasAction: true,
          tool: parsed.tool,
          args: parsed.args ?? {},
        };
      }
    } catch {
      // JSON 解析失败，尝试容错处理
      console.warn("[Playwright] 浏览器操作 JSON 解析失败:", match[1]);
    }
  }
  return { hasAction: false, tool: "", args: {} };
}

/**
 * 将浏览器操作结果格式化为以用户身份发送的消息
 * @param toolResult 工具执行结果文本
 * @param toolName 本轮使用的工具名
 * @param round 当前操作轮次
 * @param remainingRounds 剩余操作轮数
 * @returns 格式化后的结果文本
 */
export function formatBrowserResult(
  toolResult: string,
  toolName: string,
  round: number,
  remainingRounds: number
): string {
  const header = `[浏览器操作结果（第 ${round} 轮，工具：${toolName}）：]\n`;
  // 截断过长的结果（如截图 base64）
  const truncated = toolResult.length > 5000
    ? toolResult.slice(0, 5000) + "\n...(结果已截断)"
    : toolResult;
  const footer =
    remainingRounds > 0
      ? `\n\n[以上是操作结果。你可以继续操作（剩余 ${remainingRounds} 轮），` +
        `如需继续请仅输出 [BROWSER_ACTION]{"tool":"...","args":{...}}[/BROWSER_ACTION]，否则直接输出最终回答。]`
      : `\n\n[以上是操作结果。操作轮次已用完，请结合所有操作结果，直接输出最终回答。]`;

  return header + truncated + footer;
}
