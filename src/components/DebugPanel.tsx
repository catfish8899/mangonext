import { useEffect, useRef, useState } from "react";
import { onDebugContext, type DebugPayload } from "../utils/debugEvent";
import { saveDebugHistory, loadDebugHistory } from "../utils/persistence";
import "./DebugPanel.css";

/** 槽位数量（最多追溯 5 次行动） */
const SLOT_COUNT = 5;

/** 对话调试页面 —— 独立窗口，显示最近最多 5 次模型调用的完整原始上下文 */
export default function DebugPanel() {
  /** 5 个槽位，索引越大越新（最右 = 最新） */
  const [slots, setSlots] = useState<(DebugPayload | null)[]>(() => Array(SLOT_COUNT).fill(null));
  /** 当前选中的槽位索引（默认最右侧） */
  const [selectedIdx, setSelectedIdx] = useState(SLOT_COUNT - 1);
  /** 持久化开关（默认开，此开关状态始终持久化） */
  const [persistEnabled, setPersistEnabled] = useState(true);
  /** 标记是否已完成初始加载（避免加载阶段触发保存） */
  const loadedRef = useRef(false);

  /* ===== 初始加载持久化数据 ===== */
  useEffect(() => {
    loadDebugHistory().then((data) => {
      if (data) {
        setPersistEnabled(data.persistEnabled);
        if (data.persistEnabled && Array.isArray(data.slots) && data.slots.length === SLOT_COUNT) {
          // 使用函数式更新：若加载期间已有新事件到达（slots 非全空），则不覆盖
          setSlots((prev) => {
            const hasNewEvents = prev.some((s) => s !== null);
            return hasNewEvents ? prev : (data.slots as (DebugPayload | null)[]);
          });
        }
      }
      loadedRef.current = true;
    });
  }, []);

  /* ===== 槽位变化时保存（仅在持久化开启且加载完成后） ===== */
  useEffect(() => {
    if (!loadedRef.current || !persistEnabled) return;
    saveDebugHistory({ slots, persistEnabled }).catch(() => {});
  }, [slots, persistEnabled]);

  /* ===== 持久化开关变化时始终保存开关状态 ===== */
  const togglePersist = () => {
    setPersistEnabled((prev) => {
      const next = !prev;
      if (!next) {
        // 关闭时：auto-save effect 不会触发（guard 拦截），需手动保存开关状态 + 清空槽位
        saveDebugHistory({ slots: Array(SLOT_COUNT).fill(null), persistEnabled: next }).catch(() => {});
      }
      // 开启时：不手动保存，由 auto-save effect（依赖 persistEnabled 变化）统一处理
      return next;
    });
  };

  /* ===== 一键清除所有调试历史 ===== */
  const clearHistory = () => {
    const empty = Array(SLOT_COUNT).fill(null) as (DebugPayload | null)[];
    setSlots(empty);
    setSelectedIdx(SLOT_COUNT - 1);
    saveDebugHistory({ slots: empty, persistEnabled }).catch(() => {});
  };

  /* ===== 监听调试事件 ===== */
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    onDebugContext((payload) => {
      setSlots((prev) => {
        // 找到最右侧非空槽位
        let lastFilledIdx = -1;
        for (let i = prev.length - 1; i >= 0; i--) {
          if (prev[i] !== null) { lastFilledIdx = i; break; }
        }
        // 同一次行动的后续调用，替换而非新增
        if (lastFilledIdx >= 0 && prev[lastFilledIdx]!.actionId === payload.actionId) {
          const next = [...prev];
          next[lastFilledIdx] = payload;
          return next;
        }
        // 新的用户行动，推入最右侧，其余左移
        return [...prev.slice(1), payload];
      });
    }).then((fn) => { unlisten = fn; });
    return () => { unlisten?.(); };
  }, []);

  const active = slots[selectedIdx];

  return (
    <div className="debug-panel">
      <header className="debug-panel__header">
        <span className="debug-panel__title">🛠 对话调试</span>
        {/* 模型信息：时间 - 厂商 - 模型名（中间变量区） */}
        <span className="debug-panel__meta">
          {active
            ? `${new Date(active.timestamp).toLocaleTimeString("zh-CN", { hour: "numeric", minute: "2-digit", hour12: true })} - ${active.via} - ${active.model}`
            : "\u00A0"}
        </span>
        {/* 清除按钮 + 持久化开关 + 5 个槽位小方框 */}
        <div className="debug-toolbar">
          <button
            className="debug-tool-btn debug-tool-btn--clear"
            onClick={clearHistory}
            title="清除所有调试历史"
          >
            🗑️
          </button>
          <button
            className={[
              "debug-tool-btn",
              "debug-tool-btn--persist",
              persistEnabled ? "debug-tool-btn--on" : "",
            ].filter(Boolean).join(" ")}
            onClick={togglePersist}
            title={persistEnabled ? "持久化已开启" : "持久化已关闭"}
          >
            💾
          </button>
          <div className="debug-slots">
            {slots.map((slot, i) => (
              <button
                key={i}
                className={[
                  "debug-slot",
                  slot ? "debug-slot--filled" : "",
                  i === selectedIdx ? "debug-slot--active" : "",
                ].filter(Boolean).join(" ")}
                onClick={() => setSelectedIdx(i)}
                title={slot ? `${new Date(slot.timestamp).toLocaleTimeString("zh-CN", { hour: "numeric", minute: "2-digit", hour12: true })} - ${slot.via} - ${slot.model}` : "无记录"}
              />
            ))}
          </div>
        </div>
      </header>
      <main className="debug-panel__body">
        {!active ? (
          <p className="debug-panel__placeholder">
            等待模型动作…
            <br />
            在主窗口发送消息后，这里将显示模型调用的完整上下文
          </p>
        ) : (
          <div className="debug-panel__messages">
            {active.messages.map((msg, i) => (
              <div key={i} className={`debug-msg debug-msg--${msg.role}`}>
                <div className="debug-msg__role">
                  {msg.role}
                  {msg.images && msg.images.length > 0 && (
                    <span className="debug-msg__images">🖼 ×{msg.images.length}</span>
                  )}
                </div>
                <pre className="debug-msg__content">{msg.content || "(空)"}</pre>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
