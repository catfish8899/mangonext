use base64::Engine as _;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use tauri::Manager;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, Command};
use tokio::sync::Mutex;

/* ===== 数据结构 ===== */

/// 持久化资产条目（前端传入 base64 编码的文件数据）
#[derive(Deserialize)]
struct AssetEntry {
    /// 资产唯一 ID（即文件名）
    #[serde(rename = "assetId")]
    asset_id: String,
    /// base64 编码的文件二进制数据
    #[serde(rename = "dataBase64")]
    data_base64: String,
}

/// 加载时返回的资产数据
#[derive(Serialize)]
struct AssetData {
    /// 资产唯一 ID
    asset_id: String,
    /// base64 编码的文件内容
    data_base64: String,
}

/// 对话加载结果
#[derive(Serialize)]
struct ConversationData {
    /// 对话 JSON 内容
    json: String,
    /// 该对话关联的所有资产文件
    assets: Vec<AssetData>,
    /// 磁盘上实际存在的资产 ID 列表（用于前端判断是否需要迁移内嵌数据）
    found_asset_ids: Vec<String>,
}

/// 对话元数据（用于列表展示）
#[derive(Serialize)]
struct ConversationMeta {
    id: String,
    title: String,
    #[serde(rename = "createdAt")]
    created_at: u64,
    #[serde(rename = "updatedAt")]
    updated_at: u64,
}

/* ===== 目录工具函数 ===== */

/// 获取数据根目录（%APPDATA%/com.alan.mangonext/data/）
fn get_data_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("获取应用数据目录失败: {}", e))?;
    Ok(base.join("data"))
}

/// 获取对话 JSON 存储目录
fn get_conversations_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(get_data_dir(app)?.join("conversations"))
}

/// 获取多模态资产存储目录
fn get_assets_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(get_data_dir(app)?.join("assets"))
}

/// 确保所有数据目录存在
fn ensure_dirs(app: &tauri::AppHandle) -> Result<(), String> {
    fs::create_dir_all(get_conversations_dir(app)?).map_err(|e| format!("创建对话目录失败: {}", e))?;
    fs::create_dir_all(get_assets_dir(app)?).map_err(|e| format!("创建资产目录失败: {}", e))?;
    Ok(())
}

/* ===== Tauri 命令：对话管理 ===== */

/// 保存对话 JSON（不含资产二进制，资产由 save_assets 单独处理）
#[tauri::command]
fn save_conversation(app: tauri::AppHandle, conversation_id: String, json: String) -> Result<(), String> {
    ensure_dirs(&app)?;
    let dir = get_conversations_dir(&app)?;
    let file_path = dir.join(format!("{}.json", conversation_id));
    fs::write(&file_path, json).map_err(|e| format!("保存对话失败: {}", e))?;
    Ok(())
}

/// 加载单个对话（JSON + 所有关联资产文件）
#[tauri::command]
fn load_conversation(app: tauri::AppHandle, conversation_id: String) -> Result<ConversationData, String> {
    let conv_dir = get_conversations_dir(&app)?;
    let file_path = conv_dir.join(format!("{}.json", conversation_id));
    let json = fs::read_to_string(&file_path).map_err(|e| format!("读取对话失败: {}", e))?;

    // 读取该对话的所有资产文件
    let mut assets = Vec::new();
    let mut found_ids = Vec::new();
    let asset_dir = get_assets_dir(&app)?.join(&conversation_id);
    if asset_dir.exists() {
        if let Ok(entries) = fs::read_dir(&asset_dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_file() {
                    if let Ok(data) = fs::read(&path) {
                        let asset_id = path
                            .file_stem()
                            .unwrap_or_default()
                            .to_string_lossy()
                            .to_string();
                        found_ids.push(asset_id.clone());
                        assets.push(AssetData {
                            asset_id,
                            data_base64: base64::engine::general_purpose::STANDARD.encode(&data),
                        });
                    }
                }
            }
        }
    }

    Ok(ConversationData { json, assets, found_asset_ids: found_ids })
}

/// 删除对话（JSON 文件 + 关联资产目录）
#[tauri::command]
fn delete_conversation(app: tauri::AppHandle, conversation_id: String) -> Result<(), String> {
    // 删除对话 JSON
    let conv_dir = get_conversations_dir(&app)?;
    let file_path = conv_dir.join(format!("{}.json", conversation_id));
    if file_path.exists() {
        fs::remove_file(&file_path).map_err(|e| format!("删除对话文件失败: {}", e))?;
    }

    // 删除该对话的资产目录（含所有文件）
    let asset_dir = get_assets_dir(&app)?.join(&conversation_id);
    if asset_dir.exists() {
        fs::remove_dir_all(&asset_dir).map_err(|e| format!("删除资产目录失败: {}", e))?;
    }

    Ok(())
}

/// 列出所有已保存对话的元数据（按更新时间倒序）
#[tauri::command]
fn list_conversations(app: tauri::AppHandle) -> Result<Vec<ConversationMeta>, String> {
    let conv_dir = get_conversations_dir(&app)?;
    if !conv_dir.exists() {
        return Ok(Vec::new());
    }

    let mut metas = Vec::new();
    let entries = fs::read_dir(&conv_dir).map_err(|e| format!("读取对话目录失败: {}", e))?;

    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) == Some("json") {
            if let Ok(content) = fs::read_to_string(&path) {
                if let Ok(val) = serde_json::from_str::<serde_json::Value>(&content) {
                    let id = val["id"].as_str().unwrap_or_default().to_string();
                    let title = val["title"].as_str().unwrap_or_default().to_string();
                    let created_at = val["createdAt"].as_u64().unwrap_or(0);
                    let updated_at = val["updatedAt"].as_u64().unwrap_or(created_at);
                    if !id.is_empty() {
                        metas.push(ConversationMeta {
                            id,
                            title,
                            created_at,
                            updated_at,
                        });
                    }
                }
            }
        }
    }

    // 按更新时间倒序排列（最近的在前）
    metas.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
    Ok(metas)
}

/* ===== Tauri 命令：多模态资产管理 ===== */

/// 保存多模态资产文件（base64 解码后写入磁盘）
#[tauri::command]
fn save_assets(app: tauri::AppHandle, conversation_id: String, assets: Vec<AssetEntry>) -> Result<(), String> {
    let asset_dir = get_assets_dir(&app)?.join(&conversation_id);
    fs::create_dir_all(&asset_dir).map_err(|e| format!("创建资产目录失败: {}", e))?;

    for asset in assets {
        let data = base64::engine::general_purpose::STANDARD
            .decode(&asset.data_base64)
            .map_err(|e| format!("解码资产 {} 失败: {}", asset.asset_id, e))?;
        let file_path = asset_dir.join(&asset.asset_id);
        fs::write(&file_path, &data).map_err(|e| format!("写入资产 {} 失败: {}", asset.asset_id, e))?;
    }

    Ok(())
}

/* ===== Tauri 命令：全局设置 / 角色 / 云端模型 ===== */

/// 保存全局设置（主题等）
#[tauri::command]
fn save_app_settings(app: tauri::AppHandle, settings_json: String) -> Result<(), String> {
    ensure_dirs(&app)?;
    let path = get_data_dir(&app)?.join("settings.json");
    fs::write(&path, settings_json).map_err(|e| format!("保存设置失败: {}", e))?;
    Ok(())
}

/// 加载全局设置
#[tauri::command]
fn load_app_settings(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let path = get_data_dir(&app)?.join("settings.json");
    if !path.exists() {
        return Ok(None);
    }
    let content = fs::read_to_string(&path).map_err(|e| format!("读取设置失败: {}", e))?;
    Ok(Some(content))
}

/// 保存角色设定列表
#[tauri::command]
fn save_personas(app: tauri::AppHandle, personas_json: String) -> Result<(), String> {
    ensure_dirs(&app)?;
    let path = get_data_dir(&app)?.join("personas.json");
    fs::write(&path, personas_json).map_err(|e| format!("保存角色设定失败: {}", e))?;
    Ok(())
}

/// 加载角色设定列表
#[tauri::command]
fn load_personas(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let path = get_data_dir(&app)?.join("personas.json");
    if !path.exists() {
        return Ok(None);
    }
    let content = fs::read_to_string(&path).map_err(|e| format!("读取角色设定失败: {}", e))?;
    Ok(Some(content))
}

/// 保存云端模型供应商配置
#[tauri::command]
fn save_cloud_providers(app: tauri::AppHandle, providers_json: String) -> Result<(), String> {
    ensure_dirs(&app)?;
    let path = get_data_dir(&app)?.join("cloud_providers.json");
    fs::write(&path, providers_json).map_err(|e| format!("保存云端模型配置失败: {}", e))?;
    Ok(())
}

/// 加载云端模型供应商配置
#[tauri::command]
fn load_cloud_providers(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let path = get_data_dir(&app)?.join("cloud_providers.json");
    if !path.exists() {
        return Ok(None);
    }
    let content = fs::read_to_string(&path).map_err(|e| format!("读取云端模型配置失败: {}", e))?;
    Ok(Some(content))
}

/// 保存 MCP 工具配置（Tavily 等）
#[tauri::command]
fn save_mcp_settings(app: tauri::AppHandle, mcp_json: String) -> Result<(), String> {
    ensure_dirs(&app)?;
    let path = get_data_dir(&app)?.join("mcp_settings.json");
    fs::write(&path, mcp_json).map_err(|e| format!("保存 MCP 配置失败: {}", e))?;
    Ok(())
}

/// 加载 MCP 工具配置
#[tauri::command]
fn load_mcp_settings(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let path = get_data_dir(&app)?.join("mcp_settings.json");
    if !path.exists() {
        return Ok(None);
    }
    let content = fs::read_to_string(&path).map_err(|e| format!("读取 MCP 配置失败: {}", e))?;
    Ok(Some(content))
}

/* ===== Tauri 命令：调试历史持久化 ===== */

/// 保存调试历史（槽位数据 + 持久化开关状态）
#[tauri::command]
fn save_debug_history(app: tauri::AppHandle, json: String) -> Result<(), String> {
    ensure_dirs(&app)?;
    let path = get_data_dir(&app)?.join("debug_history.json");
    fs::write(&path, json).map_err(|e| format!("保存调试历史失败: {}", e))?;
    Ok(())
}

/// 加载调试历史
#[tauri::command]
fn load_debug_history(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let path = get_data_dir(&app)?.join("debug_history.json");
    if !path.exists() {
        return Ok(None);
    }
    let content = fs::read_to_string(&path).map_err(|e| format!("读取调试历史失败: {}", e))?;
    Ok(Some(content))
}

/* ===== Tauri 命令：MinerU HTTP 代理 ===== */

/// MinerU 专用 HTTP 代理命令
/// 从 Rust 后端直接发起请求，彻底绕过 WebView 层的 Origin/UA 头注入，
/// 解决 MinerU WAF 拦截 Tauri HTTP 插件请求返回 403 的问题
#[tauri::command]
async fn mineru_http_request(
    method: String,
    url: String,
    headers: Option<String>,
    body_base64: Option<String>,
) -> Result<String, String> {
    // 构建独立的 HTTP 客户端（自定义 User-Agent，禁用默认 reqwest 标识）
    let client = reqwest::Client::builder()
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36")
        .build()
        .map_err(|e| format!("创建 HTTP 客户端失败: {}", e))?;

    // 解析 HTTP 方法
    let req_method = method
        .to_uppercase()
        .parse::<reqwest::Method>()
        .map_err(|e| format!("无效的 HTTP 方法: {}", e))?;

    let mut req = client.request(req_method, &url);

    // 注入前端传入的自定义请求头
    if let Some(headers_json) = headers {
        if let Ok(map) = serde_json::from_str::<HashMap<String, String>>(&headers_json) {
            for (k, v) in map {
                req = req.header(&k, &v);
            }
        }
    }

    // 设置请求体（base64 编码的二进制数据）
    if let Some(b64) = body_base64 {
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(&b64)
            .map_err(|e| format!("解码请求体失败: {}", e))?;
        req = req.body(bytes);
    }

    // 发送请求
    let resp = req.send().await.map_err(|e| format!("HTTP 请求失败: {}", e))?;
    let status = resp.status().as_u16();

    // 读取响应体
    let body_bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("读取响应失败: {}", e))?;

    // 尝试以 UTF-8 文本返回，失败则 base64 编码
    let body_str = match String::from_utf8(body_bytes.to_vec()) {
        Ok(text) => text,
        Err(_) => base64::engine::general_purpose::STANDARD.encode(&body_bytes),
    };

    // 返回 JSON 结构：{ status, body }
    let result = serde_json::json!({
        "status": status,
        "body": body_str,
    });

    Ok(result.to_string())
}

/* ===== Playwright MCP 进程管理 ===== */

/// Playwright MCP 进程状态（存储于 Tauri 托管状态）
struct PlaywrightState {
    /// 子进程句柄（None 表示未启动）
    child: Option<Child>,
    /// 子进程 stdin 写入端
    stdin: Option<tokio::process::ChildStdin>,
    /// 子进程 stdout 读取端
    stdout: Option<BufReader<tokio::process::ChildStdout>>,
}

impl PlaywrightState {
    fn new() -> Self {
        Self { child: None, stdin: None, stdout: None }
    }
}

/// 启动 Playwright MCP 服务器进程（有头浏览器模式）
/// 通过 npx 运行 @playwright/mcp，使用 stdio 传输 JSON-RPC
#[tauri::command]
async fn playwright_start(
    state: tauri::State<'_, Mutex<PlaywrightState>>,
) -> Result<String, String> {
    let mut st = state.lock().await;

    // 若已在运行，先停止旧进程
    if st.child.is_some() {
        if let Some(ref mut child) = st.child {
            let _ = child.kill().await;
        }
        st.child = None;
        st.stdin = None;
        st.stdout = None;
    }

    // Windows 下 npx 实际为 npx.cmd
    let cmd_name = if cfg!(windows) { "npx.cmd" } else { "npx" };

    // 默认即为有头模式（headed），无需额外参数
    // 若需无头模式才传 --headless
    let mut child = Command::new(cmd_name)
        .args(["@playwright/mcp@latest"])
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .spawn()
        .map_err(|e| format!("启动 Playwright MCP 进程失败: {}", e))?;

    let stdin = child.stdin.take().ok_or("无法获取 Playwright 进程 stdin")?;
    let stdout = child.stdout.take().ok_or("无法获取 Playwright 进程 stdout")?;
    // 取出 stderr 并在后台消费，避免管道缓冲区满导致进程阻塞
    if let Some(stderr) = child.stderr.take() {
        tokio::spawn(async move {
            let mut reader = BufReader::new(stderr);
            let mut line = String::new();
            loop {
                line.clear();
                match reader.read_line(&mut line).await {
                    Ok(0) => break,
                    Ok(_) => {
                        eprint!("[Playwright stderr] {}", line);
                    }
                    Err(_) => break,
                }
            }
        });
    }

    st.child = Some(child);
    st.stdin = Some(stdin);
    st.stdout = Some(BufReader::new(stdout));

    Ok("Playwright MCP 服务器已启动（有头模式）".to_string())
}

/// 向 Playwright MCP 进程发送 JSON-RPC 请求并等待响应
#[tauri::command]
async fn playwright_send(
    state: tauri::State<'_, Mutex<PlaywrightState>>,
    message: String,
) -> Result<String, String> {
    let mut st = state.lock().await;

    let stdin = st.stdin.as_mut().ok_or("Playwright MCP 未启动（无 stdin）")?;
    // 先写入请求，再借用 stdout 读取响应（避免同时可变借用）
    let msg = if message.ends_with('\n') { message.clone() } else { format!("{}\n", message) };
    stdin.write_all(msg.as_bytes()).await.map_err(|e| format!("写入 Playwright stdin 失败: {}", e))?;
    stdin.flush().await.map_err(|e| format!("刷新 Playwright stdin 失败: {}", e))?;

    let stdout = st.stdout.as_mut().ok_or("Playwright MCP 未启动（无 stdout）")?;

    // 读取一行响应（带超时 60 秒，浏览器操作可能较慢）
    let mut line = String::new();
    let read_result = tokio::time::timeout(
        std::time::Duration::from_secs(60),
        stdout.read_line(&mut line),
    ).await;

    match read_result {
        Ok(Ok(0)) => Err("Playwright MCP 进程已退出（EOF）".to_string()),
        Ok(Ok(_)) => Ok(line.trim().to_string()),
        Ok(Err(e)) => Err(format!("读取 Playwright stdout 失败: {}", e)),
        Err(_) => Err("Playwright MCP 响应超时（60s）".to_string()),
    }
}

/// 停止 Playwright MCP 服务器进程
#[tauri::command]
async fn playwright_stop(
    state: tauri::State<'_, Mutex<PlaywrightState>>,
) -> Result<String, String> {
    let mut st = state.lock().await;

    if let Some(ref mut child) = st.child {
        let _ = child.kill().await;
    }
    st.child = None;
    st.stdin = None;
    st.stdout = None;

    Ok("Playwright MCP 服务器已停止".to_string())
}

/// 检测 Playwright MCP 进程是否正在运行
#[tauri::command]
async fn playwright_is_running(
    state: tauri::State<'_, Mutex<PlaywrightState>>,
) -> Result<bool, String> {
    let mut st = state.lock().await;
    // 尝试检查进程是否仍存活
    if let Some(ref mut child) = st.child {
        match child.try_wait() {
            Ok(Some(_)) => {
                // 进程已退出，清理状态
                st.child = None;
                st.stdin = None;
                st.stdout = None;
                Ok(false)
            }
            Ok(None) => Ok(true),
            Err(_) => Ok(false),
        }
    } else {
        Ok(false)
    }
}

/* ===== 应用入口 ===== */

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_http::init())
        .manage(Mutex::new(PlaywrightState::new()))
        .invoke_handler(tauri::generate_handler![
            save_conversation,
            load_conversation,
            delete_conversation,
            list_conversations,
            save_assets,
            save_app_settings,
            load_app_settings,
            save_personas,
            load_personas,
            save_cloud_providers,
            load_cloud_providers,
            save_mcp_settings,
            load_mcp_settings,
            save_debug_history,
            load_debug_history,
            mineru_http_request,
            playwright_start,
            playwright_send,
            playwright_stop,
            playwright_is_running,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
