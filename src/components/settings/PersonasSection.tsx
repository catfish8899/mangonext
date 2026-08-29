import { useState } from "react";
import type { Persona } from "../../App";
import "./settings-personas.css";

/* ===== 角色设定管理区域 ===== */
export default function PersonasSection({
  personas,
  onPersonasChange,
}: {
  personas: Persona[];
  onPersonasChange: (p: Persona[]) => void;
}) {
  /** 是否处于编辑/新建模式 */
  const [editing, setEditing] = useState(false);
  /** 当前编辑的角色 ID（null 表示新建） */
  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editPrompt, setEditPrompt] = useState("");
  /** 重名错误提示 */
  const [nameError, setNameError] = useState("");

  /** 生成简易 ID */
  const genId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  /** 打开新建表单 */
  const handleAdd = () => {
    setEditing(true);
    setEditId(null);
    setEditName("");
    setEditPrompt("");
    setNameError("");
  };

  /** 打开编辑表单 */
  const handleEdit = (persona: Persona) => {
    setEditing(true);
    setEditId(persona.id);
    setEditName(persona.name);
    setEditPrompt(persona.systemPrompt);
    setNameError("");
  };

  /** 校验名字是否重复（排除当前编辑项） */
  const validateName = (name: string): boolean => {
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError("角色名字不能为空");
      return false;
    }
    const duplicate = personas.some(
      (p) => p.name === trimmed && p.id !== editId
    );
    if (duplicate) {
      setNameError("已存在同名角色，请使用其他名字");
      return false;
    }
    setNameError("");
    return true;
  };

  /** 保存（新建或更新） */
  const handleSave = () => {
    if (!validateName(editName)) return;
    const trimmedName = editName.trim();
    if (editId) {
      // 更新已有角色
      onPersonasChange(
        personas.map((p) =>
          p.id === editId
            ? { ...p, name: trimmedName, systemPrompt: editPrompt }
            : p
        )
      );
    } else {
      // 新建角色
      onPersonasChange([
        ...personas,
        { id: genId(), name: trimmedName, systemPrompt: editPrompt },
      ]);
    }
    setEditing(false);
  };

  /** 删除角色 */
  const handleDelete = (id: string) => {
    onPersonasChange(personas.filter((p) => p.id !== id));
  };

  /** 取消编辑 */
  const handleCancel = () => {
    setEditing(false);
    setNameError("");
  };

  return (
    <>
      <p className="settings-section-desc">
        管理角色设定（Persona），每个角色包含名字与系统提示词。角色名字不可重复。
      </p>

      {/* 新建/编辑表单 */}
      {editing ? (
        <div className="persona-form">
          <h3 className="persona-form__title">
            {editId ? "编辑角色" : "新建角色"}
          </h3>
          <div className="persona-form__field">
            <label className="persona-form__label">角色名字</label>
            <input
              className={`persona-form__input${nameError ? " persona-form__input--error" : ""}`}
              value={editName}
              onChange={(e) => {
                setEditName(e.target.value);
                if (nameError) validateName(e.target.value);
              }}
              placeholder="例如：翻译专家、代码助手..."
              maxLength={30}
            />
            {nameError && <span className="persona-form__error">{nameError}</span>}
          </div>
          <div className="persona-form__field">
            <label className="persona-form__label">系统提示词</label>
            <textarea
              className="persona-form__textarea"
              value={editPrompt}
              onChange={(e) => setEditPrompt(e.target.value)}
              placeholder="输入该角色的 System Prompt，用于指导模型行为..."
              rows={5}
            />
          </div>
          <div className="persona-form__actions">
            <button className="persona-btn persona-btn--primary" onClick={handleSave}>
              保存
            </button>
            <button className="persona-btn" onClick={handleCancel}>
              取消
            </button>
          </div>
        </div>
      ) : (
        <button className="persona-add-btn" onClick={handleAdd}>
          + 新建角色
        </button>
      )}

      {/* 角色列表（编辑已有项时隐藏该项卡片） */}
      {personas.filter((p) => !(editing && p.id === editId)).length === 0 && !editing ? (
        <div className="persona-empty">
          <span className="persona-empty__icon">🎭</span>
          <p className="persona-empty__text">尚未创建任何角色</p>
          <p className="persona-empty__hint">点击"新建角色"添加第一个角色设定</p>
        </div>
      ) : (
        <ul className="persona-list">
          {personas.filter((p) => !(editing && p.id === editId)).map((persona) => (
            <li key={persona.id} className="persona-item">
              <div className="persona-item__info">
                <span className="persona-item__name">{persona.name}</span>
                <span className="persona-item__prompt">
                  {persona.systemPrompt
                    ? persona.systemPrompt.length > 60
                      ? persona.systemPrompt.slice(0, 60) + "..."
                      : persona.systemPrompt
                    : "（无系统提示词）"}
                </span>
              </div>
              <div className="persona-item__actions">
                <button
                  className="persona-item__btn"
                  onClick={() => handleEdit(persona)}
                  title="编辑"
                >
                  ✏️
                </button>
                <button
                  className="persona-item__btn persona-item__btn--danger"
                  onClick={() => handleDelete(persona.id)}
                  title="删除"
                >
                  🗑️
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
