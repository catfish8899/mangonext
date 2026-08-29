import { useCallback, type MutableRefObject } from "react";
import { type ChatMessageData, type ResponsePanel, type FileAttachment } from "../components/ChatMessage";
import { streamOllamaChat, type OllamaChatMessage } from "../utils/ollama";
import {
  streamOpenAIChat,
  isCloudModel,
  parseCloudModelId,
  type CloudProvider,
  type OpenAIChatMessage,
  type ContentPart,
} from "../utils/openai";
import {
  tavilySearch,
  formatSearchInstruction,
  parseSearchRequest,
  formatSearchResults,
  MAX_SEARCH_ROUNDS,
  type TavilyConfig,
} from "../utils/tavily";
import { exaSearch, formatExaSearchResults, type ExaConfig } from "../utils/exa";
import { firecrawlSearch, formatFirecrawlSearchResults, type FirecrawlConfig } from "../utils/firecrawl";
import {
  parseAttachments,
  formatMineruContext,
  isMineruSupportedType,
  type MineruConfig,
} from "../utils/mineru";
import {
  startPlaywrightServer,
  initializeMcpSession,
  callPlaywrightTool,
  formatBrowserInstruction,
  parseBrowserAction,
  formatBrowserResult,
  MAX_BROWSER_ROUNDS,
  type PlaywrightConfig,
} from "../utils/playwright";
import { saveAssets, extractAssetsFromAttachments } from "../utils/persistence";
import { emitDebugContext, type DebugMessage } from "../utils/debugEvent";
import { type Conversation, type Persona, genId } from "../types";

/** useChatSend 所需的外部依赖 */
export interface ChatSendDeps {
  activeId: string | null;
  setActiveId: (id: string | null) => void;
  conversations: Conversation[];
  setConversations: React.Dispatch<React.SetStateAction<Conversation[]>>;
  updateMessages: (convId: string, updater: (msgs: ChatMessageData[]) => ChatMessageData[]) => void;
  setIsTyping: (v: boolean) => void;
  personas: Persona[];
  cloudProviders: CloudProvider[];
  tavilyConfig: TavilyConfig;
  exaConfig: ExaConfig;
  firecrawlConfig: FirecrawlConfig;
  mineruConfig: MineruConfig;
  playwrightConfig: PlaywrightConfig;
  savedAssetsRef: MutableRefObject<Map<string, Set<string>>>;
}

/** 构建云端模型历史（将 OllamaChatMessage[] 转为 OpenAIChatMessage[]，原始用户消息支持多模态） */
function buildCloudHistory(
  history: OllamaChatMessage[],
  imgAttachments: FileAttachment[],
  imageMsgIndex?: number
): OpenAIChatMessage[] {
  let targetIdx = imageMsgIndex ?? -1;
  if (targetIdx < 0) {
    for (let i = history.length - 1; i >= 0; i--) {
      if (history[i].role === "user") { targetIdx = i; break; }
    }
  }
  return history.map((msg, i) => {
    if (msg.role === "user" && i === targetIdx && imgAttachments.length > 0) {
      const parts: ContentPart[] = [];
      if (msg.content) parts.push({ type: "text", text: msg.content });
      for (const img of imgAttachments) {
        parts.push({ type: "image_url", image_url: { url: img.dataUrl } });
      }
      return { role: "user" as const, content: parts };
    }
    return { role: msg.role, content: msg.content };
  });
}

/**
 * 聊天发送逻辑 Hook
 * - 处理消息发送（并行多模型流式对话）
 * - 支持角色系统提示词 + 多模态附件
 * - 每槽位独立 Tavily/Exa/Firecrawl 多轮搜索
 * - MinerU 文档解析 + Playwright 浏览器操作
 */
export function useChatSend(deps: ChatSendDeps) {
  const {
    activeId, setActiveId, conversations, setConversations,
    updateMessages, setIsTyping, personas, cloudProviders,
    tavilyConfig, exaConfig, firecrawlConfig, mineruConfig, playwrightConfig,
    savedAssetsRef,
  } = deps;

  const handleSend = useCallback(async (
    text: string, models: string[], personaIds: string[],
    attachments: FileAttachment[],
    tavilySlots: boolean[], exaSlots: boolean[], firecrawlSlots: boolean[],
    mineruSlots: boolean[], playwrightSlots: boolean[]
  ) => {
    // 判定发送那一刻各搜索工具是否实际可用
    const tavilyAvailable = tavilyConfig.enabled && !!tavilyConfig.apiKey;
    const exaAvailable = exaConfig.enabled && !!exaConfig.apiKey;
    const firecrawlAvailable = firecrawlConfig.enabled;
    const mineruAvailable = mineruConfig.enabled;
    const playwrightAvailable = playwrightConfig.enabled;

    // 若当前无激活对话，自动新建一个
    let convId = activeId;
    if (!convId) {
      const newConv: Conversation = {
        id: genId(), title: text.slice(0, 20) || "新对话", createdAt: Date.now(), messages: [],
      };
      setConversations((prev) => [newConv, ...prev]);
      setActiveId(newConv.id);
      convId = newConv.id;
    }
    const targetId = convId;

    // 空对话状态下的首条消息自动更新标题（用户可能删除旧消息后在同一对话中开始新话题）
    setConversations((prev) =>
      prev.map((c) =>
        c.id === targetId && c.messages.length === 0
          ? { ...c, title: text.slice(0, 20) || "新对话" }
          : c
      )
    );

    // 添加用户消息
    const anyTavilyUsed = tavilyAvailable && tavilySlots.some((v) => v);
    const anyExaUsed = exaAvailable && exaSlots.some((v) => v);
    const anyFirecrawlUsed = firecrawlAvailable && firecrawlSlots.some((v) => v);
    const anyMineruUsed = mineruAvailable && mineruSlots.some((v) => v) && attachments.some((a) => isMineruSupportedType(a.mimeType));
    const anyPlaywrightUsed = playwrightAvailable && playwrightSlots.some((v) => v);
    const userMsg: ChatMessageData = {
      id: genId(), role: "user", content: text, timestamp: Date.now(),
      attachments: attachments.length > 0 ? attachments : undefined,
      usedTavily: anyTavilyUsed || undefined,
      usedExa: anyExaUsed || undefined,
      usedFirecrawl: anyFirecrawlUsed || undefined,
      usedMineru: anyMineruUsed || undefined,
      usedPlaywright: anyPlaywrightUsed || undefined,
    };
    updateMessages(targetId, (msgs) => [...msgs, userMsg]);
    setIsTyping(true);

    // 立即持久化新增的多模态资产文件
    if (attachments.length > 0) {
      const newAssets = extractAssetsFromAttachments(attachments);
      console.log("[持久化] 发送时保存资产, 对话:", targetId, "数量:", newAssets.length);
      saveAssets(targetId, newAssets)
        .then(() => {
          const saved = savedAssetsRef.current.get(targetId) ?? new Set<string>();
          for (const att of attachments) saved.add(att.id);
          savedAssetsRef.current.set(targetId, saved);
        })
        .catch((err) => console.error("[持久化] 保存资产文件失败:", err));
    }

    // 构建基础对话历史（assistant 消息的实际文本存储在 responses 面板中）
    const currentConv = conversations.find((c) => c.id === targetId);
    const baseHistory: OllamaChatMessage[] = (currentConv?.messages ?? []).map(
      (m) => ({
        role: m.role as "user" | "assistant",
        content: m.role === "assistant" && !m.content && m.responses?.length
          ? m.responses[0].content
          : m.content,
      })
    );
    const imageAttachments = attachments.filter((a) => a.category === "image");
    const base64Images = imageAttachments.map((a) => a.dataUrl.split(",")[1] || "");
    const currentUserMsg: OllamaChatMessage = {
      role: "user", content: text,
      ...(base64Images.length > 0 ? { images: base64Images } : {}),
    };
    baseHistory.push(currentUserMsg);

    // 为每个模型创建回答面板
    const panels: ResponsePanel[] = models.map((model) => {
      let displayName = model;
      if (isCloudModel(model)) {
        const { providerId, modelName } = parseCloudModelId(model);
        const provider = cloudProviders.find((cp) => cp.id === providerId);
        displayName = provider ? `${provider.providerName} / ${modelName}` : modelName;
      }
      return { id: genId(), model: displayName, content: "", status: "loading" as const };
    });

    // 创建助手消息
    const assistantMsgId = genId();
    const assistantMsg: ChatMessageData = {
      id: assistantMsgId, role: "assistant", content: "", timestamp: Date.now(), responses: panels,
    };
    updateMessages(targetId, (msgs) => [...msgs, assistantMsg]);
    setIsTyping(false);

    // 并行调用所有模型
    const promises = panels.map((panel, idx) => {
      const persona = personas.find((p) => p.id === personaIds[idx]);
      const modelId = models[idx];
      const slotTavilyOn = tavilyAvailable && (tavilySlots[idx] ?? false);
      const slotExaOn = exaAvailable && (exaSlots[idx] ?? false);
      const slotFirecrawlOn = firecrawlAvailable && (firecrawlSlots[idx] ?? false);
      const slotMineruOn = mineruAvailable && (mineruSlots[idx] ?? false);
      const slotPlaywrightOn = playwrightAvailable && (playwrightSlots[idx] ?? false);
      const slotSearchOn = slotTavilyOn || slotExaOn || slotFirecrawlOn;

      // 流式更新回调
      const onChunk = (_chunk: string, fullText: string) => {
        updateMessages(targetId, (msgs) =>
          msgs.map((m) =>
            m.id === assistantMsgId && m.responses
              ? { ...m, responses: m.responses.map((p) => p.id === panel.id ? { ...p, content: fullText } : p) }
              : m
          )
        );
      };

      /** 本次用户行动的唯一 ID（同一次发送内的多轮 API 调用共享） */
      const actionId = genId();

      /** 发射调试快照（在每次 API 调用前执行） */
      const emitDebug = (history: OllamaChatMessage[], via: "ollama" | "openai") => {
        emitDebugContext({
          actionId,
          model: panel.model,
          via,
          conversationId: targetId,
          messages: history.map((m) => ({
            role: m.role as DebugMessage["role"],
            content: m.content,
            ...(m.images ? { images: m.images } : {}),
          })),
          timestamp: Date.now(),
        });
      };

      /** 执行单个槽位的完整对话流程 */
      const executeSlot = async (): Promise<void> => {
        let slotHistory: OllamaChatMessage[] = persona?.systemPrompt
          ? [{ role: "system", content: persona.systemPrompt }, ...baseHistory]
          : [...baseHistory];

        // MinerU 文档解析
        if (slotMineruOn && attachments.length > 0) {
          const parseableAtts = attachments.filter((a) => isMineruSupportedType(a.mimeType));
          if (parseableAtts.length > 0) {
            try {
              const parsedContent = await parseAttachments(parseableAtts);
              if (parsedContent.trim()) {
                const mineruContext = formatMineruContext(parsedContent, parseableAtts.map((a) => a.name));
                const lastIdx = slotHistory.length - 1;
                slotHistory[lastIdx] = { ...slotHistory[lastIdx], content: slotHistory[lastIdx].content + mineruContext };
              }
            } catch (err) {
              console.error(`[MinerU] 槽位 ${idx} 文档解析失败:`, err);
            }
          }
        }

        if (!slotSearchOn && !slotPlaywrightOn) {
          // 无搜索/浏览器：直接流式调用
          if (isCloudModel(modelId)) {
            const { providerId, modelName } = parseCloudModelId(modelId);
            const provider = cloudProviders.find((cp) => cp.id === providerId);
            if (!provider) throw new Error("未找到对应的云端模型配置");
            emitDebug(slotHistory, "openai");
            await streamOpenAIChat(provider, modelName, buildCloudHistory(slotHistory, imageAttachments), onChunk);
          } else {
            emitDebug(slotHistory, "ollama");
            await streamOllamaChat(modelId, slotHistory, onChunk);
          }
          return;
        }

        let workingHistory: OllamaChatMessage[] = [...slotHistory];
        const originalUserIdx = workingHistory.length - 1;

        /* ===== 多轮搜索循环 ===== */
        if (slotSearchOn) {
          const lastMsg = workingHistory[workingHistory.length - 1];
          workingHistory[workingHistory.length - 1] = {
            ...lastMsg, content: lastMsg.content + formatSearchInstruction(MAX_SEARCH_ROUNDS),
          };

          let round = 0;
          let searchDone = false;
          while (round < MAX_SEARCH_ROUNDS && !searchDone) {
            let collected = "";
            let isSearchDetected = false;
            const streamAndCollect = (_c: string, full: string) => {
              collected = full;
              if (isSearchDetected) return;
              if (full.includes("[SEARCH]")) { isSearchDetected = true; onChunk("", ""); return; }
              onChunk(_c, full);
            };

            if (isCloudModel(modelId)) {
              const { providerId, modelName } = parseCloudModelId(modelId);
              const provider = cloudProviders.find((cp) => cp.id === providerId);
              if (!provider) throw new Error("未找到对应的云端模型配置");
              emitDebug(workingHistory, "openai");
              await streamOpenAIChat(provider, modelName, buildCloudHistory(workingHistory, imageAttachments, originalUserIdx), streamAndCollect);
            } else {
              emitDebug(workingHistory, "ollama");
              await streamOllamaChat(modelId, workingHistory, streamAndCollect);
            }

            const parsed = parseSearchRequest(collected);
            console.log(`[搜索调试] 槽位 ${idx} 第 ${round + 1} 轮 | 检测到搜索: ${parsed.hasSearch} | 关键词: "${parsed.query}"`);
            if (!parsed.hasSearch) { searchDone = true; break; }

            round++;
            const remaining = MAX_SEARCH_ROUNDS - round;
            let formattedResults: string;

            if (slotTavilyOn) {
              let results: Awaited<ReturnType<typeof tavilySearch>>;
              try { results = await tavilySearch(tavilyConfig.apiKey, parsed.query); }
              catch (err) { console.error(`[Tavily] 槽位 ${idx} 第 ${round} 轮搜索失败:`, err); results = []; }
              formattedResults = formatSearchResults(results, parsed.query, round, remaining);
            } else if (slotExaOn) {
              let results: Awaited<ReturnType<typeof exaSearch>>;
              try { results = await exaSearch(exaConfig.apiKey, parsed.query); }
              catch (err) { console.error(`[Exa] 槽位 ${idx} 第 ${round} 轮搜索失败:`, err); results = []; }
              formattedResults = formatExaSearchResults(results, parsed.query, round, remaining);
            } else {
              let results: Awaited<ReturnType<typeof firecrawlSearch>>;
              try { results = await firecrawlSearch(firecrawlConfig.apiKey, parsed.query); }
              catch (err) { console.error(`[Firecrawl] 槽位 ${idx} 第 ${round} 轮搜索失败:`, err); results = []; }
              formattedResults = formatFirecrawlSearchResults(results, parsed.query, round, remaining);
            }

            workingHistory.push({ role: "assistant", content: collected });
            workingHistory.push({ role: "user", content: formattedResults });
          }

          // 搜索轮次用完，进行最终调用
          if (!searchDone) {
            if (isCloudModel(modelId)) {
              const { providerId, modelName } = parseCloudModelId(modelId);
              const provider = cloudProviders.find((cp) => cp.id === providerId);
              if (!provider) throw new Error("未找到对应的云端模型配置");
              emitDebug(workingHistory, "openai");
              await streamOpenAIChat(provider, modelName, buildCloudHistory(workingHistory, imageAttachments, originalUserIdx), onChunk);
            } else {
              emitDebug(workingHistory, "ollama");
              await streamOllamaChat(modelId, workingHistory, onChunk);
            }
          }
          if (!slotPlaywrightOn) return;
        }

        /* ===== Playwright 浏览器操作循环 ===== */
        if (slotPlaywrightOn) {
          try {
            const startResult = await startPlaywrightServer();
            if (!startResult.success) throw new Error(startResult.message);
            await new Promise((resolve) => setTimeout(resolve, 2000));
            await initializeMcpSession();
          } catch (err) {
            const errMsg = err instanceof Error ? err.message : String(err);
            onChunk("", `⚠️ Playwright 启动失败: ${errMsg}`);
            return;
          }

          const lastMsg = workingHistory[workingHistory.length - 1];
          workingHistory[workingHistory.length - 1] = {
            ...lastMsg, content: lastMsg.content + formatBrowserInstruction(MAX_BROWSER_ROUNDS),
          };

          let browserRound = 0;
          while (browserRound < MAX_BROWSER_ROUNDS) {
            let collected = "";
            let isActionDetected = false;
            const streamAndCollect = (_c: string, full: string) => {
              collected = full;
              if (isActionDetected) return;
              if (full.includes("[BROWSER_ACTION]")) { isActionDetected = true; onChunk("", ""); return; }
              onChunk(_c, full);
            };

            if (isCloudModel(modelId)) {
              const { providerId, modelName } = parseCloudModelId(modelId);
              const provider = cloudProviders.find((cp) => cp.id === providerId);
              if (!provider) throw new Error("未找到对应的云端模型配置");
              emitDebug(workingHistory, "openai");
              await streamOpenAIChat(provider, modelName, buildCloudHistory(workingHistory, imageAttachments, originalUserIdx), streamAndCollect);
            } else {
              emitDebug(workingHistory, "ollama");
              await streamOllamaChat(modelId, workingHistory, streamAndCollect);
            }

            const parsed = parseBrowserAction(collected);
            console.log(`[Playwright调试] 槽位 ${idx} 第 ${browserRound + 1} 轮 | 检测到操作: ${parsed.hasAction} | 工具: "${parsed.tool}"`);
            if (!parsed.hasAction) return;

            browserRound++;
            const remaining = MAX_BROWSER_ROUNDS - browserRound;
            let toolResult: string;
            try {
              toolResult = await callPlaywrightTool(parsed.tool, parsed.args);
            } catch (err) {
              const errMsg = err instanceof Error ? err.message : String(err);
              console.error(`[Playwright] 槽位 ${idx} 第 ${browserRound} 轮操作失败:`, err);
              toolResult = `操作失败: ${errMsg}`;
            }

            workingHistory.push({ role: "assistant", content: collected });
            workingHistory.push({ role: "user", content: formatBrowserResult(toolResult, parsed.tool, browserRound, remaining) });
          }

          // 浏览器操作轮次用完，最终调用
          if (isCloudModel(modelId)) {
            const { providerId, modelName } = parseCloudModelId(modelId);
            const provider = cloudProviders.find((cp) => cp.id === providerId);
            if (!provider) throw new Error("未找到对应的云端模型配置");
            emitDebug(workingHistory, "openai");
            await streamOpenAIChat(provider, modelName, buildCloudHistory(workingHistory, imageAttachments, originalUserIdx), onChunk);
          } else {
            emitDebug(workingHistory, "ollama");
            await streamOllamaChat(modelId, workingHistory, onChunk);
          }
        }
      };

      return executeSlot()
        .then(() => {
          updateMessages(targetId, (msgs) =>
            msgs.map((m) =>
              m.id === assistantMsgId && m.responses
                ? { ...m, responses: m.responses.map((p) => p.id === panel.id ? { ...p, status: "done" as const } : p) }
                : m
            )
          );
        })
        .catch((err: unknown) => {
          const errMsg = err instanceof Error ? err.message : "未知错误";
          updateMessages(targetId, (msgs) =>
            msgs.map((m) =>
              m.id === assistantMsgId && m.responses
                ? { ...m, responses: m.responses.map((p) => p.id === panel.id ? { ...p, status: "error" as const, content: `⚠️ ${errMsg}` } : p) }
                : m
            )
          );
        });
    });

    await Promise.allSettled(promises);
  }, [activeId, conversations, personas, cloudProviders, tavilyConfig, exaConfig, firecrawlConfig, mineruConfig, playwrightConfig, setActiveId, setConversations, updateMessages, setIsTyping, savedAssetsRef]);

  return { handleSend };
}
