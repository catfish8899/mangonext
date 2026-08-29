/**
 * MinerU 文档解析工具模块
 * 支持将 PDF、图片、Office 文档等解析为结构化 Markdown 文本
 * 认证方式：API Token（Bearer 头部，从 mineru.net/apiManage/docs 获取）
 *
 * 解析流程（Agent 轻量解析 API，免登录 IP 限频）：
 * 1. 调用 /api/v1/agent/parse/file 获取签名上传 URL + task_id
 * 2. PUT 上传文件二进制到签名 URL
 * 3. 轮询 /api/v1/agent/parse/{task_id} 直到解析完成
 * 4. 获取 markdown_url 并下载解析结果
 *
 * 连接检测（精准解析 API，需令牌）：
 * 通过 /api/v4/extract/task 验证令牌有效性
 *
 * ❗ 网络层说明：
 * 所有 HTTP 请求通过 Tauri Rust 后端代理发起（mineru_http_request 命令），
 * 彻底绕过 WebView 层的 Origin/UA 头注入，避免 MinerU WAF 返回 403。
 */

/* Tauri IPC：调用 Rust 后端 HTTP 代理命令 */
import { invoke } from "@tauri-apps/api/core";

/** MinerU 配置数据结构 */
export interface MineruConfig {
  /** 是否启用 MinerU（设置面板中的总开关） */
  enabled: boolean;
  /** MinerU API 令牌（从 mineru.net/apiManage/docs 获取） */
  apiToken: string;
}

/** MinerU Agent 轻量解析 API 基础地址 */
const MINERU_AGENT_API_BASE = "https://mineru.net/api/v1/agent";

/* ===== Rust 后端 HTTP 代理封装 ===== */

/** Rust 后端返回的响应结构 */
interface RustHttpResponse {
  status: number;
  body: string;
}

/** 前端封装的响应对象（模拟 fetch Response 接口） */
interface MineruResponse {
  status: number;
  ok: boolean;
  json: () => Promise<any>;
  text: () => Promise<string>;
}

/**
 * 通过 Rust 后端代理发起 HTTP 请求
 * 彻底绕过 WebView 层的 Origin / User-Agent 头注入，解决 MinerU WAF 403 拦截
 */
async function mineruFetch(
  url: string,
  options: {
    method?: string;
    headers?: Record<string, string>;
    body?: string | Blob;
  } = {}
): Promise<MineruResponse> {
  let bodyBase64: string | undefined;

  if (options.body) {
    if (typeof options.body === "string") {
      // 字符串体（JSON）→ 转 base64
      bodyBase64 = btoa(unescape(encodeURIComponent(options.body)));
    } else {
      // Blob 体（文件二进制）→ ArrayBuffer → base64
      const buf = await options.body.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = "";
      for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      bodyBase64 = btoa(binary);
    }
  }

  const resultStr = await invoke<string>("mineru_http_request", {
    method: options.method || "GET",
    url,
    headers: options.headers ? JSON.stringify(options.headers) : undefined,
    bodyBase64,
  });

  const resp: RustHttpResponse = JSON.parse(resultStr);

  return {
    status: resp.status,
    ok: resp.status >= 200 && resp.status < 300,
    json: async () => JSON.parse(resp.body),
    text: async () => resp.body,
  };
}

/** 文档解析最大等待时间（毫秒） */
const PARSE_TIMEOUT = 120000;

/** 轮询间隔（毫秒） */
const POLL_INTERVAL = 3000;

/** 支持 MinerU 解析的文件 MIME 类型与扩展名映射 */
const SUPPORTED_EXTENSIONS: Record<string, string> = {
  "application/pdf": ".pdf",
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "image/bmp": ".bmp",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": ".pptx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
  "application/msword": ".doc",
  "application/vnd.ms-powerpoint": ".ppt",
  "application/vnd.ms-excel": ".xls",
};

/**
 * 判断文件 MIME 类型是否支持 MinerU 解析
 */
export function isMineruSupportedType(mimeType: string): boolean {
  return mimeType in SUPPORTED_EXTENSIONS;
}

/**
 * 根据 MIME 类型获取文件扩展名
 */
function getExtension(mimeType: string): string {
  return SUPPORTED_EXTENSIONS[mimeType] || "";
}

/**
 * 检测 MinerU API 令牌有效性
 * 通过精准解析 API 端点验证令牌（而非 MCP 域，因部分令牌无 MCP 域权限）
 * @returns 成功/失败结果及消息
 */
export async function testMineruConnection(
  apiToken: string
): Promise<{ success: boolean; message: string }> {
  if (!apiToken.trim()) {
    return { success: false, message: "API 令牌不能为空" };
  }
  try {
    // 使用精准解析 API 验证令牌（发送一个轻量请求，仅验证认证是否通过）
    const res = await mineruFetch("https://mineru.net/api/v4/extract/task", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${apiToken.trim()}`,
      },
      body: JSON.stringify({
        url: "https://cdn-mineru.openxlab.org.cn/demo/example.pdf",
        model_version: "pipeline",
      }),
    });

    const data = await res.json() as {
      code: number;
      msg: string;
      msgCode?: string;
      data?: { task_id?: string };
    };

    if (data.code === 0) {
      return {
        success: true,
        message: "API 令牌有效，MinerU 文档解析服务可用（精准解析 + Agent 轻量解析）",
      };
    }

    // 令牌无效或认证失败
    if (res.status === 401 || res.status === 403) {
      return {
        success: false,
        message: `API 令牌无效或已过期: ${data.msg || `HTTP ${res.status}`}`,
      };
    }

    // 其他业务错误（令牌可能有效但请求被拒绝，如频率限制）
    if (data.msgCode === "C1114") {
      return {
        success: false,
        message: `令牌权限不足: ${data.msg}。请在 mineru.net 重新创建包含 API 解析权限的令牌`,
      };
    }

    // 其他错误但令牌本身可能有效（如参数错误等）
    return {
      success: false,
      message: `验证失败: ${data.msg || `HTTP ${res.status}`}`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, message: `连接失败: ${msg}` };
  }
}

/**
 * 将 base64 Data URL 转换为 Blob 对象
 */
function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(",");
  const mimeMatch = header.match(/data:([^;]+)/);
  const mimeType = mimeMatch ? mimeMatch[1] : "application/octet-stream";
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

/** 文档解析进度回调 */
export type ParseProgressCallback = (state: string) => void;

/**
 * 解析单个文档文件为 Markdown 文本
 * 使用 MinerU Agent 轻量解析 API（文件上传模式）
 * @param fileName 文件名（含扩展名）
 * @param fileBlob 文件 Blob 数据
 * @param onProgress 进度回调（可选）
 * @returns 解析后的 Markdown 文本
 */
export async function parseDocumentToMarkdown(
  fileName: string,
  fileBlob: Blob,
  onProgress?: ParseProgressCallback
): Promise<string> {
  // 第一步：获取签名上传 URL
  onProgress?.("正在创建解析任务...");
  const createRes = await mineruFetch(`${MINERU_AGENT_API_BASE}/parse/file`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      file_name: fileName,
      language: "ch",
      enable_table: true,
      is_ocr: false,
      enable_formula: true,
    }),
  });

  if (!createRes.ok) {
    if (createRes.status === 429) {
      throw new Error("MinerU 请求频率超限，请稍后重试");
    }
    throw new Error(`MinerU 创建任务失败 (HTTP ${createRes.status})`);
  }

  const createData = await createRes.json();
  if (createData.code !== 0) {
    throw new Error(`MinerU 创建任务失败: ${createData.msg || "未知错误"}`);
  }

  const taskId: string = createData.data.task_id;
  const fileUrl: string = createData.data.file_url;

  // 第二步：PUT 上传文件到签名 URL
  onProgress?.("正在上传文件...");
  const uploadRes = await mineruFetch(fileUrl, {
    method: "PUT",
    body: fileBlob,
  });

  if (!uploadRes.ok) {
    throw new Error(`MinerU 文件上传失败 (HTTP ${uploadRes.status})`);
  }

  // 第三步：轮询等待解析完成
  onProgress?.("正在解析文档...");
  const startTime = Date.now();

  while (Date.now() - startTime < PARSE_TIMEOUT) {
    await sleep(POLL_INTERVAL);

    const pollRes = await mineruFetch(`${MINERU_AGENT_API_BASE}/parse/${taskId}`, {
      headers: { Accept: "application/json" },
    });
    if (!pollRes.ok) {
      throw new Error(`MinerU 查询任务状态失败 (HTTP ${pollRes.status})`);
    }

    const pollData = await pollRes.json();
    if (pollData.code !== 0) {
      throw new Error(`MinerU 查询失败: ${pollData.msg || "未知错误"}`);
    }

    const state: string = pollData.data.state;

    switch (state) {
      case "done": {
        // 第四步：下载 Markdown 结果
        onProgress?.("正在获取解析结果...");
        const markdownUrl: string = pollData.data.markdown_url;
        const mdRes = await mineruFetch(markdownUrl);
        if (!mdRes.ok) {
          throw new Error("MinerU 解析结果下载失败");
        }
        return await mdRes.text();
      }
      case "failed": {
        const errMsg = pollData.data.err_msg || "未知解析错误";
        throw new Error(`MinerU 文档解析失败: ${errMsg}`);
      }
      case "waiting-file":
        onProgress?.("等待文件上传确认...");
        break;
      case "uploading":
        onProgress?.("文件下载中...");
        break;
      case "pending":
        onProgress?.("排队中...");
        break;
      case "running":
        onProgress?.("正在解析文档...");
        break;
      default:
        onProgress?.(`处理中 (${state})...`);
    }
  }

  throw new Error("MinerU 文档解析超时（超过 2 分钟），请稍后重试");
}

/**
 * 解析多个附件文档并合并为格式化文本
 * @param attachments 待解析的附件列表（含 dataUrl、name、mimeType）
 * @param onProgress 进度回调（可选）
 * @returns 合并后的文档解析结果文本
 */
export async function parseAttachments(
  attachments: { name: string; mimeType: string; dataUrl: string }[],
  onProgress?: ParseProgressCallback
): Promise<string> {
  // 筛选支持解析的文件类型
  const parseable = attachments.filter((att) => isMineruSupportedType(att.mimeType));
  if (parseable.length === 0) {
    return "";
  }

  const results: string[] = [];

  for (let i = 0; i < parseable.length; i++) {
    const att = parseable[i];
    const progressPrefix = parseable.length > 1 ? `[${i + 1}/${parseable.length}] ` : "";
    try {
      const blob = dataUrlToBlob(att.dataUrl);
      // 确保文件名带有正确扩展名
      let fileName = att.name;
      const ext = getExtension(att.mimeType);
      if (ext && !fileName.toLowerCase().endsWith(ext)) {
        fileName += ext;
      }
      const markdown = await parseDocumentToMarkdown(
        fileName,
        blob,
        (state) => onProgress?.(`${progressPrefix}${att.name}: ${state}`)
      );
      results.push(`【文档：${att.name}】\n${markdown}`);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : "未知错误";
      results.push(`【文档：${att.name}】\n（解析失败：${errMsg}）`);
    }
  }

  return results.join("\n\n---\n\n");
}

/**
 * 将文档解析结果格式化为注入对话上下文的提示词
 * @param parsedContent 解析后的文档内容
 * @param fileNames 已解析的文件名列表
 * @returns 格式化后的上下文文本（追加在用户消息后）
 */
export function formatMineruContext(
  parsedContent: string,
  fileNames: string[]
): string {
  if (!parsedContent.trim()) return "";

  const fileList = fileNames.join("、");
  return (
    `\n\n[以下是通过 MinerU 文档解析工具从附件（${fileList}）中提取的结构化内容，请结合这些内容进行回答：]\n\n` +
    parsedContent +
    `\n\n[文档内容结束。请基于以上文档内容和用户的问题进行回答。]`
  );
}

/** 延时工具函数 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
