import { useState } from "react";
import {
  testCloudConnection,
  type CloudProvider,
} from "../../utils/openai";
import "./settings-cloud.css";

/* ===== 云端模型管理区域 ===== */
export default function CloudModelsSection({
  cloudProviders,
  onCloudProvidersChange,
}: {
  cloudProviders: CloudProvider[];
  onCloudProvidersChange: (providers: CloudProvider[]) => void;
}) {
  /** 是否处于编辑/新建模式 */
  const [editing, setEditing] = useState(false);
  /** 当前编辑的供应商 ID（null 表示新建） */
  const [editId, setEditId] = useState<string | null>(null);
  const [editProviderName, setEditProviderName] = useState("");
  const [editBaseUrl, setEditBaseUrl] = useState("");
  const [editApiKey, setEditApiKey] = useState("");
  /** 多模型名称列表 */
  const [editModels, setEditModels] = useState<string[]>([""]);
  /** 表单校验错误 */
  const [formError, setFormError] = useState("");
  /** 连接测试状态 */
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

  /** 生成简易 ID */
  const genId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  /** 打开新建表单 */
  const handleAdd = () => {
    setEditing(true);
    setEditId(null);
    setEditProviderName("");
    setEditBaseUrl("");
    setEditApiKey("");
    setEditModels([""]);
    setFormError("");
    setTestResult(null);
  };

  /** 打开编辑表单 */
  const handleEdit = (provider: CloudProvider) => {
    setEditing(true);
    setEditId(provider.id);
    setEditProviderName(provider.providerName);
    setEditBaseUrl(provider.baseUrl);
    setEditApiKey(provider.apiKey);
    setEditModels(provider.models.length > 0 ? [...provider.models] : [""]);
    setFormError("");
    setTestResult(null);
  };

  /** 校验供应商名称是否重复（排除当前编辑项） */
  const validateProviderName = (name: string): boolean => {
    const trimmed = name.trim();
    if (!trimmed) {
      setFormError("供应商名称不能为空");
      return false;
    }
    const duplicate = cloudProviders.some(
      (p) => p.providerName === trimmed && p.id !== editId
    );
    if (duplicate) {
      setFormError("已存在同名供应商，请使用其他名称");
      return false;
    }
    return true;
  };

  /** 校验表单必填项 */
  const validateForm = (): boolean => {
    if (!validateProviderName(editProviderName)) return false;
    if (!editBaseUrl.trim()) {
      setFormError("服务网址不能为空");
      return false;
    }
    if (!editApiKey.trim()) {
      setFormError("API 密钥不能为空");
      return false;
    }
    // 至少需要一个非空模型名称
    const validModels = editModels.map((m) => m.trim()).filter(Boolean);
    if (validModels.length === 0) {
      setFormError("至少需要填写一个模型名称");
      return false;
    }
    // 检查模型名称是否重复
    if (new Set(validModels).size !== validModels.length) {
      setFormError("模型名称不能重复");
      return false;
    }
    setFormError("");
    return true;
  };

  /** 保存（新建或更新） */
  const handleSave = () => {
    if (!validateForm()) return;
    const validModels = editModels.map((m) => m.trim()).filter(Boolean);
    const providerData: CloudProvider = {
      id: editId ?? genId(),
      providerName: editProviderName.trim(),
      models: validModels,
      baseUrl: editBaseUrl.trim(),
      apiKey: editApiKey.trim(),
    };
    if (editId) {
      onCloudProvidersChange(
        cloudProviders.map((p) => (p.id === editId ? providerData : p))
      );
    } else {
      onCloudProvidersChange([...cloudProviders, providerData]);
    }
    setEditing(false);
  };

  /** 删除供应商 */
  const handleDelete = (id: string) => {
    onCloudProvidersChange(cloudProviders.filter((p) => p.id !== id));
  };

  /** 取消编辑 */
  const handleCancel = () => {
    setEditing(false);
    setFormError("");
    setTestResult(null);
  };

  /** 测试连接 */
  const handleTest = async () => {
    if (!editBaseUrl.trim() || !editApiKey.trim()) {
      setFormError("测试连接需要填写服务网址和 API 密钥");
      return;
    }
    setTesting(true);
    setTestResult(null);
    const result = await testCloudConnection({
      id: editId ?? "test",
      providerName: editProviderName.trim() || "测试",
      models: [],
      baseUrl: editBaseUrl.trim(),
      apiKey: editApiKey.trim(),
    });
    setTestResult(result);
    setTesting(false);
  };

  /** 添加一个模型输入框 */
  const handleAddModel = () => {
    setEditModels([...editModels, ""]);
  };

  /** 移除指定模型输入框（至少保留 1 个） */
  const handleRemoveModel = (index: number) => {
    if (editModels.length <= 1) return;
    setEditModels(editModels.filter((_, i) => i !== index));
  };

  /** 修改指定模型输入框的值 */
  const handleModelChange = (index: number, value: string) => {
    const next = [...editModels];
    next[index] = value;
    setEditModels(next);
  };

  return (
    <>
      <p className="settings-section-desc">
        管理符合 OpenAI API 规范的云端模型（如 DeepSeek、Gemini 等）。供应商名称不可重复，同一供应商可添加多个模型。
      </p>

      {/* 新建/编辑表单 */}
      {editing ? (
        <div className="cloud-form">
          <h3 className="cloud-form__title">
            {editId ? "编辑供应商" : "新增供应商"}
          </h3>
          <div className="cloud-form__field">
            <label className="cloud-form__label">供应商名称（唯一）</label>
            <input
              className="cloud-form__input"
              value={editProviderName}
              onChange={(e) => {
                setEditProviderName(e.target.value);
                if (formError) setFormError("");
              }}
              placeholder="例如：DeepSeek、Gemini、Moonshot..."
              maxLength={30}
            />
          </div>
          <div className="cloud-form__field">
            <label className="cloud-form__label">服务网址 (Base URL)</label>
            <input
              className="cloud-form__input"
              value={editBaseUrl}
              onChange={(e) => setEditBaseUrl(e.target.value)}
              placeholder="例如：https://api.deepseek.com/v1"
            />
          </div>
          <div className="cloud-form__field">
            <label className="cloud-form__label">API 密钥</label>
            <input
              className="cloud-form__input"
              type="password"
              value={editApiKey}
              onChange={(e) => setEditApiKey(e.target.value)}
              placeholder="输入 API Key..."
            />
          </div>
          {/* 多模型名称管理 */}
          <div className="cloud-form__field">
            <label className="cloud-form__label">模型名称（可添加多个）</label>
            <div className="cloud-models-inputs">
              {editModels.map((model, idx) => (
                <div key={idx} className="cloud-model-row">
                  <input
                    className="cloud-form__input"
                    value={model}
                    onChange={(e) => handleModelChange(idx, e.target.value)}
                    placeholder="例如：deepseek-chat"
                    maxLength={60}
                  />
                  {editModels.length > 1 && (
                    <button
                      className="cloud-model-remove"
                      onClick={() => handleRemoveModel(idx)}
                      title="移除该模型"
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
            </div>
            <button className="cloud-model-add-btn" onClick={handleAddModel}>
              + 添加模型
            </button>
          </div>
          {formError && <span className="cloud-form__error">{formError}</span>}
          {/* 连接测试结果 */}
          {testResult && (
            <div className={`cloud-test-result cloud-test-result--${testResult.success ? "success" : "fail"}`}>
              <span className="cloud-test-result__icon">{testResult.success ? "✅" : "❌"}</span>
              <span className="cloud-test-result__msg">{testResult.message}</span>
            </div>
          )}
          <div className="cloud-form__actions">
            <button className="persona-btn persona-btn--primary" onClick={handleSave}>
              保存
            </button>
            <button
              className="persona-btn"
              onClick={handleTest}
              disabled={testing}
            >
              {testing ? "测试中..." : "🔗 测试连接"}
            </button>
            <button className="persona-btn" onClick={handleCancel}>
              取消
            </button>
          </div>
        </div>
      ) : (
        <button className="persona-add-btn" onClick={handleAdd}>
          + 新增供应商
        </button>
      )}

      {/* 供应商列表（编辑已有项时隐藏该项卡片） */}
      {cloudProviders.filter((p) => !(editing && p.id === editId)).length === 0 && !editing ? (
        <div className="persona-empty">
          <span className="persona-empty__icon">☁️</span>
          <p className="persona-empty__text">尚未配置任何云端模型</p>
          <p className="persona-empty__hint">点击"新增供应商"添加第一个 OpenAI 兼容模型服务</p>
        </div>
      ) : (
        <ul className="cloud-list">
          {cloudProviders.filter((p) => !(editing && p.id === editId)).map((provider) => (
            <li key={provider.id} className="cloud-item">
              <div className="cloud-item__info">
                <span className="cloud-item__name">{provider.providerName}</span>
                <span className="cloud-item__url">{provider.baseUrl}</span>
                <div className="cloud-item__models">
                  {provider.models.map((m) => (
                    <span key={m} className="cloud-item__model-tag">{m}</span>
                  ))}
                </div>
              </div>
              <div className="cloud-item__actions">
                <span className="cloud-item__badge">云端</span>
                <button
                  className="persona-item__btn"
                  onClick={() => handleEdit(provider)}
                  title="编辑"
                >
                  ✏️
                </button>
                <button
                  className="persona-item__btn persona-item__btn--danger"
                  onClick={() => handleDelete(provider.id)}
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
