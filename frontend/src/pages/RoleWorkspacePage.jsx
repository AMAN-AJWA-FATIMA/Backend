import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import AIModelManager from './AIModelManager';
import {
  AdminCurriculumManager,
  AdminBooksManager,
  AdminFilesManager,
  AdminAccountsManager,
  GestureLipSyncLab,
} from './AdminManagement';
import '../styles/admin.css';

const GESTURES = ['smile', 'worry', 'angry', 'thinking', 'listening'];

const EMPTY_FORM = {
  name: '',
  persona: '',
  x: '',
  y: '',
  width: '',
};

const EMPTY_GESTURES = Object.fromEntries(
  GESTURES.map((gesture) => [gesture, gesture]),
);

function getErrorMessage(error) {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

function AvatarEditor({ avatar, onSaved, onCancel }) {
  const [form, setForm] = useState(() =>
    avatar
      ? {
          name: avatar.name,
          persona: avatar.persona,
          x: avatar.mouth_anchor?.x ?? '',
          y: avatar.mouth_anchor?.y ?? '',
          width: avatar.mouth_anchor?.width ?? '',
        }
      : EMPTY_FORM,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function updateField(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setError('');

    const anchorValues = [form.x, form.y, form.width];
    const hasAnyAnchor = anchorValues.some((value) => value !== '');
    const hasCompleteAnchor = anchorValues.every((value) => value !== '');

    if (hasAnyAnchor && !hasCompleteAnchor) {
      setError('Enter all three mouth-anchor coordinates or leave all empty.');
      setSaving(false);
      return;
    }

    const mouthAnchor = hasCompleteAnchor
      ? {
          x: Number(form.x),
          y: Number(form.y),
          width: Number(form.width),
        }
      : null;

    if (
      hasCompleteAnchor &&
      (!Number.isFinite(mouthAnchor.x) ||
        !Number.isFinite(mouthAnchor.y) ||
        !Number.isFinite(mouthAnchor.width) ||
        mouthAnchor.x < 0 ||
        mouthAnchor.x > 1 ||
        mouthAnchor.y < 0 ||
        mouthAnchor.y > 1 ||
        mouthAnchor.width < 0.02 ||
        mouthAnchor.width > 0.6)
    ) {
      setError('Mouth anchor must have X/Y between 0 and 1 and width between 0.02 and 0.6.');
      setSaving(false);
      return;
    }

    const payload = {
      name: form.name.trim(),
      persona: form.persona.trim(),
      mouth_anchor: mouthAnchor,
    };

    try {
      if (avatar) {
        await api(`/ai-tutor/admin/avatars/${avatar.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        await onSaved(avatar.id);
      } else {
        payload.gestures = EMPTY_GESTURES;
        const created = await api('/ai-tutor/admin/avatars', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        await onSaved(created.id);
      }
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="admin-editor" onSubmit={handleSubmit}>
      <div className="admin-card-heading">
        <div>
          <span className="admin-kicker">
            {avatar ? 'EDIT AVATAR' : 'NEW AVATAR'}
          </span>
          <h3>{avatar ? 'Update tutor profile' : 'Create a tutor avatar'}</h3>
        </div>
        <button type="button" className="admin-button secondary" onClick={onCancel}>
          Cancel
        </button>
      </div>

      <label className="admin-field">
        <span>Avatar name</span>
        <input
          name="name"
          value={form.name}
          onChange={updateField}
          maxLength={100}
          required
          placeholder="e.g. Ayla"
        />
      </label>

      <label className="admin-field">
        <span>Tutor persona</span>
        <textarea
          name="persona"
          value={form.persona}
          onChange={updateField}
          required
          rows={4}
          placeholder="Describe the tutor's teaching style and personality."
        />
      </label>

      <div className="admin-subheading">
        <h4>Mouth anchor</h4>
        <p>Normalized image coordinates, each between 0 and 1.</p>
      </div>

      <div className="admin-anchor-grid">
        <label className="admin-field">
          <span>X position</span>
          <input
            name="x"
            type="number"
            min="0"
            max="1"
            step="0.001"
            value={form.x}
            onChange={updateField}
            placeholder="0.50"
          />
        </label>
        <label className="admin-field">
          <span>Y position</span>
          <input
            name="y"
            type="number"
            min="0"
            max="1"
            step="0.001"
            value={form.y}
            onChange={updateField}
            placeholder="0.68"
          />
        </label>
        <label className="admin-field">
          <span>Mouth width</span>
          <input
            name="width"
            type="number"
            min="0.02"
            max="0.6"
            step="0.001"
            value={form.width}
            onChange={updateField}
            placeholder="0.15"
          />
        </label>
      </div>

      <p className="admin-hint">
        Leave all three fields empty to disable mouth animation. Fill all three
        to configure lip-sync. Partial coordinates are not accepted.
      </p>

      {error && <p className="admin-error" role="alert">{error}</p>}

      <button className="admin-button primary" type="submit" disabled={saving}>
        {saving ? 'Saving…' : avatar ? 'Save changes' : 'Create avatar'}
      </button>
    </form>
  );
}

export default function RoleWorkspacePage() {
  const [section, setSection] = useState('avatars');
  const [avatars, setAvatars] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [baseImage, setBaseImage] = useState('');
  const [gestureImages, setGestureImages] = useState({});
  const [editing, setEditing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const selected = avatars.find((avatar) => avatar.id === selectedId) || null;

  const loadAvatars = useCallback(async (preferredId) => {
    setLoading(true);
    setError('');

    try {
      const result = await api('/ai-tutor/admin/avatars');
      const list = Array.isArray(result) ? result : [];
      setAvatars(list);

      setSelectedId((current) =>
        preferredId && list.some((item) => item.id === preferredId)
          ? preferredId
          : list.some((item) => item.id === current)
            ? current
            : list[0]?.id || '',
      );
      return list;
    } catch (requestError) {
      setError(getErrorMessage(requestError));
      return [];
    } finally {
      setLoading(false);
    }
  }, []);

  const loadBaseImage = useCallback(async (avatarId) => {
    setBaseImage('');
    setGestureImages({});

    if (!avatarId) return;

    try {
      const result = await api(
        `/ai-tutor/admin/avatars/${avatarId}/asset`,
      );
      setBaseImage(result.url || '');
    } catch {
      // An avatar may not have a base image yet.
    }
  }, []);

  useEffect(() => {
    loadAvatars();
  }, [loadAvatars]);

  const loadGesturePreviews = useCallback(async (avatarId) => {
    if (!avatarId) return {};

    const results = await Promise.all(
      GESTURES.map(async (gesture) => {
        try {
          const result = await api(
            `/ai-tutor/admin/avatars/${avatarId}/gestures/test`,
            {
              method: 'POST',
              body: JSON.stringify({ gesture, speaking: false }),
            },
          );

          return [gesture, result.gesture?.image_url || ''];
        } catch {
          return [gesture, ''];
        }
      }),
    );

    return Object.fromEntries(
      results.filter(([, imageUrl]) => Boolean(imageUrl)),
    );
  }, []);

  useEffect(() => {
    let cancelled = false;

    if (!selectedId) {
      setBaseImage('');
      setGestureImages({});
      return undefined;
    }

    setGestureImages({});
    loadBaseImage(selectedId);

    loadGesturePreviews(selectedId).then((previews) => {
      if (!cancelled) setGestureImages(previews);
    });

    return () => {
      cancelled = true;
    };
  }, [selectedId, loadBaseImage, loadGesturePreviews]);

  async function saveComplete(avatarId) {
    setCreating(false);
    setEditing(false);
    setNotice('Avatar saved successfully.');
    await loadAvatars(avatarId);
  }

  async function uploadImage(endpoint, file, successMessage) {
    if (!file) return;

    const data = new FormData();
    data.append('file', file);

    setBusy(endpoint);
    setError('');
    setNotice('');

    try {
      await api(endpoint, { method: 'POST', body: data });
      setNotice(successMessage);

      if (!endpoint.includes('/gestures/')) {
        await loadBaseImage(selectedId);
      } else {
        const gesture = endpoint.split('/gestures/')[1]?.split('/')[0];

        try {
          const result = await api(
            `/ai-tutor/admin/avatars/${selectedId}/gestures/test`,
            {
              method: 'POST',
              body: JSON.stringify({ gesture, speaking: false }),
            },
          );

          setGestureImages((current) => ({
            ...current,
            [gesture]: result.gesture?.image_url || '',
          }));
        } catch {
          setGestureImages((current) => {
            const next = { ...current };
            delete next[gesture];
            return next;
          });
        }
      }

      await loadAvatars(selectedId);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setBusy('');
    }
  }

  async function removeGesture(gesture) {
    const endpoint =
      `/ai-tutor/admin/avatars/${selectedId}/gestures/${gesture}/asset`;

    setBusy(endpoint);
    setError('');
    setNotice('');

    try {
      await api(endpoint, { method: 'DELETE' });
      setGestureImages((current) => {
        const next = { ...current };
        delete next[gesture];
        return next;
      });
      setNotice(`${gesture} image removed.`);
      await loadAvatars(selectedId);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setBusy('');
    }
  }

  async function testGesture(gesture) {
    const endpoint =
      `/ai-tutor/admin/avatars/${selectedId}/gestures/test`;

    setBusy(`test-${gesture}`);
    setError('');
    setNotice('');

    try {
      const result = await api(endpoint, {
        method: 'POST',
        body: JSON.stringify({ gesture, speaking: true }),
      });

      if (result.gesture?.image_url) {
        setGestureImages((current) => ({
          ...current,
          [gesture]: result.gesture.image_url,
        }));
      }

      setNotice(
        `Gesture test completed: ${result.gesture?.name || gesture}.`,
      );
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setBusy('');
    }
  }

  async function toggleActive() {
    if (!selected) return;

    setBusy('active');
    setError('');
    setNotice('');

    try {
      await api(`/ai-tutor/admin/avatars/${selected.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !selected.is_active }),
      });
      setNotice(
        selected.is_active ? 'Avatar deactivated.' : 'Avatar activated.',
      );
      await loadAvatars(selected.id);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setBusy('');
    }
  }

  async function deleteAvatar() {
    if (!selected) return;

    const confirmed = window.confirm(
      `Delete "${selected.name}"? This cannot be undone.`,
    );
    if (!confirmed) return;

    setBusy('delete');
    setError('');
    setNotice('');

    try {
      await api(`/ai-tutor/admin/avatars/${selected.id}`, {
        method: 'DELETE',
      });
      setNotice('Avatar deleted.');
      setGestureImages({});
      setBaseImage('');
      await loadAvatars('');
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="content-section admin-workspace">
      <div className="admin-page-heading">
        <div>
          <span className="eyebrow">PLATFORM MANAGEMENT</span>
          <h2>AI Tutor Administration</h2>
          <p className="muted">
            Manage tutor identities, visual expressions, AI models, and lip-sync settings.
          </p>
        </div>
        {section === 'avatars' && (
        <button
          className="admin-button primary"
          onClick={() => {
            setCreating(true);
            setEditing(false);
            setError('');
          }}
        >
          + Create avatar
        </button>
        )}
      </div>

      <div className="admin-section-tabs" role="tablist" aria-label="Administration sections">
        <button
          type="button"
          role="tab"
          aria-selected={section === 'avatars'}
          className={`admin-section-tab ${section === 'avatars' ? 'active' : ''}`}
          onClick={() => setSection('avatars')}
        >
          Avatars
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === 'models'}
          className={`admin-section-tab ${section === 'models' ? 'active' : ''}`}
          onClick={() => setSection('models')}
        >
          AI Models
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === 'curriculum'}
          className={`admin-section-tab ${section === 'curriculum' ? 'active' : ''}`}
          onClick={() => setSection('curriculum')}
        >
          Grades &amp; Subjects
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === 'books'}
          className={`admin-section-tab ${section === 'books' ? 'active' : ''}`}
          onClick={() => setSection('books')}
        >
          Books &amp; Content
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === 'files'}
          className={`admin-section-tab ${section === 'files' ? 'active' : ''}`}
          onClick={() => setSection('files')}
        >
          Files &amp; PDFs
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === 'accounts'}
          className={`admin-section-tab ${section === 'accounts' ? 'active' : ''}`}
          onClick={() => setSection('accounts')}
        >
          Accounts
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === 'lab'}
          className={`admin-section-tab ${section === 'lab' ? 'active' : ''}`}
          onClick={() => setSection('lab')}
        >
          Gesture &amp; Lip-sync Lab
        </button>
      </div>

      {section === 'models' ? (
        <AIModelManager />
      ) : section === 'curriculum' ? (
        <AdminCurriculumManager />
      ) : section === 'books' ? (
        <AdminBooksManager />
      ) : section === 'files' ? (
        <AdminFilesManager />
      ) : section === 'accounts' ? (
        <AdminAccountsManager />
      ) : section === 'lab' ? (
        <GestureLipSyncLab />
      ) : (
        <>
      {error && <div className="admin-alert error" role="alert">{error}</div>}
      {notice && <div className="admin-alert success" role="status">{notice}</div>}

      {creating && (
        <AvatarEditor
          onSaved={saveComplete}
          onCancel={() => setCreating(false)}
        />
      )}

      <div className="admin-layout">
        <section className="admin-panel">
          <div className="admin-card-heading">
            <div>
              <span className="admin-kicker">AVATAR LIBRARY</span>
              <h3>Tutor avatars</h3>
            </div>
            <span className="admin-count">{avatars.length}</span>
          </div>

          {loading ? (
            <p className="muted">Loading avatars…</p>
          ) : avatars.length === 0 ? (
            <div className="admin-empty">
              <h4>No avatars created</h4>
              <p>Create an avatar to make it available to students.</p>
            </div>
          ) : (
            <div className="admin-avatar-list">
              {avatars.map((avatar) => (
                <button
                  type="button"
                  key={avatar.id}
                  className={`admin-avatar-item ${selectedId === avatar.id ? 'selected' : ''}`}
                  onClick={() => {
                    setSelectedId(avatar.id);
                    setEditing(false);
                    setCreating(false);
                    setError('');
                  }}
                >
                  <span className="admin-avatar-icon">
                    {avatar.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="admin-avatar-copy">
                    <strong>{avatar.name}</strong>
                    <small>{avatar.is_active ? 'Active' : 'Inactive'}</small>
                  </span>
                  <span className={`admin-status-dot ${avatar.is_active ? 'active' : ''}`} />
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="admin-panel admin-detail-panel">
          {!selected ? (
            <div className="admin-empty">
              <h3>Select an avatar</h3>
              <p>Choose an avatar from the library or create a new one.</p>
            </div>
          ) : editing ? (
            <AvatarEditor
              avatar={selected}
              onSaved={saveComplete}
              onCancel={() => setEditing(false)}
            />
          ) : (
            <>
              <div className="admin-card-heading admin-detail-heading">
                <div>
                  <span className="admin-kicker">AVATAR PROFILE</span>
                  <h3>{selected.name}</h3>
                  <span className={`admin-status-label ${selected.is_active ? 'active' : ''}`}>
                    {selected.is_active ? 'Available to students' : 'Not visible to students'}
                  </span>
                </div>
                <div className="admin-actions">
                  <button
                    className="admin-button secondary"
                    onClick={() => setEditing(true)}
                  >
                    Edit
                  </button>
                  <button
                    className="admin-button secondary"
                    onClick={toggleActive}
                    disabled={busy === 'active'}
                  >
                    {busy === 'active'
                      ? 'Updating…'
                      : selected.is_active
                        ? 'Deactivate'
                        : 'Activate'}
                  </button>
                  <button
                    className="admin-button danger"
                    onClick={deleteAvatar}
                    disabled={busy === 'delete'}
                  >
                    {busy === 'delete' ? 'Deleting…' : 'Delete'}
                  </button>
                </div>
              </div>

              <p className="admin-persona">{selected.persona}</p>

              <div className="admin-asset-section">
                <div className="admin-subheading">
                  <h4>Main avatar image</h4>
                  <p>JPEG, PNG, or WebP · maximum 10 MB</p>
                </div>
                <div className="admin-image-upload">
                  <div className="admin-image-preview">
                    {baseImage ? (
                      <img src={baseImage} alt={`${selected.name} avatar`} />
                    ) : (
                      <span>No image uploaded</span>
                    )}
                  </div>
                  <label className="admin-button secondary upload-label">
                    Upload image
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(event) => {
                        uploadImage(
                          `/ai-tutor/admin/avatars/${selected.id}/asset`,
                          event.target.files?.[0],
                          'Main avatar image uploaded.',
                        );
                        event.target.value = '';
                      }}
                    />
                  </label>
                </div>
              </div>

              <div className="admin-asset-section">
                <div className="admin-subheading">
                  <h4>Gesture images</h4>
                  <p>Upload a separate image for each expression.</p>
                </div>
                <div className="admin-gesture-grid">
                  {GESTURES.map((gesture) => {
                    const endpoint =
                      `/ai-tutor/admin/avatars/${selected.id}/gestures/${gesture}/asset`;

                    return (
                      <div className="admin-gesture-card" key={gesture}>
                        <div className="admin-gesture-preview">
                          {gestureImages[gesture] ? (
                            <img
                              src={gestureImages[gesture]}
                              alt={`${gesture} expression`}
                            />
                          ) : (
                            <span>{gesture.slice(0, 1).toUpperCase()}</span>
                          )}
                        </div>
                        <strong>{gesture}</strong>
                        <button
                          className="admin-button secondary small"
                          onClick={() => testGesture(gesture)}
                          disabled={busy === `test-${gesture}`}
                        >
                          {busy === `test-${gesture}` ? 'Testing…' : 'Test'}
                        </button>
                        <label className="admin-button secondary small upload-label">
                          Upload
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            onChange={(event) => {
                              uploadImage(
                                endpoint,
                                event.target.files?.[0],
                                `${gesture} image uploaded.`,
                              );
                              event.target.value = '';
                            }}
                          />
                        </label>
                        <button
                          className="admin-text-button"
                          onClick={() => removeGesture(gesture)}
                          disabled={busy === endpoint}
                        >
                          Remove image
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="admin-anchor-summary">
                <div>
                  <h4>Lip-sync configuration</h4>
                  <p>
                    {selected.mouth_anchor
                      ? `X: ${selected.mouth_anchor.x} · Y: ${selected.mouth_anchor.y} · Width: ${selected.mouth_anchor.width}`
                      : 'No mouth anchor configured. Mouth animation will remain disabled.'}
                  </p>
                </div>
                <button
                  className="admin-button secondary"
                  onClick={() => setEditing(true)}
                >
                  Configure
                </button>
              </div>
            </>
          )}
        </section>
      </div>
        </>
      )}
    </div>
  );
}
