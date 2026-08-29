import { useState, useRef, useEffect, useCallback } from "react";
import {
  checkOllamaStatus,
  fetchOllamaModels,
  type OllamaModel,
  type OllamaStatus,
} from "../utils/ollama";
import { parseCloudModelId, type CloudProvider } from "../utils/openai";
import { type PersistedChatInput } from "../types";

/**
 * Ollama 状态管理 Hook
 * - 检测 Ollama 在线状态
 * - 获取本地模型列表
 * - 管理模型选择（含持久化恢复校验）
 * - 维护云端供应商引用（校验云端模型选择用）
 */
export function useOllama() {
  const [ollamaStatus, setOllamaStatus] = useState<OllamaStatus>("checking");
  const [ollamaModels, setOllamaModels] = useState<OllamaModel[]>([]);
  const [selectedModels, setSelectedModels] = useState<string[]>([""]);

  /** 云端供应商引用（供 refreshOllama 校验云端模型时使用） */
  const cloudProvidersRef = useRef<CloudProvider[]>([]);
  /** 持久化的聊天框选择状态引用（供 refreshOllama 校验时使用） */
  const persistedChatInputRef = useRef<PersistedChatInput | null>(null);

  /** 从持久化数据中恢复槽位状态的辅助函数 */
  const restoreSlots = useCallback(
    (
      persisted: PersistedChatInput,
      len: number,
      setters: {
        setSelectedPersonas: React.Dispatch<React.SetStateAction<string[]>>;
        setTavilySlotActive: React.Dispatch<React.SetStateAction<boolean[]>>;
        setExaSlotActive: React.Dispatch<React.SetStateAction<boolean[]>>;
        setFirecrawlSlotActive: React.Dispatch<React.SetStateAction<boolean[]>>;
        setMineruSlotActive: React.Dispatch<React.SetStateAction<boolean[]>>;
        setPlaywrightSlotActive: React.Dispatch<React.SetStateAction<boolean[]>>;
      }
    ) => {
      const pad = <T,>(arr: T[], fill: T, length: number) =>
        arr.slice(0, length).concat(Array(Math.max(0, length - arr.length)).fill(fill));
      setters.setSelectedPersonas(pad(persisted.selectedPersonas, "", len));
      setters.setTavilySlotActive(pad(persisted.tavilySlotActive, false, len));
      setters.setExaSlotActive(pad(persisted.exaSlotActive, false, len));
      setters.setFirecrawlSlotActive(pad(persisted.firecrawlSlotActive, false, len));
      setters.setMineruSlotActive(pad(persisted.mineruSlotActive, false, len));
      setters.setPlaywrightSlotActive(pad(persisted.playwrightSlotActive, false, len));
    },
    []
  );

  /** 刷新 Ollama 状态与模型列表（尊重已持久化的模型选择） */
  const refreshOllama = useCallback(
    (slotSetters?: Parameters<typeof restoreSlots>[2]) => {
      (async () => {
        setOllamaStatus("checking");
        const online = await checkOllamaStatus();
        if (online) {
          setOllamaStatus("online");
          const models = await fetchOllamaModels();
          setOllamaModels(models);
          if (models.length > 0) {
            const persisted = persistedChatInputRef.current;
            if (persisted && persisted.selectedModels.length > 0) {
              const providers = cloudProvidersRef.current;
              const restored = persisted.selectedModels.map((m) => {
                if (m.startsWith("cloud:")) {
                  const { providerId } = parseCloudModelId(m);
                  return providers.some((cp) => cp.id === providerId) ? m : models[0].name;
                }
                return models.some((model) => model.name === m) ? m : models[0].name;
              });
              setSelectedModels(restored);
              if (slotSetters) restoreSlots(persisted, restored.length, slotSetters);
              persistedChatInputRef.current = null;
            } else {
              setSelectedModels((prev) => {
                const updated = prev.map((m) =>
                  models.some((model) => model.name === m) ? m : models[0].name
                );
                return updated.map((m) => m || models[0].name);
              });
            }
          } else {
            setSelectedModels([""]);
          }
        } else {
          setOllamaStatus("offline");
          setOllamaModels([]);
          const persisted = persistedChatInputRef.current;
          if (persisted && persisted.selectedModels.length > 0) {
            const providers = cloudProvidersRef.current;
            const restored = persisted.selectedModels.map((m) => {
              if (m.startsWith("cloud:")) {
                const { providerId } = parseCloudModelId(m);
                return providers.some((cp) => cp.id === providerId) ? m : "";
              }
              return "";
            });
            if (restored.every((m) => !m)) {
              setSelectedModels([""]);
            } else {
              setSelectedModels(restored);
              if (slotSetters) restoreSlots(persisted, restored.length, slotSetters);
            }
            persistedChatInputRef.current = null;
          } else {
            setSelectedModels([""]);
          }
        }
      })();
    },
    [restoreSlots]
  );

  /** 应用启动时自动检测 Ollama（首次不传 slotSetters，由 App 层在数据加载后手动触发） */
  useEffect(() => {
    refreshOllama();
  }, [refreshOllama]);

  return {
    ollamaStatus,
    ollamaModels,
    selectedModels,
    setSelectedModels,
    refreshOllama,
    cloudProvidersRef,
    persistedChatInputRef,
  };
}
