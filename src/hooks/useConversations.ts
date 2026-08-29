import { useState, useRef, useEffect, useCallback, type DragEvent } from "react";
import { type ChatMessageData, type FileAttachment } from "../components/ChatMessage";
import {
  saveConversation as persistSaveConversation,
  deleteConversationPersist,
  saveAssets,
  extractAssetsFromAttachments,
  loadAppSettings,
  saveAppSettings,
} from "../utils/persistence";
import { type Conversation, genId } from "../types";

/**
 * 对话管理 Hook
 * - 对话 CRUD（新建/选择/删除/拖拽排序）
 * - 消息列表更新
 * - 自动保存（防抖 800ms，资产与 JSON 分离存储）
 * - 消息区域文件拖拽状态管理
 */
export function useConversations(dataLoaded: boolean) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [isTyping, setIsTyping] = useState(false);
  const messagesContainerRef = useRef<HTMLElement>(null);

  /* ===== 消息区域文件拖拽状态 ===== */
  const [isMsgAreaDragging, setIsMsgAreaDragging] = useState(false);
  const dragCounterRef = useRef(0);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);

  /** 记录每个对话已持久化的资产 ID，避免重复写入 */
  const savedAssetsRef = useRef<Map<string, Set<string>>>(new Map());

  /* ===== 自动保存对话（防抖 800ms，资产与 JSON 分离存储） ===== */
  useEffect(() => {
    if (!dataLoaded) return;
    const timer = setTimeout(() => {
      (async () => {
        for (const conv of conversations) {
          // 1. 确保未持久化的多模态资产先写入磁盘（含旧数据迁移）
          const savedSet = savedAssetsRef.current.get(conv.id) ?? new Set<string>();
          const unsavedAttachments: FileAttachment[] = [];
          for (const msg of conv.messages) {
            if (msg.attachments) {
              for (const att of msg.attachments) {
                if (!savedSet.has(att.id) && att.dataUrl) {
                  unsavedAttachments.push(att);
                }
              }
            }
          }
          if (unsavedAttachments.length > 0) {
            try {
              const assets = extractAssetsFromAttachments(unsavedAttachments);
              console.log("[持久化] 自动保存资产, 对话:", conv.id, "数量:", assets.length);
              await saveAssets(conv.id, assets);
              console.log("[持久化] 自动保存资产成功");
              for (const att of unsavedAttachments) savedSet.add(att.id);
              savedAssetsRef.current.set(conv.id, savedSet);
            } catch (err) {
              console.error("[持久化] 保存资产文件失败:", conv.id, err);
            }
          }

          // 2. 构建剥离 dataUrl 的消息副本（JSON 仅存附件元数据引用）
          const messagesForSave = conv.messages.map((msg) => {
            if (!msg.attachments || msg.attachments.length === 0) return msg;
            return {
              ...msg,
              attachments: msg.attachments.map((att) =>
                savedSet.has(att.id)
                  ? { id: att.id, name: att.name, mimeType: att.mimeType, size: att.size, category: att.category }
                  : att
              ),
            };
          });

          // 3. 保存对话 JSON
          await persistSaveConversation(conv.id, {
            id: conv.id,
            title: conv.title,
            createdAt: conv.createdAt,
            updatedAt: conv.updatedAt ?? conv.createdAt,
            type: conv.type ?? "chat",
            messages: messagesForSave,
          }).catch((err) => console.error("[持久化] 保存对话失败:", conv.id, err));
        }
      })();
    }, 800);
    return () => clearTimeout(timer);
  }, [conversations, dataLoaded]);

  /* ===== 侧边栏操作 ===== */

  /** 新建对话 */
  const handleNew = useCallback(() => {
    const newConv: Conversation = {
      id: genId(),
      title: "新对话",
      createdAt: Date.now(),
      messages: [],
    };
    setConversations((prev) => [newConv, ...prev]);
    setActiveId(newConv.id);
    setIsTyping(false);
  }, []);

  /** 新建 Agent 画布对话 */
  const handleNewAgent = useCallback(() => {
    const newConv: Conversation = {
      id: genId(),
      title: "Agent 画布",
      createdAt: Date.now(),
      type: "agent",
      messages: [],
    };
    setConversations((prev) => [newConv, ...prev]);
    setActiveId(newConv.id);
    setIsTyping(false);
  }, []);

  /** 选择对话 */
  const handleSelect = useCallback((id: string) => {
    setActiveId(id);
    setIsTyping(false);
  }, []);

  /** 删除对话（同步清理磁盘上的 JSON + 多模态资产文件） */
  const handleDelete = useCallback((id: string) => {
    setConversations((prev) => {
      const rest = prev.filter((c) => c.id !== id);
      // 若删除的是当前对话，自动切换到第一个
      setActiveId((curActive) => {
        if (curActive === id) return rest.length > 0 ? rest[0].id : null;
        return curActive;
      });
      return rest;
    });
    setIsTyping(false);
    // 实时清理磁盘文件
    deleteConversationPersist(id).catch((err) =>
      console.error("[持久化] 删除对话文件失败:", id, err)
    );
    // 清除资产追踪记录
    savedAssetsRef.current.delete(id);
  }, []);

  /** 拖拽排序对话列表（同时持久化顺序） */
  const handleReorder = useCallback((ids: string[]) => {
    setConversations((prev) => {
      const map = new Map(prev.map((c) => [c.id, c]));
      return ids.map((id) => map.get(id)!).filter(Boolean);
    });
    // 将新顺序写入 settings.json（先读后写，避免覆盖其他设置字段）
    loadAppSettings().then((existing) => {
      saveAppSettings({ ...(existing ?? {}), conversationOrder: ids }).catch((err) =>
        console.error("[持久化] 保存对话排序失败:", err)
      );
    });
  }, []);

  /* ===== 消息操作 ===== */

  /** 更新指定对话的消息列表（同时更新 updatedAt 时间戳） */
  const updateMessages = useCallback((convId: string, updater: (msgs: ChatMessageData[]) => ChatMessageData[]) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === convId ? { ...c, messages: updater(c.messages), updatedAt: Date.now() } : c))
    );
  }, []);

  /** 删除指定用户消息及其后续所有消息 */
  const handleDeleteMessage = useCallback((messageId: string) => {
    setActiveId((curActive) => {
      if (!curActive) return curActive;
      const confirmed = window.confirm("确认删除该消息及其下方的所有对话内容？此操作不可撤销。");
      if (!confirmed) return curActive;
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== curActive) return c;
          const idx = c.messages.findIndex((m) => m.id === messageId);
          if (idx === -1) return c;
          return { ...c, messages: c.messages.slice(0, idx), updatedAt: Date.now() };
        })
      );
      return curActive;
    });
  }, []);

  /* ===== 消息区域拖拽处理 ===== */

  const handleMsgDragEnter = useCallback((e: DragEvent) => {
    e.preventDefault();
    dragCounterRef.current++;
    if (e.dataTransfer.types.includes("Files")) {
      setIsMsgAreaDragging(true);
    }
  }, []);

  const handleMsgDragOver = useCallback((e: DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  }, []);

  const handleMsgDragLeave = useCallback((e: DragEvent) => {
    e.preventDefault();
    dragCounterRef.current--;
    if (dragCounterRef.current <= 0) {
      dragCounterRef.current = 0;
      setIsMsgAreaDragging(false);
    }
  }, []);

  const handleMsgDrop = useCallback((e: DragEvent) => {
    e.preventDefault();
    dragCounterRef.current = 0;
    setIsMsgAreaDragging(false);
    if (e.dataTransfer.files.length > 0) {
      setPendingFiles(Array.from(e.dataTransfer.files));
    }
  }, []);

  /** 自动滚动到底部 */
  const scrollToBottom = useCallback(() => {
    const el = messagesContainerRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);

  return {
    conversations, setConversations,
    activeId, setActiveId,
    isTyping, setIsTyping,
    messagesContainerRef,
    isMsgAreaDragging,
    pendingFiles, setPendingFiles,
    savedAssetsRef,
    handleNew, handleNewAgent, handleSelect, handleDelete, handleReorder,
    updateMessages, handleDeleteMessage,
    handleMsgDragEnter, handleMsgDragOver, handleMsgDragLeave, handleMsgDrop,
    scrollToBottom,
  };
}
