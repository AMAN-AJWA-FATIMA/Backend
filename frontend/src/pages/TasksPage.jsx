import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../features/auth/useAuth';
import '../styles/tasks.css';

function errorMessage(error) {
  return error?.message || 'Something went wrong. Please try again.';
}

export default function TasksPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [targetUserId, setTargetUserId] = useState(String(user?.id ?? ''));
  const [filterUserId, setFilterUserId] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');

  const loadTasks = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const params = new URLSearchParams();
      if (isAdmin && filterUserId.trim()) {
        params.set('user_id', filterUserId.trim());
      }
      const query = params.toString();
      const result = await api(`/tasks/${query ? `?${query}` : ''}`);
      setTasks(Array.isArray(result) ? result : []);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [isAdmin, filterUserId]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  async function createTask(event) {
    event.preventDefault();
    setError('');
    setNotice('');

    const ownerId = isAdmin ? Number(targetUserId) : Number(user?.id);
    if (!Number.isInteger(ownerId) || ownerId <= 0) {
      setError('Enter a valid positive user ID.');
      return;
    }

    setSaving(true);
    try {
      await api('/tasks/', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim() || null,
          user_id: ownerId,
        }),
      });
      setTitle('');
      setDescription('');
      setNotice('Task created successfully.');
      await loadTasks();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  async function toggleCompletion(task) {
    setError('');
    setNotice('');
    try {
      await api(`/tasks/${task.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_completed: !task.is_completed }),
      });
      setNotice(task.is_completed ? 'Task marked as active.' : 'Task completed.');
      await loadTasks();
    } catch (requestError) {
      setError(errorMessage(requestError));
    }
  }

  function beginEdit(task) {
    setEditingId(task.id);
    setEditTitle(task.title);
    setEditDescription(task.description || '');
    setError('');
    setNotice('');
  }

  async function saveEdit(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    setSaving(true);

    try {
      await api(`/tasks/${editingId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: editTitle.trim(),
          description: editDescription.trim() || null,
        }),
      });
      setEditingId(null);
      setNotice('Task updated successfully.');
      await loadTasks();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  async function deleteTask(task) {
    if (!window.confirm(`Delete "${task.title}"? This cannot be undone.`)) return;

    setError('');
    setNotice('');
    try {
      await api(`/tasks/${task.id}`, { method: 'DELETE' });
      setNotice('Task deleted successfully.');
      await loadTasks();
    } catch (requestError) {
      setError(errorMessage(requestError));
    }
  }

  return (
    <div className="content-section tasks-page">
      <div className="tasks-heading">
        <div>
          <span className="eyebrow">{isAdmin ? 'ACCOUNT MANAGEMENT' : 'YOUR LEARNING PLAN'}</span>
          <h2>Tasks</h2>
          <p className="muted">
            {isAdmin
              ? 'Create and manage tasks across student accounts.'
              : 'Organise your work, track progress, and keep your learning on schedule.'}
          </p>
        </div>
        <button type="button" className="tasks-button secondary" onClick={loadTasks} disabled={loading}>
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      {error && <div className="tasks-alert error" role="alert">{error}</div>}
      {notice && <div className="tasks-alert success" role="status">{notice}</div>}

      <section className="tasks-panel">
        <div className="tasks-panel-heading">
          <span className="tasks-kicker">NEW TASK</span>
          <h3>Create task</h3>
        </div>
        <form onSubmit={createTask}>
          <label className="tasks-field">
            <span>Title</span>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Enter task title"
              maxLength={200}
              required
            />
          </label>
          <label className="tasks-field">
            <span>Description</span>
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Add details (optional)"
              rows={3}
            />
          </label>
          {isAdmin && (
            <label className="tasks-field">
              <span>Assign to user ID</span>
              <input
                type="number"
                min="1"
                step="1"
                aria-label="Assign to user ID"
                value={targetUserId}
                onChange={(event) => setTargetUserId(event.target.value)}
                required
              />
              <small>Enter the account ID that should own this task.</small>
            </label>
          )}
          <button className="tasks-button primary" type="submit" disabled={saving || !title.trim()}>
            {saving ? 'Creating…' : 'Add task'}
          </button>
        </form>
      </section>

      <section className="tasks-panel">
        <div className="tasks-list-heading">
          <div>
            <span className="tasks-kicker">{isAdmin ? 'ALL ACCOUNTS' : 'YOUR WORK'}</span>
            <h3>Task list <span className="tasks-count">{tasks.length}</span></h3>
          </div>
          {isAdmin && (
            <label className="tasks-filter">
              <span>Filter by user ID</span>
              <input
                type="number"
                min="1"
                placeholder="All users"
                value={filterUserId}
                onChange={(event) => setFilterUserId(event.target.value)}
              />
            </label>
          )}
        </div>

        {loading ? (
          <p className="tasks-muted">Loading tasks…</p>
        ) : tasks.length === 0 ? (
          <div className="tasks-empty">
            <h4>No tasks found</h4>
            <p>{isAdmin ? 'No tasks match the current filter.' : 'Create your first task to get started.'}</p>
          </div>
        ) : (
          <div className="tasks-list">
            {tasks.map((task) => (
              <article className={`task-item ${task.is_completed ? 'completed' : ''}`} key={task.id}>
                {editingId === task.id ? (
                  <form className="task-edit-form" onSubmit={saveEdit}>
                    <label className="tasks-field">
                      <span>Title</span>
                      <input value={editTitle} onChange={(event) => setEditTitle(event.target.value)} required maxLength={200} />
                    </label>
                    <label className="tasks-field">
                      <span>Description</span>
                      <textarea value={editDescription} onChange={(event) => setEditDescription(event.target.value)} rows={2} />
                    </label>
                    <div className="task-actions">
                      <button className="tasks-button primary" type="submit" disabled={saving || !editTitle.trim()}>
                        {saving ? 'Saving…' : 'Save changes'}
                      </button>
                      <button className="tasks-button secondary" type="button" onClick={() => setEditingId(null)}>
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div className="task-copy">
                      <div className="task-title-row">
                        <h4>{task.title}</h4>
                        <span className={`task-status ${task.is_completed ? 'done' : ''}`}>
                          {task.is_completed ? 'Completed' : 'Active'}
                        </span>
                      </div>
                      {task.description && <p>{task.description}</p>}
                      {isAdmin && <small className="task-owner">User ID: {task.user_id}</small>}
                    </div>
                    <div className="task-actions">
                      <button className="tasks-button secondary" type="button" onClick={() => toggleCompletion(task)}>
                        {task.is_completed ? 'Mark active' : 'Complete'}
                      </button>
                      <button className="tasks-button secondary" type="button" onClick={() => beginEdit(task)}>
                        Edit
                      </button>
                      <button className="tasks-button danger" type="button" onClick={() => deleteTask(task)}>
                        Delete
                      </button>
                    </div>
                  </>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
