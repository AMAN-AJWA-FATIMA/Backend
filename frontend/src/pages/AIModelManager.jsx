import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';

const EMPTY_FORM = {
  provider: '',
  model_name: '',
  model_type: 'external',
  endpoint_url: '',
  api_key_env: 'OPENROUTER_API_KEY',
  local_model_path: '',
  download_url: '',
  expected_sha256: '',
  is_active: false,
};

function errorMessage(error) {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

function formatBytes(value) {
  if (!Number.isFinite(value) || value <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const index = Math.min(
    Math.floor(Math.log(value) / Math.log(1024)),
    units.length - 1,
  );
  return `${(value / 1024 ** index).toFixed(index ? 1 : 0)} ${units[index]}`;
}

function ModelEditor({ model, onSaved, onCancel }) {
  const [form, setForm] = useState(() =>
    model
      ? {
          provider: model.provider || '',
          model_name: model.model_name || '',
          model_type: model.model_type,
          endpoint_url: model.endpoint_url || '',
          api_key_env: model.api_key_env || 'OPENROUTER_API_KEY',
          local_model_path: model.local_model_path || '',
          download_url: model.download_url || '',
          expected_sha256: model.expected_sha256 || '',
          is_active: Boolean(model.is_active),
        }
      : EMPTY_FORM,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function update(event) {
    const { name, value, type, checked } = event.target;
    setForm((current) => ({
      ...current,
      [name]: type === 'checkbox' ? checked : value,
    }));
  }

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError('');

    const payload = {
      provider: form.provider.trim(),
      model_name: form.model_name.trim(),
      is_active: form.is_active,
    };

    if (!model) payload.model_type = form.model_type;

    if (form.model_type === 'external') {
      payload.endpoint_url = form.endpoint_url.trim();
      payload.api_key_env = form.api_key_env;
    } else {
      payload.local_model_path = form.local_model_path.trim();
      payload.download_url = form.download_url.trim() || null;
      payload.expected_sha256 = form.expected_sha256.trim() || null;
    }

    try {
      if (model) {
        await api(`/ai-tutor/admin/models/${model.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await api('/ai-tutor/admin/models', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      await onSaved();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="admin-editor model-editor" onSubmit={submit}>
      <div className="admin-card-heading">
        <div>
          <span className="admin-kicker">
            {model ? 'EDIT CONFIGURATION' : 'NEW CONFIGURATION'}
          </span>
          <h3>{model ? 'Update AI model' : 'Configure an AI model'}</h3>
        </div>
        <button
          type="button"
          className="admin-button secondary"
          onClick={onCancel}
        >
          Cancel
        </button>
      </div>

      <div className="model-form-grid">
        <label className="admin-field">
          <span>Provider</span>
          <input
            name="provider"
            value={form.provider}
            onChange={update}
            placeholder="e.g. OpenRouter"
            maxLength={50}
            required
          />
        </label>

        <label className="admin-field">
          <span>Model name</span>
          <input
            name="model_name"
            value={form.model_name}
            onChange={update}
            placeholder="e.g. openrouter/free"
            maxLength={150}
            required
          />
        </label>

        <label className="admin-field">
          <span>Model type</span>
          <select
            name="model_type"
            value={form.model_type}
            onChange={update}
            disabled={Boolean(model)}
          >
            <option value="external">External API</option>
            <option value="local">Local GGUF model</option>
          </select>
          {model && <small>Model type cannot be changed after creation.</small>}
        </label>

        {form.model_type === 'external' ? (
          <>
            <label className="admin-field">
              <span>API endpoint URL</span>
              <input
                name="endpoint_url"
                type="url"
                value={form.endpoint_url}
                onChange={update}
                placeholder="https://..."
                maxLength={2048}
                required
              />
            </label>
            <label className="admin-field">
              <span>API key environment variable</span>
              <select
                name="api_key_env"
                value={form.api_key_env}
                onChange={update}
              >
                <option value="OPENROUTER_API_KEY">OPENROUTER_API_KEY</option>
                <option value="OPENAI_API_KEY">OPENAI_API_KEY</option>
              </select>
              <small>
                Configure the actual key on the server. It is never entered or
                displayed here.
              </small>
            </label>
          </>
        ) : (
          <>
            <label className="admin-field">
              <span>Local model path</span>
              <input
                name="local_model_path"
                value={form.local_model_path}
                onChange={update}
                placeholder="models/tutor.gguf"
                maxLength={1024}
                required
              />
              <small>Path relative to the configured local models directory.</small>
            </label>
            <label className="admin-field">
              <span>Download URL (HTTPS)</span>
              <input
                name="download_url"
                type="url"
                value={form.download_url}
                onChange={update}
                placeholder="https://host/model.gguf"
                maxLength={2048}
              />
            </label>
            <label className="admin-field model-full-field">
              <span>Expected SHA-256 (optional)</span>
              <input
                name="expected_sha256"
                value={form.expected_sha256}
                onChange={update}
                placeholder="64 hexadecimal characters"
                maxLength={64}
              />
            </label>
          </>
        )}
      </div>

      <label className="model-active-toggle">
        <input
          type="checkbox"
          name="is_active"
          checked={form.is_active}
          onChange={update}
        />
        Set as active model
      </label>

      {error && <div className="admin-error" role="alert">{error}</div>}

      <div className="admin-actions">
        <button className="admin-button primary" disabled={saving}>
          {saving ? 'Saving…' : model ? 'Save changes' : 'Create model'}
        </button>
      </div>
    </form>
  );
}

export default function AIModelManager() {
  const [models, setModels] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [editing, setEditing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [testResult, setTestResult] = useState(null);

  const selected = models.find((item) => item.id === selectedId) || null;
  const hasActiveDownload = models.some(
    (item) => item.download_status === 'downloading',
  );

  const loadModels = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    try {
      const result = await api('/ai-tutor/admin/models');
      const list = Array.isArray(result) ? result : [];
      setModels(list);
      setSelectedId((current) =>
        list.some((item) => item.id === current)
          ? current
          : list[0]?.id || '',
      );
      setError('');
      return list;
    } catch (requestError) {
      setError(errorMessage(requestError));
      return [];
    } finally {
      if (showLoading) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadModels();
  }, [loadModels]);

  useEffect(() => {
    if (!hasActiveDownload) return undefined;
    const timer = window.setInterval(() => {
      loadModels(false);
    }, 2000);
    return () => window.clearInterval(timer);
  }, [hasActiveDownload, loadModels]);

  async function refreshAfterChange(message) {
    setCreating(false);
    setEditing(false);
    setNotice(message);
    setTestResult(null);
    await loadModels();
  }

  async function perform(action, endpoint, method, successMessage) {
    setBusy(action);
    setError('');
    setNotice('');
    setTestResult(null);
    try {
      await api(endpoint, { method });
      setNotice(successMessage);
      await loadModels();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy('');
    }
  }

  async function testModel(model) {
    setBusy(`test-${model.id}`);
    setError('');
    setNotice('');
    setTestResult(null);
    try {
      const result = await api(`/ai-tutor/admin/models/${model.id}/test`, {
        method: 'POST',
      });
      setTestResult({ ...result, modelName: model.model_name });
      setNotice('Model test completed.');
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy('');
    }
  }

  async function deleteModel(model) {
    if (!window.confirm(`Delete model "${model.model_name}"? This cannot be undone.`)) {
      return;
    }
    await perform(
      `delete-${model.id}`,
      `/ai-tutor/admin/models/${model.id}`,
      'DELETE',
      'Model configuration deleted.',
    );
  }

  function statusLabel(model) {
    if (model.model_type === 'external') return 'External API';
    return model.download_status || 'not_required';
  }

  return (
    <div className="model-manager">
      <div className="admin-page-heading model-page-heading">
        <div>
          <span className="admin-kicker">MODEL CONFIGURATION</span>
          <h3>AI models</h3>
          <p className="muted">
            Configure external providers and manage downloadable local models.
          </p>
        </div>
        <button
          className="admin-button primary"
          onClick={() => {
            setCreating(true);
            setEditing(false);
            setError('');
          }}
        >
          + Add model
        </button>
      </div>

      {error && <div className="admin-alert error" role="alert">{error}</div>}
      {notice && <div className="admin-alert success" role="status">{notice}</div>}

      {creating && (
        <ModelEditor
          onSaved={() => refreshAfterChange('Model configuration created.')}
          onCancel={() => setCreating(false)}
        />
      )}

      <div className="model-layout">
        <section className="admin-panel">
          <div className="admin-card-heading">
            <div>
              <span className="admin-kicker">CONFIGURED MODELS</span>
              <h3>Model library</h3>
            </div>
            <span className="admin-count">{models.length}</span>
          </div>

          {loading ? (
            <p className="muted">Loading models…</p>
          ) : models.length === 0 ? (
            <div className="admin-empty">
              <h4>No models configured</h4>
              <p>Add an external API or local model configuration.</p>
            </div>
          ) : (
            <div className="admin-avatar-list">
              {models.map((model) => (
                <button
                  type="button"
                  key={model.id}
                  className={`admin-avatar-item ${selectedId === model.id ? 'selected' : ''}`}
                  onClick={() => {
                    setSelectedId(model.id);
                    setEditing(false);
                    setTestResult(null);
                  }}
                >
                  <span className="admin-avatar-icon">
                    {model.model_type === 'local' ? 'L' : 'API'}
                  </span>
                  <span className="admin-avatar-copy">
                    <strong>{model.model_name}</strong>
                    <small>{model.provider} · {statusLabel(model)}</small>
                  </span>
                  <span className={`admin-status-dot ${model.is_active ? 'active' : ''}`} />
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="admin-panel admin-detail-panel">
          {!selected ? (
            <div className="admin-empty">
              <h3>Select a model</h3>
              <p>Choose a model from the library or add a new configuration.</p>
            </div>
          ) : editing ? (
            <ModelEditor
              key={selected.id}
              model={selected}
              onSaved={() => refreshAfterChange('Model configuration updated.')}
              onCancel={() => setEditing(false)}
            />
          ) : (
            <>
              <div className="admin-card-heading model-detail-heading">
                <div>
                  <span className="admin-kicker">
                    {selected.model_type === 'local' ? 'LOCAL MODEL' : 'EXTERNAL PROVIDER'}
                  </span>
                  <h3>{selected.model_name}</h3>
                  <span className={`admin-status-label ${selected.is_active ? 'active' : ''}`}>
                    {selected.is_active ? 'Active configuration' : 'Inactive configuration'}
                  </span>
                </div>
                <div className="admin-actions">
                  <button
                    className="admin-button secondary"
                    onClick={() => setEditing(true)}
                    disabled={selected.download_status === 'downloading'}
                  >
                    Edit
                  </button>
                  <button
                    className="admin-button danger"
                    onClick={() => deleteModel(selected)}
                    disabled={
                      busy === `delete-${selected.id}` ||
                      selected.download_status === 'downloading'
                    }
                  >
                    {busy === `delete-${selected.id}` ? 'Deleting…' : 'Delete'}
                  </button>
                </div>
              </div>

              <dl className="model-metadata">
                <div><dt>Provider</dt><dd>{selected.provider}</dd></div>
                <div><dt>Type</dt><dd>{selected.model_type}</dd></div>
                <div><dt>Status</dt><dd>{statusLabel(selected)}</dd></div>
                {selected.model_type === 'external' ? (
                  <>
                    <div><dt>Endpoint</dt><dd>{selected.endpoint_url || 'Not configured'}</dd></div>
                    <div><dt>API key variable</dt><dd>{selected.api_key_env || 'Not configured'}</dd></div>
                  </>
                ) : (
                  <>
                    <div><dt>Model path</dt><dd>{selected.local_model_path}</dd></div>
                    <div><dt>Download size</dt><dd>{formatBytes(selected.downloaded_bytes || 0)}{selected.total_bytes ? ` / ${formatBytes(selected.total_bytes)}` : ''}</dd></div>
                  </>
                )}
              </dl>

              {selected.model_type === 'local' && (
                <div className="model-download-section">
                  {selected.download_status === 'downloading' && (
                    <>
                      <div className="model-progress-heading">
                        <strong>Downloading model…</strong>
                        <span>
                          {selected.download_progress == null
                            ? formatBytes(selected.downloaded_bytes || 0)
                            : `${Math.round(selected.download_progress * 100)}%`}
                        </span>
                      </div>
                      <progress
                        max="100"
                        value={selected.download_progress == null
                          ? 0
                          : selected.download_progress * 100}
                      />
                      <button
                        className="admin-button secondary"
                        disabled={busy === `cancel-${selected.id}`}
                        onClick={() => perform(
                          `cancel-${selected.id}`,
                          `/ai-tutor/admin/models/${selected.id}/download/cancel`,
                          'POST',
                          'Cancellation requested.',
                        )}
                      >
                        Cancel download
                      </button>
                    </>
                  )}

                  {selected.download_status === 'failed' && selected.download_error && (
                    <p className="model-download-error" role="alert">
                      {selected.download_error}
                    </p>
                  )}

                  {selected.download_status !== 'downloading' && (
                    <div className="admin-actions">
                      {selected.download_status !== 'ready' && selected.download_url && (
                        <button
                          className="admin-button primary"
                          disabled={busy === `download-${selected.id}`}
                          onClick={() => perform(
                            `download-${selected.id}`,
                            `/ai-tutor/admin/models/${selected.id}/download`,
                            'POST',
                            'Model download started.',
                          )}
                        >
                          {busy === `download-${selected.id}` ? 'Starting…' : 'Download model'}
                        </button>
                      )}
                      {selected.download_status === 'ready' && (
                        <button
                          className="admin-button secondary"
                          disabled={busy === `files-${selected.id}`}
                          onClick={() => {
                            if (window.confirm('Remove the downloaded model files? The configuration will remain.')) {
                              perform(
                                `files-${selected.id}`,
                                `/ai-tutor/admin/models/${selected.id}/files`,
                                'DELETE',
                                'Downloaded model files removed.',
                              );
                            }
                          }}
                        >
                          Remove downloaded files
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="model-test-section">
                <div className="admin-subheading">
                  <h4>Model inference test</h4>
                  <p>Send a short test prompt to confirm that this configuration can generate a response.</p>
                </div>
                <button
                  className="admin-button secondary"
                  disabled={Boolean(busy)}
                  onClick={() => testModel(selected)}
                >
                  {busy === `test-${selected.id}` ? 'Testing…' : 'Test model'}
                </button>
                {testResult && testResult.modelName === selected.model_name && (
                  <div className="model-test-result" role="status">
                    <strong>Test passed · {testResult.emotion}</strong>
                    <p>{testResult.answer}</p>
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
