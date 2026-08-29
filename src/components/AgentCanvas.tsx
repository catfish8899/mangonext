import { useCallback, useRef, useState, useEffect } from "react";
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  useReactFlow,
  type Node,
  type Edge,
  type NodeChange,
  type EdgeChange,
  type OnConnect,
  type Connection,
  type NodeTypes,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import "./AgentCanvas.css";

/* ===== 自定义节点组件 ===== */

/** 角色节点 */
function RoleNode({ data }: { data: { label: string } }) {
  return (
    <div className="agent-node agent-node--role">
      <span className="agent-node__icon">🎭</span>
      <span className="agent-node__label">{data.label}</span>
    </div>
  );
}

/** 用户节点 */
function UserNode({ data }: { data: { label: string } }) {
  return (
    <div className="agent-node agent-node--user">
      <span className="agent-node__icon">👨🏽</span>
      <span className="agent-node__label">{data.label}</span>
    </div>
  );
}

/** 注册自定义节点类型 */
const nodeTypes: NodeTypes = {
  roleNode: RoleNode as unknown as NodeTypes["roleNode"],
  userNode: UserNode as unknown as NodeTypes["userNode"],
};

/* ===== 节点菜单配置 ===== */

interface NodeMenuItem {
  /** 节点类型标识 */
  type: string;
  /** 显示名称 */
  label: string;
  /** 图标 */
  icon: string;
}

const NODE_MENU: NodeMenuItem[] = [
  { type: "roleNode", label: "角色", icon: "🎭" },
  { type: "userNode", label: "用户", icon: "👨🏽" },
];

/* ===== 初始状态 ===== */

const initialNodes: Node[] = [];
const initialEdges: Edge[] = [];

/* ===== 撤销/重做历史管理 ===== */

/** 画布快照 */
interface CanvasSnapshot {
  nodes: Node[];
  edges: Edge[];
}

/** 最大历史步数 */
const MAX_HISTORY = 99;

/** 内存级撤销/重做 Hook（程序关闭后不保留） */
function useHistory() {
  const pastRef = useRef<CanvasSnapshot[]>([]);
  const futureRef = useRef<CanvasSnapshot[]>([]);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  /** 同步按钮可用状态 */
  const sync = () => {
    setCanUndo(pastRef.current.length > 0);
    setCanRedo(futureRef.current.length > 0);
  };

  /** 记录一步快照（在变更发生前调用） */
  const push = useCallback((snapshot: CanvasSnapshot) => {
    pastRef.current = [...pastRef.current.slice(-(MAX_HISTORY - 1)), snapshot];
    futureRef.current = [];
    sync();
  }, []);

  /** 撤销：返回需要恢复的快照，同时把当前状态压入 future */
  const undo = useCallback((current: CanvasSnapshot): CanvasSnapshot | null => {
    if (pastRef.current.length === 0) return null;
    const prev = pastRef.current[pastRef.current.length - 1];
    pastRef.current = pastRef.current.slice(0, -1);
    futureRef.current = [...futureRef.current, current];
    sync();
    return prev;
  }, []);

  /** 重做：返回需要恢复的快照，同时把当前状态压入 past */
  const redo = useCallback((current: CanvasSnapshot): CanvasSnapshot | null => {
    if (futureRef.current.length === 0) return null;
    const next = futureRef.current[futureRef.current.length - 1];
    futureRef.current = futureRef.current.slice(0, -1);
    pastRef.current = [...pastRef.current, current];
    sync();
    return next;
  }, []);

  return { canUndo, canRedo, push, undo, redo };
}

/* ===== 主题检测 ===== */

/** 检测当前是否为深色主题（监听 data-theme 属性变化） */
function useIsDark(): boolean {
  const [isDark, setIsDark] = useState(() => {
    const theme = document.documentElement.getAttribute("data-theme");
    if (theme === "dark") return true;
    if (theme === "system") return window.matchMedia("(prefers-color-scheme: dark)").matches;
    return false;
  });

  useEffect(() => {
    const update = () => {
      const theme = document.documentElement.getAttribute("data-theme");
      if (theme === "dark") setIsDark(true);
      else if (theme === "system") setIsDark(window.matchMedia("(prefers-color-scheme: dark)").matches);
      else setIsDark(false);
    };
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", update);
    return () => { observer.disconnect(); mq.removeEventListener("change", update); };
  }, []);

  return isDark;
}

/* ===== 画布内部组件（需要 ReactFlowProvider 上下文） ===== */

function AgentCanvasInner({ conversationId: _conversationId }: { conversationId: string }) {
  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);
  const isDark = useIsDark();
  const reactFlowWrapper = useRef<HTMLDivElement>(null);
  const { screenToFlowPosition } = useReactFlow();
  const { canUndo, canRedo, push, undo, redo } = useHistory();

  /** 获取当前画布快照 */
  const getSnapshot = useCallback((): CanvasSnapshot => ({
    nodes: JSON.parse(JSON.stringify(nodes)),
    edges: JSON.parse(JSON.stringify(edges)),
  }), [nodes, edges]);

  /** 恢复快照 */
  const restoreSnapshot = useCallback((snap: CanvasSnapshot) => {
    setNodes(snap.nodes);
    setEdges(snap.edges);
  }, [setNodes, setEdges]);

  /** 包装 onNodesChange —— 在删除/拖拽结束时记录历史 */
  const handleNodesChange = useCallback((changes: NodeChange[]) => {
    const hasRemove = changes.some((c) => c.type === "remove");
    const hasDragEnd = changes.some((c) => c.type === "position" && !(c as { dragging?: boolean }).dragging);
    if (hasRemove || hasDragEnd) {
      push(getSnapshot());
    }
    onNodesChange(changes);
  }, [onNodesChange, push, getSnapshot]);

  /** 包装 onEdgesChange —— 在删除时记录历史 */
  const handleEdgesChange = useCallback((changes: EdgeChange[]) => {
    const hasRemove = changes.some((c) => c.type === "remove");
    if (hasRemove) {
      push(getSnapshot());
    }
    onEdgesChange(changes);
  }, [onEdgesChange, push, getSnapshot]);

  /** 连线回调 */
  const onConnect: OnConnect = useCallback(
    (connection: Connection) => {
      push(getSnapshot());
      setEdges((eds) => [...eds, { id: `e-${Date.now()}`, ...connection } as Edge]);
    },
    [setEdges, push, getSnapshot]
  );

  /** 撤销 */
  const handleUndo = useCallback(() => {
    const snap = undo(getSnapshot());
    if (snap) restoreSnapshot(snap);
  }, [undo, getSnapshot, restoreSnapshot]);

  /** 重做 */
  const handleRedo = useCallback(() => {
    const snap = redo(getSnapshot());
    if (snap) restoreSnapshot(snap);
  }, [redo, getSnapshot, restoreSnapshot]);

  /** 拖拽经过画布 —— 必须阻止默认行为才能触发 drop */
  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  }, []);

  /** 松手放置节点 */
  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      const type = event.dataTransfer.getData("application/reactflow-type");
      const label = event.dataTransfer.getData("application/reactflow-label");
      if (!type) return;

      // 记录历史
      push(getSnapshot());

      // 将屏幕坐标转换为画布坐标
      const position = screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });

      const newNode: Node = {
        id: `${type}-${Date.now()}`,
        type,
        position,
        data: { label: label || type },
      };
      setNodes((nds) => [...nds, newNode]);
    },
    [screenToFlowPosition, setNodes, push, getSnapshot]
  );

  /** 菜单项拖拽开始 —— 写入节点类型信息 */
  const onMenuDragStart = (event: React.DragEvent, item: NodeMenuItem) => {
    event.dataTransfer.setData("application/reactflow-type", item.type);
    event.dataTransfer.setData("application/reactflow-label", item.label);
    event.dataTransfer.effectAllowed = "move";
  };

  return (
    <div className="agent-canvas" ref={reactFlowWrapper}>
      {/* 左上角撤销/重做按钮 */}
      <div className="agent-canvas__history">
        <button
          className="agent-canvas__history-btn"
          onClick={handleUndo}
          disabled={!canUndo}
          title="撤销"
        >
          ↩
        </button>
        <button
          className="agent-canvas__history-btn"
          onClick={handleRedo}
          disabled={!canRedo}
          title="重做"
        >
          ↪
        </button>
      </div>

      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={handleNodesChange}
        onEdgesChange={handleEdgesChange}
        onConnect={onConnect}
        onDrop={onDrop}
        onDragOver={onDragOver}
        nodeTypes={nodeTypes}
        fitView
        className="agent-canvas__flow"
        defaultEdgeOptions={{ animated: true }}
        proOptions={{ hideAttribution: true }}
      >
        <Background gap={20} size={1} />
        <Controls showInteractive={false} />
        <MiniMap
          nodeStrokeWidth={3}
          pannable
          zoomable
          maskColor={isDark ? "rgba(23, 23, 22, 0.75)" : "rgba(255, 255, 255, 0.75)"}
          nodeColor={isDark ? "#8e8e8a" : "#717171"}
        />
      </ReactFlow>

      {/* 空画布提示 */}
      {nodes.length === 0 && (
        <div className="agent-canvas__empty">
          <span className="agent-canvas__empty-icon">🧩</span>
          <span className="agent-canvas__empty-text">Agent 画布</span>
          <span className="agent-canvas__empty-hint">从下方拖拽节点到画布开始构建工作流</span>
        </div>
      )}

      {/* 底部节点菜单栏 */}
      <div className="agent-canvas__menu">
        {NODE_MENU.map((item) => (
          <div
            key={item.type}
            className="agent-canvas__menu-item"
            draggable
            onDragStart={(e) => onMenuDragStart(e, item)}
          >
            <span className="agent-canvas__menu-icon">{item.icon}</span>
            <span className="agent-canvas__menu-label">{item.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ===== 对外导出（包裹 Provider） ===== */

interface AgentCanvasProps {
  /** 当前 agent 对话 ID（用于未来持久化画布状态） */
  conversationId: string;
}

export default function AgentCanvas({ conversationId }: AgentCanvasProps) {
  return (
    <ReactFlowProvider>
      <AgentCanvasInner conversationId={conversationId} />
    </ReactFlowProvider>
  );
}
