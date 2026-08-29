import { Fragment, useRef, useState } from "react";
import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { type ConversationType } from "../types";
import "./Sidebar.css";

/** 对话元数据 */
export interface ConversationMeta {
  id: string;
  title: string;
  createdAt: number;
  /** 对话类型（默认 chat） */
  type?: ConversationType;
}

interface SidebarProps {
  conversations: ConversationMeta[];
  activeId: string | null;
  onNew: () => void;
  /** 新建 Agent 画布 */
  onNewAgent: () => void;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  /** 拖拽排序后回调新的 id 顺序 */
  onReorder: (ids: string[]) => void;
  /** 是否处于折叠状态 */
  collapsed: boolean;
  /** 切换折叠/展开 */
  onToggle: () => void;
}

/** 侧边栏 —— 对话管理（新增、选择、删除、拖拽排序、折叠/展开） */
export default function Sidebar({
  conversations,
  activeId,
  onNew,
  onNewAgent,
  onSelect,
  onDelete,
  onReorder,
  collapsed,
  onToggle,
}: SidebarProps) {
  /* ===== 拖拽排序状态 ===== */
  const dragIndex = useRef<number | null>(null);
  /** 插入位置：0~N，表示插入到第 N 项之前（N=列表长度表示末尾） */
  const [insertIndex, setInsertIndex] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  /** 拖拽刚结束时抑制 click 事件 */
  const suppressClick = useRef(false);
  const listRef = useRef<HTMLDivElement>(null);

  /** 打开独立调试窗口 */
  const openDebugWindow = () => {
    new WebviewWindow("debug", {
      url: "index.html?page=debug",
      title: "对话调试",
      width: 800,
      height: 600,
      center: true,
      resizable: true,
    });
  };

  /** 拖拽开始 */
  const handleDragStart = (e: React.DragEvent, index: number) => {
    dragIndex.current = index;
    setDragging(true);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", String(index));
  };

  /** 根据光标 Y 坐标计算插入位置 */
  const calcInsertIndex = (clientY: number): number => {
    const list = listRef.current;
    if (!list) return 0;
    const items = Array.from(list.querySelectorAll(".sidebar__item"));
    for (let i = 0; i < items.length; i++) {
      const rect = items[i].getBoundingClientRect();
      const midY = rect.top + rect.height / 2;
      if (clientY < midY) return i;
    }
    return items.length; // 末尾
  };

  /** 列表容器级别的 dragover——确保任何位置都能触发 */
  const handleListDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    const idx = calcInsertIndex(e.clientY);
    setInsertIndex((prev) => (prev !== idx ? idx : prev));
  };

  /** 列表容器级别的 drop */
  const handleListDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const from = dragIndex.current;
    const to = insertIndex;
    if (from === null || to === null) { resetDrag(); return; }
    // 将插入位置转换为实际目标索引
    let target = to;
    if (from < to) target = to - 1; // 移除源项后索引偏移
    if (from === target) { resetDrag(); return; }
    const ids = conversations.map((c) => c.id);
    const [moved] = ids.splice(from, 1);
    ids.splice(target, 0, moved);
    onReorder(ids);
    resetDrag();
  };

  /** 拖拽结束 / 离开列表 */
  const resetDrag = () => {
    dragIndex.current = null;
    setInsertIndex(null);
    setDragging(false);
    suppressClick.current = true;
    setTimeout(() => { suppressClick.current = false; }, 50);
  };

  /** 离开列表时清除指示器（仅当真正离开容器时） */
  const handleListDragLeave = (e: React.DragEvent) => {
    const related = e.relatedTarget as Node | null;
    // relatedTarget 为 null 或不在容器内时才重置
    if (!related || !e.currentTarget.contains(related)) {
      setInsertIndex(null);
    }
  };

  /** 判断该插入位置是否会产生实际移动（排除拖到原位的情况） */
  const isEffectiveDrop = (idx: number): boolean => {
    const from = dragIndex.current;
    if (from === null) return false;
    // insertIndex === from 或 from+1 时，项仍在原位，属于无效拖拽
    return idx !== from && idx !== from + 1;
  };

  return (
    <aside className={`sidebar${collapsed ? " sidebar--collapsed" : ""}`}>
      {/* 顶部：标题 + 新建按钮 + 折叠切换 */}
      <div className="sidebar__header">
        {!collapsed && <span className="sidebar__title">对话列表</span>}
        <div className="sidebar__header-actions">
          <button className="sidebar__new-btn" onClick={onNew} title="新建对话">
            +💬
          </button>
          <button className="sidebar__new-btn sidebar__new-btn--agent" onClick={onNewAgent} title="新建 Agent 画布">
            +🧩
          </button>
          <button className="sidebar__new-btn sidebar__new-btn--debug" onClick={openDebugWindow} title="打开调试窗口">
            🛠
          </button>
          <button
            className="sidebar__toggle-btn"
            onClick={onToggle}
            title={collapsed ? "展开侧边栏" : "折叠侧边栏"}
          >
            {collapsed ? "»" : "«"}
          </button>
        </div>
      </div>

      {/* 对话列表 */}
      <div
        className="sidebar__list"
        ref={listRef}
        onDragOver={handleListDragOver}
        onDrop={handleListDrop}
        onDragLeave={handleListDragLeave}
      >
        {!collapsed && conversations.length === 0 && (
          <div className="sidebar__empty">
            <span className="sidebar__empty-icon">📭</span>
            <span className="sidebar__empty-text">
              暂无对话
              <br />
              点击 + 开始新对话
            </span>
          </div>
        )}
        {conversations.map((conv, index) => (
          <Fragment key={conv.id}>
            {/* 插入指示线：渲染在第 index 项之前 */}
            {dragging && insertIndex === index && isEffectiveDrop(index) && (
              <div className="sidebar__drop-indicator" />
            )}
            <div
              className={[
                "sidebar__item",
                conv.id === activeId ? "sidebar__item--active" : "",
                dragging && dragIndex.current === index ? "sidebar__item--dragging" : "",
              ].filter(Boolean).join(" ")}
              onClick={() => { if (!suppressClick.current) onSelect(conv.id); }}
              title={collapsed ? conv.title : undefined}
              draggable={!collapsed}
              onDragStart={(e) => handleDragStart(e, index)}
              onDragEnd={resetDrag}
            >
              <span className="sidebar__item-icon">{conv.type === "agent" ? "🧩" : "💬"}</span>
              {!collapsed && (
                <>
                  <span className="sidebar__item-title">{conv.title}</span>
                  <button
                    className="sidebar__item-delete"
                    title="删除对话"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(conv.id);
                    }}
                  >
                    🗑️
                  </button>
                </>
              )}
            </div>
          </Fragment>
        ))}
        {/* 末尾插入指示线 */}
        {dragging && insertIndex === conversations.length && isEffectiveDrop(conversations.length) && (
          <div className="sidebar__drop-indicator" />
        )}
      </div>
    </aside>
  );
}
