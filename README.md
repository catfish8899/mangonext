<div align="center">

# 🥭 MangoNext

**极简风格 · AI 多模型并行聊天桌面客户端**

同一问题，多模型同时作答，横向对比一目了然。

[![Tauri 2](https://img.shields.io/badge/Tauri-2-FFC131?logo=tauri&logoColor=black)](https://v2.tauri.app/)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite 7](https://img.shields.io/badge/Vite-7-646CFF?logo=vite&logoColor=white)](https://vite.dev/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

</div>

---

## ✨ 特性

| | 功能 | 说明 |
|:---:|------|------|
| 🚀 | **多模型并行对话** | 同一问题最多 3 个模型同时回答，横向对比一目了然 |
| 🏠 | **本地 + 云端模型** | Ollama 本地推理 & DeepSeek / Gemini 等 OpenAI 兼容接口 |
| 🔌 | **MCP 工具集成** | Tavily / Exa / Firecrawl / Playwright 搜索、MinerU 文档解析，插件化启停 |
| 🖼️ | **多模态支持** | 图片、音频、文档附件拖拽/粘贴，消息内直接预览 |
| 🎭 | **角色设定** | 自定义 System Prompt + 思考模式/深度，为不同场景切换 AI 人格 |
| 📝 | **Markdown 渲染** | GFM 语法 + Prism 代码高亮 + 一键复制 |
| 💾 | **数据持久化** | 对话 / 设置 / 角色 / 模型配置本地 JSON 存储，重启不丢失 |
| 🎨 | **极简毛玻璃 UI** | 浅色 / 深色 / 跟随系统三主题，CSS 变量驱动 |

## 🛠️ 技术栈

| 层级 | 技术 | 备注 |
|:----:|------|------|
| 桌面框架 | **Tauri 2** (Rust) | 窗口管理 · IPC · 文件 IO |
| 前端 | **React 19** + TypeScript + Vite 7 | 毛玻璃 UI · 流式渲染 |
| 本地模型 | **Ollama** REST API | 自动检测在线状态 & 模型列表 |
| 云端模型 | **OpenAI 兼容接口**（流式） | DeepSeek / Gemini 等 |
| MCP 工具 | Tavily · Exa · Firecrawl · Playwright · MinerU | 插件化启停 |

## 🚀 快速开始

### 环境要求

- [Rust](https://rustup.rs/)（含 cargo）
- [Node.js ≥ 18](https://nodejs.org/)
- [Tauri 2 系统依赖](https://v2.tauri.app/start/prerequisites/)（Windows 下为 WebView2 + VS Build Tools）
- [Ollama](https://ollama.com/)（可选，本地模型需要）

### 安装 & 运行

```bash
# 1. 克隆仓库
git clone https://github.com/catfish8899/mangonext.git
cd mangonext

# 2. 安装依赖
npm install

# 3. 启动开发模式（前端热重载 + Tauri 窗口）
npm run tauri dev

# 4. 构建生产安装包
npm run tauri build
```

> 💡 构建产物位于 `src-tauri/target/release/bundle/` 目录下。

## 📁 项目结构

```
mangonext/
├── src/                        # 前端源码（React + TypeScript）
│   ├── components/             # UI 组件
│   │   ├── settings/           #   设置面板子模块（模型/角色/MCP/主题/云端）
│   │   ├── ChatInput.tsx       #   消息输入区（附件/多模型选择）
│   │   ├── ChatMessage.tsx     #   消息气泡（Markdown 渲染）
│   │   ├── MultiResponse.tsx   #   多模型并行回答面板
│   │   ├── Sidebar.tsx         #   侧边栏（对话列表）
│   │   └── SettingsPanel.tsx   #   设置面板入口
│   ├── hooks/                  # 自定义 Hooks（对话/模型/MCP/主题）
│   └── utils/                  # 工具层（Ollama/OpenAI/MCP/持久化）
├── src-tauri/                  # Tauri Rust 后端
│   └── src/lib.rs              #   IPC 命令 · 文件 IO · 窗口管理
└── screenshots/                # 应用截图
```

## 截图

<p align="center">
  <img src="screenshots/01.png" width="90%" />
  <img src="screenshots/02.png" width="90%" />
  <img src="screenshots/03.png" width="90%" />
  <img src="screenshots/04.png" width="90%" />
  <img src="screenshots/05.png" width="90%" />
  <img src="screenshots/06.png" width="90%" />
</p>
