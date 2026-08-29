import { useState, useRef, useEffect, type KeyboardEvent, type ClipboardEvent } from "react";
import type { OllamaModel, OllamaStatus } from "../utils/ollama";
import { getCloudModelId, type CloudProvider } from "../utils/openai";
import type { Persona } from "../App";
import { getFileCategory, formatFileSize, type FileAttachment } from "./ChatMessage";
import "./ChatInput.css";

/** 最大可选模型数 */
const MAX_MODELS = 3;

interface ChatInputProps {
  /** 发送消息回调，参数为文本、选中的模型列表、各槽位角色 ID、文件附件列表、各槽位 Tavily 开关状态、各槽位 Exa 开关状态、各槽位 Firecrawl 开关状态、各槽位 MinerU 开关状态、各槽位 Playwright 开关状态 */
  onSend: (text: string, models: string[], personaIds: string[], attachments: FileAttachment[], tavilySlots: boolean[], exaSlots: boolean[], firecrawlSlots: boolean[], mineruSlots: boolean[], playwrightSlots: boolean[]) => void;
  /** 是否禁用输入（如等待回复中） */
  disabled?: boolean;
  /** 从消息区域拖入的待处理文件 */
  pendingFiles?: File[];
  /** 待处理文件已被消费回调（通知父组件清空） */
  onPendingFilesConsumed?: () => void;
  /** Ollama 服务状态 */
  ollamaStatus: OllamaStatus;
  /** 可用的 Ollama 模型列表 */
  ollamaModels: OllamaModel[];
  /** 已配置的云端模型供应商列表 */
  cloudProviders: CloudProvider[];
  /** 当前选中的模型列表（1~3 个） */
  selectedModels: string[];
  /** 模型列表变更回调 */
  onModelsChange: (models: string[]) => void;
  /** 可用角色列表 */
  personas: Persona[];
  /** 各槽位选中的角色 ID（空字符串表示不指定） */
  selectedPersonas: string[];
  /** 角色选择变更回调 */
  onPersonasChange: (personaIds: string[]) => void;
  /** Tavily 是否已在设置中启用并配置好（控制开关按钮是否可见） */
  tavilyReady: boolean;
  /** 各模型槽位的 Tavily 网络搜索开关状态 */
  tavilySlotActive: boolean[];
  /** 切换指定槽位的 Tavily 网络搜索开关 */
  onTavilySlotToggle: (index: number) => void;
  /** Exa 是否已在设置中启用并配置好（控制开关按钮是否可见） */
  exaReady: boolean;
  /** 各模型槽位的 Exa 网络搜索开关状态 */
  exaSlotActive: boolean[];
  /** 切换指定槽位的 Exa 网络搜索开关 */
  onExaSlotToggle: (index: number) => void;
  /** Firecrawl 是否已在设置中启用（控制开关按钮是否可见） */
  firecrawlReady: boolean;
  /** 各模型槽位的 Firecrawl 网络搜索开关状态 */
  firecrawlSlotActive: boolean[];
  /** 切换指定槽位的 Firecrawl 网络搜索开关 */
  onFirecrawlSlotToggle: (index: number) => void;
  /** MinerU 是否已在设置中启用（控制开关按钮是否可见） */
  mineruReady: boolean;
  /** 各模型槽位的 MinerU 文档解析开关状态 */
  mineruSlotActive: boolean[];
  /** 切换指定槽位的 MinerU 文档解析开关 */
  onMineruSlotToggle: (index: number) => void;
  /** Playwright 是否已在设置中启用（控制开关按钮是否可见） */
  playwrightReady: boolean;
  /** 各模型槽位的 Playwright 浏览器操作开关状态 */
  playwrightSlotActive: boolean[];
  /** 切换指定槽位的 Playwright 浏览器操作开关 */
  onPlaywrightSlotToggle: (index: number) => void;
}

/** 生成简易唯一 ID */
function genId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/** 将 File 对象转为 FileAttachment（读取为 Data URL） */
function fileToAttachment(file: File): Promise<FileAttachment> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve({
        id: genId(),
        name: file.name,
        mimeType: file.type || "application/octet-stream",
        size: file.size,
        dataUrl: reader.result as string,
        category: getFileCategory(file.type || ""),
      });
    };
    reader.onerror = () => reject(new Error(`读取文件失败: ${file.name}`));
    reader.readAsDataURL(file);
  });
}

/** 底部消息输入区（含多模型选择器 + 角色选择 + 文件附件 + 每槽位 Tavily/Exa/Firecrawl/MinerU 开关） */
export default function ChatInput({
  onSend,
  disabled = false,
  pendingFiles,
  onPendingFilesConsumed,
  ollamaStatus,
  ollamaModels,
  cloudProviders,
  selectedModels,
  onModelsChange,
  personas,
  selectedPersonas,
  onPersonasChange,
  tavilyReady,
  tavilySlotActive,
  onTavilySlotToggle,
  exaReady,
  exaSlotActive,
  onExaSlotToggle,
  firecrawlReady,
  firecrawlSlotActive,
  onFirecrawlSlotToggle,
  mineruReady,
  mineruSlotActive,
  onMineruSlotToggle,
  playwrightReady,
  playwrightSlotActive,
  onPlaywrightSlotToggle,
}: ChatInputProps) {
  const [text, setText] = useState("");
  const [attachments, setAttachments] = useState<FileAttachment[]>([]);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  /** 监听父组件传入的拖拽文件（从消息区域拖入），自动添加到附件 */
  useEffect(() => {
    if (pendingFiles && pendingFiles.length > 0) {
      addFiles(pendingFiles);
      onPendingFilesConsumed?.();
    }
  }, [pendingFiles]);

  /** 是否有可用模型（本地 Ollama 或云端模型任一可用） */
  const hasOllama = ollamaStatus === "online" && ollamaModels.length > 0;
  const hasCloud = cloudProviders.some((cp) => cp.models.length > 0);
  const hasModels = hasOllama || hasCloud;

  /** 修改指定槽位的模型 */
  const handleSlotChange = (index: number, modelName: string) => {
    const next = [...selectedModels];
    next[index] = modelName;
    onModelsChange(next);
  };

  /** 添加一个模型槽位 */
  const handleAddSlot = () => {
    if (selectedModels.length >= MAX_MODELS) return;
    // 默认选中第一个可用模型（优先本地，其次云端第一个供应商的第一个模型）
    let defaultModel = "";
    if (ollamaModels.length > 0) {
      defaultModel = ollamaModels[0].name;
    } else if (cloudProviders.length > 0 && cloudProviders[0].models.length > 0) {
      defaultModel = getCloudModelId(cloudProviders[0].id, cloudProviders[0].models[0]);
    }
    onModelsChange([...selectedModels, defaultModel]);
  };

  /** 移除指定槽位（至少保留 1 个） */
  const handleRemoveSlot = (index: number) => {
    if (selectedModels.length <= 1) return;
    onModelsChange(selectedModels.filter((_, i) => i !== index));
  };

  /** 修改指定槽位的角色 */
  const handlePersonaChange = (index: number, personaId: string) => {
    const next = [...selectedPersonas];
    next[index] = personaId;
    onPersonasChange(next);
  };

  /** 添加文件附件（通用方法） */
  const addFiles = async (files: FileList | File[]) => {
    const fileArr = Array.from(files);
    if (fileArr.length === 0) return;
    try {
      const newAttachments = await Promise.all(fileArr.map(fileToAttachment));
      setAttachments((prev) => [...prev, ...newAttachments]);
    } catch (err) {
      console.error(err);
    }
  };

  /** 移除指定附件 */
  const removeAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  };

  /** 文件选择框变更 */
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      addFiles(e.target.files);
    }
    // 重置 input 以允许重复选择同一文件
    e.target.value = "";
  };



  /** 粘贴事件（支持粘贴图片） */
  const handlePaste = (e: ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind === "file") {
        const file = item.getAsFile();
        if (file) files.push(file);
      }
    }
    if (files.length > 0) {
      e.preventDefault();
      addFiles(files);
    }
  };

  /** 提交消息 */
  const handleSend = () => {
    const trimmed = text.trim();
    if ((!trimmed && attachments.length === 0) || disabled) return;
    onSend(trimmed, selectedModels, selectedPersonas, attachments, tavilySlotActive, exaSlotActive, firecrawlSlotActive, mineruSlotActive, playwrightSlotActive);
    setText("");
    setAttachments([]);
    // 重置输入框高度
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  };

  /** 键盘事件：Enter 发送，Shift+Enter 换行 */
  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  /** 自动调整输入框高度 */
  const handleInput = () => {
    const el = textareaRef.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = Math.min(el.scrollHeight, 120) + "px";
    }
  };

  return (
    <div className="chat-input">

      {/* 隐藏的文件选择 input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        style={{ display: "none" }}
        onChange={handleFileSelect}
      />

      {/* 模型选择器行（支持多个槽位 + 角色选择） */}
      <div className="chat-input__model-bar">
        <label className="chat-input__model-label">模型：</label>
        <div className="chat-input__model-slots">
          {selectedModels.map((model, idx) => (
            <div key={idx} className="chat-input__model-slot">
              <select
                className="chat-input__model-select"
                value={model}
                onChange={(e) => handleSlotChange(idx, e.target.value)}
                disabled={!hasModels}
              >
                {!hasModels && (
                  <option value="">
                    {ollamaStatus === "checking"
                      ? "检测中..."
                      : "无可用模型"}
                  </option>
                )}
                {/* 本地 Ollama 模型选项 */}
                {hasOllama && (
                  <optgroup label="本地模型 (Ollama)">
                    {ollamaModels.map((m) => (
                      <option key={m.name} value={m.name}>
                        {m.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                {/* 云端模型选项（按供应商分组展开各模型） */}
                {hasCloud && (
                  <optgroup label="云端模型">
                    {cloudProviders.flatMap((cp) =>
                      cp.models.map((modelName) => (
                        <option key={`${cp.id}:${modelName}`} value={getCloudModelId(cp.id, modelName)}>
                          {cp.providerName} / {modelName}
                        </option>
                      ))
                    )}
                  </optgroup>
                )}
              </select>
              {/* 角色选择下拉框 */}
              <select
                className="chat-input__persona-select"
                value={selectedPersonas[idx] ?? ""}
                onChange={(e) => handlePersonaChange(idx, e.target.value)}
                title="选择角色（可选）"
              >
                <option value="">无角色</option>
                {personas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              {/* 每个槽位独立的 Tavily 网络搜索开关 */}
              {tavilyReady && (
                <button
                  className={`chat-input__tavily-slot-btn${tavilySlotActive[idx] ? " chat-input__tavily-slot-btn--active" : ""}`}
                  onClick={() => onTavilySlotToggle(idx)}
                  disabled={disabled}
                  title={tavilySlotActive[idx] ? "该槽位 Tavily 搜索已开启，点击关闭" : "开启该槽位的 Tavily 网络搜索"}
                >
                  🔍
                </button>
              )}
              {/* 每个槽位独立的 Exa 网络搜索开关 */}
              {exaReady && (
                <button
                  className={`chat-input__exa-slot-btn${exaSlotActive[idx] ? " chat-input__exa-slot-btn--active" : ""}`}
                  onClick={() => onExaSlotToggle(idx)}
                  disabled={disabled}
                  title={exaSlotActive[idx] ? "该槽位 Exa 搜索已开启，点击关闭" : "开启该槽位的 Exa 网络搜索"}
                >
                  🌐
                </button>
              )}
              {/* 每个槽位独立的 Firecrawl 网络搜索开关 */}
              {firecrawlReady && (
                <button
                  className={`chat-input__firecrawl-slot-btn${firecrawlSlotActive[idx] ? " chat-input__firecrawl-slot-btn--active" : ""}`}
                  onClick={() => onFirecrawlSlotToggle(idx)}
                  disabled={disabled}
                  title={firecrawlSlotActive[idx] ? "该槽位 Firecrawl 搜索已开启，点击关闭" : "开启该槽位的 Firecrawl 网络搜索"}
                >
                  🔥
                </button>
              )}
              {/* 每个槽位独立的 MinerU 文档解析开关 */}
              {mineruReady && (
                <button
                  className={`chat-input__mineru-slot-btn${mineruSlotActive[idx] ? " chat-input__mineru-slot-btn--active" : ""}`}
                  onClick={() => onMineruSlotToggle(idx)}
                  disabled={disabled}
                  title={mineruSlotActive[idx] ? "该槽位 MinerU 文档解析已开启，点击关闭" : "开启该槽位的 MinerU 文档解析（需添加文档附件）"}
                >
                  📄
                </button>
              )}
              {/* 每个槽位独立的 Playwright 浏览器操作开关 */}
              {playwrightReady && (
                <button
                  className={`chat-input__playwright-slot-btn${playwrightSlotActive[idx] ? " chat-input__playwright-slot-btn--active" : ""}`}
                  onClick={() => onPlaywrightSlotToggle(idx)}
                  disabled={disabled}
                  title={playwrightSlotActive[idx] ? "该槽位 Playwright 浏览器操作已开启，点击关闭" : "开启该槽位的 Playwright 浏览器自动化操作"}
                >
                  🎭
                </button>
              )}
              {/* 移除按钮（至少保留 1 个时不显示） */}
              {selectedModels.length > 1 && (
                <button
                  className="chat-input__slot-remove"
                  onClick={() => handleRemoveSlot(idx)}
                  title="移除该模型"
                >
                  ×
                </button>
              )}
            </div>
          ))}
          {/* 添加模型按钮（最多 3 个） */}
          {selectedModels.length < MAX_MODELS && hasModels && (
            <button
              className="chat-input__slot-add"
              onClick={handleAddSlot}
              title="添加模型（最多 3 个）"
            >
              +
            </button>
          )}
        </div>
        {/* 状态指示 */}
        <span
          className={`chat-input__model-status chat-input__model-status--${
            hasModels ? "online" : "offline"
          }`}
        >
          {hasModels ? "● 就绪" : "○ 不可用"}
        </span>
      </div>

      {/* 附件预览区 */}
      {attachments.length > 0 && (
        <div className="chat-input__attachments">
          {attachments.map((file) => (
            <div key={file.id} className="chat-input__attach-preview">
              {/* 图片缩略图 */}
              {file.category === "image" ? (
                <img src={file.dataUrl} alt={file.name} className="chat-input__attach-thumb" />
              ) : (
                <span className="chat-input__attach-icon">
                  {file.category === "audio" ? "🎵" : file.category === "document" ? "📄" : "📎"}
                </span>
              )}
              <div className="chat-input__attach-meta">
                <span className="chat-input__attach-name" title={file.name}>{file.name}</span>
                <span className="chat-input__attach-size">{formatFileSize(file.size)}</span>
              </div>
              {/* 移除按钮 */}
              <button
                className="chat-input__attach-remove"
                onClick={() => removeAttachment(file.id)}
                title="移除附件"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      {/* 输入框行 */}
      <div className="chat-input__wrapper">
        {/* 文件添加按钮 */}
        <button
          className="chat-input__attach-btn"
          onClick={() => fileInputRef.current?.click()}
          disabled={disabled || !hasModels}
          title="添加文件（图片、音频、文档等）"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
          </svg>
        </button>
        <textarea
          ref={textareaRef}
          className="chat-input__textarea"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          onInput={handleInput}
          onPaste={handlePaste}
          placeholder={
            hasModels
              ? "输入消息，Enter 发送，Shift+Enter 换行，可粘贴图片..."
              : "请先在设置中配置模型（本地 Ollama 或云端模型）..."
          }
          disabled={disabled || !hasModels}
          rows={1}
        />
        <button
          className="chat-input__send"
          onClick={handleSend}
          disabled={disabled || (!text.trim() && attachments.length === 0) || !hasModels}
          title="发送消息"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="22" y1="2" x2="11" y2="13" />
            <polygon points="22 2 15 22 11 13 2 9 22 2" />
          </svg>
        </button>
      </div>
    </div>
  );
}
