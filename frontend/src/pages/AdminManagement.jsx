import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';

const RESOURCES = {
  grades: {
    label: 'Grades',
    fields: [
      { name: 'name', label: 'Grade name', type: 'text' },
      {
        name: 'available_for_registration',
        label: 'Available during registration',
        type: 'boolean',
      },
    ],
  },
  subjects: {
    label: 'Subjects',
    fields: [
      { name: 'name', label: 'Subject name', type: 'text' },
      { name: 'grade_id', label: 'Grade', type: 'parent', resource: 'grades' },
    ],
  },
  books: {
    label: 'Books',
    fields: [
      { name: 'title', label: 'Book title', type: 'text' },
      { name: 'description', label: 'Description', type: 'textarea' },
      { name: 'subject_id', label: 'Subject', type: 'parent', resource: 'subjects' },
      { name: 'published', label: 'Published', type: 'boolean' },
    ],
  },
  chapters: {
    label: 'Chapters',
    fields: [
      { name: 'title', label: 'Chapter title', type: 'text' },
      { name: 'chapter_no', label: 'Chapter number', type: 'number' },
      { name: 'book_id', label: 'Book', type: 'parent', resource: 'books' },
    ],
  },
  pages: {
    label: 'Pages',
    fields: [
      { name: 'page_no', label: 'Page number', type: 'number' },
      { name: 'book_id', label: 'Book', type: 'parent', resource: 'books' },
      { name: 'chapter_id', label: 'Chapter', type: 'parent', resource: 'chapters' },
      { name: 'image_url', label: 'Image URL', type: 'text' },
      { name: 'text', label: 'Page text', type: 'textarea' },
    ],
  },
  topics: {
    label: 'Topics',
    fields: [
      { name: 'tag', label: 'Topic tag', type: 'text' },
      { name: 'chapter_id', label: 'Chapter', type: 'parent', resource: 'chapters' },
    ],
  },
};

function messageOf(error) {
  return error instanceof Error ? error.message : 'The request failed.';
}

function rowsOf(result) {
  return Array.isArray(result) ? result : result?.items || [];
}

function labelOf(resource, item) {
  if (resource === 'books') return item.title;
  if (resource === 'chapters') return `Chapter ${item.chapter_no}: ${item.title}`;
  if (resource === 'pages') return `Page ${item.page_no}`;
  if (resource === 'topics') return item.tag;
  return item.name || item.id;
}

function ResourceField({ field, value, onChange, parents }) {
  const common = {
    value: value ?? '',
    onChange: (event) => onChange(field.name, event.target.value),
  };

  if (field.type === 'parent') {
    return (
      <label className="admin-field" key={field.name}>
        <span>{field.label}</span>
        <select {...common} required>
          <option value="">Select {field.label.toLowerCase()}</option>
          {(parents[field.resource] || []).map((item) => (
            <option key={item.id} value={item.id}>
              {labelOf(field.resource, item)}
            </option>
          ))}
        </select>
      </label>
    );
  }

  if (field.type === 'boolean') {
    return (
      <label className="model-active-toggle" key={field.name}>
        <input
          type="checkbox"
          checked={Boolean(value)}
          onChange={(event) => onChange(field.name, event.target.checked)}
        />
        {field.label}
      </label>
    );
  }

  if (field.type === 'textarea') {
    return (
      <label className="admin-field" key={field.name}>
        <span>{field.label}</span>
        <textarea {...common} rows={3} />
      </label>
    );
  }

  return (
    <label className="admin-field" key={field.name}>
      <span>{field.label}</span>
      <input
        {...common}
        type={field.type}
        min={field.type === 'number' ? 1 : undefined}
        required={field.name !== 'image_url'}
      />
    </label>
  );
}

export function AdminCurriculumManager() {
  const [resource, setResource] = useState('grades');
  const [items, setItems] = useState([]);
  const [parents, setParents] = useState({});
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const definition = RESOURCES[resource];

  const loadParents = useCallback(async () => {
    const next = {};
    for (const key of ['grades', 'subjects', 'books', 'chapters']) {
      try {
        next[key] = rowsOf(await api(`/curriculum/admin/${key}?page=1&page_size=100`));
      } catch {
        next[key] = [];
      }
    }
    setParents(next);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await api(
        `/curriculum/admin/${resource}?page=1&page_size=100`,
      );
      setItems(rowsOf(result));
    } catch (requestError) {
      setError(messageOf(requestError));
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [resource]);

  useEffect(() => {
    load();
    loadParents();
  }, [load, loadParents]);

  const beginCreate = () => {
    setEditing('new');
    setForm(
      Object.fromEntries(
        definition.fields.map((field) => [
          field.name,
          field.name === 'available_for_registration'
            ? true
            : field.type === 'boolean' ? false : '',
        ]),
      ),
    );
    setError('');
    setNotice('');
  };

  const beginEdit = (item) => {
    const next = {};
    definition.fields.forEach((field) => {
      next[field.name] = item[field.name] ?? (field.type === 'boolean' ? false : '');
    });
    setEditing(item.id);
    setForm(next);
    setError('');
    setNotice('');
  };

  const updateField = (name, value) => {
    setForm((current) => ({ ...current, [name]: value }));
  };

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');

    const payload = { ...form };
    for (const field of definition.fields) {
      if (field.type === 'number' && payload[field.name] !== '') {
        payload[field.name] = Number(payload[field.name]);
      }
      if (field.type === 'text' && payload[field.name] === '') {
        delete payload[field.name];
      }
      if (field.type === 'parent' && !payload[field.name]) {
        setError(`${field.label} is required.`);
        setBusy(false);
        return;
      }
    }

    try {
      if (editing === 'new') {
        await api(`/curriculum/admin/${resource}`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setNotice(`${definition.label.slice(0, -1) || definition.label} created.`);
      } else {
        await api(`/curriculum/admin/${resource}/${editing}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setNotice('Record updated.');
      }
      setEditing(null);
      await load();
      await loadParents();
    } catch (requestError) {
      setError(messageOf(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function remove(item) {
    if (!window.confirm(`Delete "${labelOf(resource, item)}"? This cannot be undone.`)) {
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api(`/curriculum/admin/${resource}/${item.id}`, { method: 'DELETE' });
      setNotice('Record deleted.');
      await load();
      await loadParents();
    } catch (requestError) {
      setError(messageOf(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function toggleBookPublication(item) {
    setBusy(true);
    setError('');
    try {
      await api(`/curriculum/admin/books/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ published: !item.published }),
      });
      setNotice(item.published ? 'Book unpublished.' : 'Book published.');
      await load();
    } catch (requestError) {
      setError(messageOf(requestError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="admin-panel admin-management">
      <div className="admin-card-heading">
        <div>
          <span className="admin-kicker">CURRICULUM CONTENT</span>
          <h3>Grades &amp; Learning Content</h3>
        </div>
        <button className="admin-button primary" onClick={beginCreate}>
          + Add record
        </button>
      </div>

      <div className="admin-resource-tabs" aria-label="Curriculum resource">
        {Object.entries(RESOURCES).map(([key, value]) => (
          <button
            type="button"
            key={key}
            className={`admin-section-tab ${resource === key ? 'selected' : ''}`}
            aria-pressed={resource === key}
            onClick={() => {
              setResource(key);
              setEditing(null);
              setError('');
              setNotice('');
            }}
          >
            {value.label}
          </button>
        ))}
      </div>

      {error && <div className="admin-alert error" role="alert">{error}</div>}
      {notice && <div className="admin-alert success" role="status">{notice}</div>}

      {editing !== null && (
        <form className="admin-editor" onSubmit={save}>
          <div className="admin-card-heading">
            <h3>{editing === 'new' ? 'Create record' : 'Edit record'}</h3>
            <button
              type="button"
              className="admin-button secondary"
              onClick={() => setEditing(null)}
            >
              Cancel
            </button>
          </div>
          {definition.fields.map((field) => (
            <ResourceField
              key={field.name}
              field={field}
              value={form[field.name]}
              onChange={updateField}
              parents={parents}
            />
          ))}
          <button className="admin-button primary" disabled={busy}>
            {busy ? 'Saving…' : 'Save record'}
          </button>
        </form>
      )}

      {loading ? (
        <p className="muted">Loading records…</p>
      ) : items.length === 0 ? (
        <div className="admin-empty">
          <h4>No {definition.label.toLowerCase()} found</h4>
          <p>Create the first record to begin building the curriculum.</p>
        </div>
      ) : (
        <div className="admin-record-list">
          {items.map((item) => (
            <article className="admin-record-row" key={item.id}>
              <div>
                <strong>{labelOf(resource, item)}</strong>
                <small>
                  {resource === 'books'
                    ? `${item.published ? 'Published' : 'Unpublished'} · ${item.pdf_available ? 'PDF available' : 'No PDF'}`
                    : `ID: ${item.id}`}
                </small>
              </div>
              <div className="admin-actions">
                {resource === 'books' && (
                  <button
                    type="button"
                    className="admin-button secondary small"
                    disabled={busy}
                    onClick={() => toggleBookPublication(item)}
                  >
                    {item.published ? 'Unpublish' : 'Publish'}
                  </button>
                )}
                <button
                  type="button"
                  className="admin-button secondary small"
                  onClick={() => beginEdit(item)}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="admin-button danger small"
                  disabled={busy}
                  onClick={() => remove(item)}
                >
                  Delete
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

export function AdminBooksManager() {
  const [books, setBooks] = useState([]);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api('/curriculum/admin/books?page=1&page_size=100');
      setBooks(rowsOf(result));
      setError('');
    } catch (requestError) {
      setError(messageOf(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function save(event) {
    event.preventDefault();
    if (!editing) return;
    try {
      await api(`/curriculum/admin/books/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: form.title.trim(),
          description: form.description,
          published: form.published,
        }),
      });
      setEditing(null);
      setNotice('Book details updated.');
      await load();
    } catch (requestError) {
      setError(messageOf(requestError));
    }
  }

  async function remove(book) {
    if (!window.confirm(`Delete "${book.title}"? This cannot be undone.`)) return;
    try {
      await api(`/curriculum/admin/books/${book.id}`, { method: 'DELETE' });
      setNotice('Book deleted.');
      await load();
    } catch (requestError) {
      setError(messageOf(requestError));
    }
  }

  async function toggle(book) {
    try {
      await api(`/curriculum/admin/books/${book.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ published: !book.published }),
      });
      setNotice(book.published ? 'Book unpublished.' : 'Book published.');
      await load();
    } catch (requestError) {
      setError(messageOf(requestError));
    }
  }

  return (
    <section className="admin-panel">
      <div className="admin-card-heading">
        <div>
          <span className="admin-kicker">PUBLICATION CONTROL</span>
          <h3>Books &amp; Learning Content</h3>
        </div>
        <span className="admin-count">{books.length}</span>
      </div>
      {error && <div className="admin-alert error" role="alert">{error}</div>}
      {notice && <div className="admin-alert success" role="status">{notice}</div>}

      {editing && (
        <form className="admin-editor" onSubmit={save}>
          <h3>Edit {editing.title}</h3>
          <label className="admin-field">
            <span>Title</span>
            <input
              required
              value={form.title}
              onChange={(event) => setForm({ ...form, title: event.target.value })}
            />
          </label>
          <label className="admin-field">
            <span>Description</span>
            <textarea
              rows={3}
              value={form.description}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
            />
          </label>
          <label className="model-active-toggle">
            <input
              type="checkbox"
              checked={Boolean(form.published)}
              onChange={(event) => setForm({ ...form, published: event.target.checked })}
            />
            Published
          </label>
          <div className="admin-actions">
            <button className="admin-button primary">Save changes</button>
            <button type="button" className="admin-button secondary" onClick={() => setEditing(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {loading ? <p>Loading books…</p> : books.length === 0 ? (
        <div className="admin-empty"><h4>No books found</h4></div>
      ) : books.map((book) => (
        <article className="admin-record-row" key={book.id}>
          <div>
            <strong>{book.title}</strong>
            <small>
              {book.grade_name || 'Grade not assigned'} · {book.subject_name || 'Subject not assigned'}
              {' · '}{book.published ? 'Published' : 'Unpublished'}
              {' · '}{book.pdf_available ? 'PDF available' : 'No PDF'}
            </small>
          </div>
          <div className="admin-actions">
            <button className="admin-button secondary small" onClick={() => toggle(book)}>
              {book.published ? 'Unpublish' : 'Publish'}
            </button>
            <button
              className="admin-button secondary small"
              onClick={() => {
                setEditing(book);
                setForm({
                  title: book.title,
                  description: book.description || '',
                  published: Boolean(book.published),
                });
              }}
            >
              Edit
            </button>
            <button className="admin-button danger small" onClick={() => remove(book)}>
              Delete
            </button>
          </div>
        </article>
      ))}
    </section>
  );
}

export function AdminFilesManager() {
  const [books, setBooks] = useState([]);
  const [bookId, setBookId] = useState('');
  const [chapters, setChapters] = useState([]);
  const [chapterId, setChapterId] = useState('');
  const [pages, setPages] = useState([]);
  const [pageId, setPageId] = useState('');
  const [pageImageUrls, setPageImageUrls] = useState({});
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const selectedBook = useMemo(
    () => books.find((book) => book.id === bookId),
    [books, bookId],
  );

  const selectedPage = useMemo(
    () => pages.find((page) => page.id === pageId),
    [pages, pageId],
  );

  useEffect(() => {
    api('/curriculum/admin/books?page=1&page_size=100')
      .then((result) => setBooks(rowsOf(result)))
      .catch((requestError) => setError(messageOf(requestError)));
  }, []);

  useEffect(() => {
    setChapters([]);
    setChapterId('');
    setPages([]);
    setPageId('');
    setPageImageUrls({});
    if (!bookId) return;

    api(`/curriculum/admin/books/${bookId}/chapters`)
      .then((result) => setChapters(rowsOf(result)))
      .catch((requestError) => setError(messageOf(requestError)));
  }, [bookId]);

  useEffect(() => {
    setPages([]);
    setPageId('');
    setPageImageUrls({});
    if (!chapterId) return;

    api(`/curriculum/admin/chapters/${chapterId}/pages`)
      .then((result) => setPages(rowsOf(result)))
      .catch((requestError) => setError(messageOf(requestError)));
  }, [chapterId]);

  useEffect(() => {
    let active = true;
    const storedPages = pages.filter((page) => page.image_storage_key);

    if (!storedPages.length) {
      setPageImageUrls({});
      return () => { active = false; };
    }

    Promise.all(
      storedPages.map(async (page) => {
        try {
          const result = await api(`/storage/pages/${page.id}/image`);
          return [page.id, result?.url || ''];
        } catch {
          return [page.id, ''];
        }
      }),
    ).then((entries) => {
      if (active) {
        setPageImageUrls(Object.fromEntries(entries.filter(([, url]) => url)));
      }
    });

    return () => { active = false; };
  }, [pages]);

  async function upload(endpoint, file, kind) {
    if (!file) return;

    const isPdf = kind === 'PDF';
    const validTypes = isPdf
      ? ['application/pdf']
      : ['image/jpeg', 'image/png', 'image/webp'];
    const maxSize = isPdf ? 50 * 1024 * 1024 : 10 * 1024 * 1024;

    if (!validTypes.includes(file.type)) {
      setError(isPdf ? 'Select a PDF file.' : 'Select a JPEG, PNG, or WebP image.');
      return;
    }
    if (file.size > maxSize) {
      setError(isPdf ? 'PDF files must be 50 MB or smaller.' : 'Images must be 10 MB or smaller.');
      return;
    }

    const data = new FormData();
    data.append('file', file);
    setBusy(endpoint);
    setError('');
    setNotice('');

    try {
      const result = await api(endpoint, { method: 'POST', body: data });
      setNotice(`${kind} uploaded successfully.`);

      if (isPdf) {
        setBooks((current) => current.map((book) =>
          book.id === bookId ? { ...book, pdf_available: true } : book,
        ));
      } else {
        setPages((current) => current.map((page) =>
          page.id === pageId
            ? { ...page, image_storage_key: result?.storage_key || 'uploaded' }
            : page,
        ));

        const imageResult = await api(`/storage/pages/${pageId}/image`);
        if (imageResult?.url) {
          setPageImageUrls((current) => ({ ...current, [pageId]: imageResult.url }));
        }
      }
    } catch (requestError) {
      setError(messageOf(requestError));
    } finally {
      setBusy('');
    }
  }

  async function removeFile(endpoint, kind) {
    if (!window.confirm(`Remove this ${kind}?`)) return;

    setBusy(endpoint);
    setError('');
    setNotice('');

    try {
      await api(endpoint, { method: 'DELETE' });
      setNotice(`${kind} removed.`);

      if (kind === 'PDF') {
        setBooks((current) => current.map((book) =>
          book.id === bookId ? { ...book, pdf_available: false } : book,
        ));
      } else {
        setPages((current) => current.map((page) =>
          page.id === pageId ? { ...page, image_storage_key: null } : page,
        ));
        setPageImageUrls((current) => {
          const next = { ...current };
          delete next[pageId];
          return next;
        });
      }
    } catch (requestError) {
      setError(messageOf(requestError));
    } finally {
      setBusy('');
    }
  }

  async function openPdf() {
    setError('');
    try {
      const result = await api(`/storage/books/${bookId}/pdf`);
      if (!result.url) throw new Error('The server did not return a signed PDF URL.');
      window.open(result.url, '_blank', 'noopener,noreferrer');
    } catch (requestError) {
      setError(messageOf(requestError));
    }
  }

  async function openPageImage(page) {
    setError('');
    try {
      const result = await api(`/storage/pages/${page.id}/image`);
      if (!result.url) throw new Error('The server did not return a signed image URL.');
      window.open(result.url, '_blank', 'noopener,noreferrer');
    } catch (requestError) {
      setError(messageOf(requestError));
    }
  }

  return (
    <section className="admin-panel admin-library">
      <div className="admin-card-heading">
        <div>
          <span className="admin-kicker">CONTENT LIBRARY</span>
          <h3>Books, PDFs &amp; Page Images</h3>
          <p>Browse uploaded learning materials and manage their files in one place.</p>
        </div>
        <span className="admin-count">{books.length} books</span>
      </div>

      {error && <div className="admin-alert error" role="alert">{error}</div>}
      {notice && <div className="admin-alert success" role="status">{notice}</div>}

      <div className="admin-library-summary">
        <div>
          <strong>{books.filter((book) => book.pdf_available).length}</strong>
          <span>Books with PDFs</span>
        </div>
        <div>
          <strong>{pages.filter((page) => page.image_storage_key).length}</strong>
          <span>Images in selected chapter</span>
        </div>
        <div>
          <strong>{pages.length}</strong>
          <span>Pages in selected chapter</span>
        </div>
      </div>

      <div className="admin-asset-section">
        <h4>1. Choose a book</h4>
        <label className="admin-field">
          <span>Book (including unpublished books)</span>
          <select value={bookId} onChange={(event) => setBookId(event.target.value)}>
            <option value="">Select a book</option>
            {books.map((book) => (
              <option key={book.id} value={book.id}>
                {book.title}{book.published ? '' : ' (unpublished)'}
              </option>
            ))}
          </select>
        </label>
      </div>

      {selectedBook && (
        <>
          <div className="admin-asset-section admin-library-file">
            <div className="admin-library-section-heading">
              <div>
                <span className="admin-kicker">BOOK DOCUMENT</span>
                <h4>{selectedBook.title} — PDF</h4>
              </div>
              <span className={`admin-asset-status ${selectedBook.pdf_available ? 'available' : 'missing'}`}>
                {selectedBook.pdf_available ? 'PDF available' : 'No PDF uploaded'}
              </span>
            </div>
            <p>
              {selectedBook.pdf_available
                ? 'The book PDF is stored and can be opened using a temporary signed link.'
                : 'Upload the book PDF to make the full document available.'}
            </p>
            <div className="admin-actions">
              <label className="admin-button secondary upload-label">
                Upload / Replace PDF
                <input
                  type="file"
                  accept="application/pdf"
                  disabled={Boolean(busy)}
                  onChange={(event) => {
                    upload(`/storage/books/${bookId}/pdf`, event.target.files?.[0], 'PDF');
                    event.target.value = '';
                  }}
                />
              </label>
              <button
                className="admin-button primary"
                disabled={!selectedBook.pdf_available || Boolean(busy)}
                onClick={openPdf}
              >
                Open PDF
              </button>
              <button
                className="admin-button danger"
                disabled={!selectedBook.pdf_available || Boolean(busy)}
                onClick={() => removeFile(`/storage/books/${bookId}/pdf`, 'PDF')}
              >
                Remove PDF
              </button>
            </div>
          </div>

          <div className="admin-asset-section">
            <h4>2. Browse chapters and pages</h4>
            <label className="admin-field">
              <span>Chapter</span>
              <select value={chapterId} onChange={(event) => setChapterId(event.target.value)}>
                <option value="">Select a chapter</option>
                {chapters.map((chapter) => (
                  <option key={chapter.id} value={chapter.id}>
                    {chapter.chapter_no}. {chapter.title}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </>
      )}

      {chapterId && (
        <div className="admin-asset-section">
          <div className="admin-library-section-heading">
            <div>
              <span className="admin-kicker">PAGE ASSET EXPLORER</span>
              <h4>Page image gallery</h4>
              <p>Select a page to manage its image. Open any uploaded image for full-size viewing.</p>
            </div>
          </div>

          {pages.length === 0 ? (
            <div className="admin-empty">
              <h4>No pages in this chapter</h4>
              <p>Add page records in the curriculum manager before uploading page images.</p>
            </div>
          ) : (
            <div className="admin-page-gallery">
              {pages.map((page) => (
                <article
                  className={`admin-page-card ${pageId === page.id ? 'selected' : ''}`}
                  key={page.id}
                >
                  <button
                    type="button"
                    className="admin-page-card-select"
                    onClick={() => setPageId(page.id)}
                    aria-pressed={pageId === page.id}
                  >
                    <div className="admin-page-thumbnail">
                      {pageImageUrls[page.id] ? (
                        <img src={pageImageUrls[page.id]} alt={`Page ${page.page_no} image`} />
                      ) : (
                        <span>{page.image_storage_key ? 'Image link unavailable' : 'No image uploaded'}</span>
                      )}
                    </div>
                    <strong>Page {page.page_no}</strong>
                    <span className={`admin-asset-status ${page.image_storage_key ? 'available' : 'missing'}`}>
                      {page.image_storage_key ? 'Image stored' : 'Image missing'}
                    </span>
                  </button>
                  {page.image_storage_key && (
                    <button
                      type="button"
                      className="admin-button secondary small admin-page-view"
                      onClick={() => openPageImage(page)}
                    >
                      View image
                    </button>
                  )}
                </article>
              ))}
            </div>
          )}

          {selectedPage && (
            <div className="admin-page-actions">
              <div>
                <strong>Manage Page {selectedPage.page_no}</strong>
                <p>
                  {selectedPage.image_storage_key
                    ? 'Replace the current image or remove it from storage.'
                    : 'Upload a JPEG, PNG, or WebP image for this page.'}
                </p>
              </div>
              <div className="admin-actions">
                <label className="admin-button secondary upload-label">
                  Upload / Replace image
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={Boolean(busy)}
                    onChange={(event) => {
                      upload(`/storage/pages/${pageId}/image`, event.target.files?.[0], 'Page image');
                      event.target.value = '';
                    }}
                  />
                </label>
                <button
                  className="admin-button danger"
                  disabled={!selectedPage.image_storage_key || Boolean(busy)}
                  onClick={() => removeFile(`/storage/pages/${pageId}/image`, 'page image')}
                >
                  Remove image
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {busy && <p className="admin-processing" role="status">Processing file…</p>}
    </section>
  );
}

export function AdminAccountsManager() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [error, setError] = useState('');

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const result = await api('/users/?skip=0&limit=100');
      setUsers(rowsOf(result));
      setHasLoaded(true);
    } catch (requestError) {
      setError(messageOf(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  return (
    <section className="admin-panel admin-accounts">
      <div className="admin-card-heading">
        <div>
          <span className="admin-kicker">USER DIRECTORY</span>
          <h3>Registered Accounts</h3>
          <p>Load the account directory when you need to review registered users.</p>
        </div>
        <span className="admin-count">{users.length}</span>
      </div>

      {error && <div className="admin-alert error" role="alert">{error}</div>}

      <div className="admin-accounts-toolbar">
        <span>{hasLoaded ? `${users.length} account(s) loaded` : 'Accounts have not been loaded yet.'}</span>
        <button
          type="button"
          className="admin-button primary"
          onClick={loadAccounts}
          disabled={loading}
        >
          {loading ? 'Loading accounts…' : hasLoaded ? 'Refresh Accounts' : 'Load Accounts'}
        </button>
      </div>

      {loading ? (
        <p className="admin-processing" role="status">Retrieving registered accounts…</p>
      ) : !hasLoaded ? (
        <div className="admin-empty">
          <h4>Account directory not loaded</h4>
          <p>Select Load Accounts to retrieve the latest registered users.</p>
        </div>
      ) : users.length === 0 ? (
        <div className="admin-empty"><h4>No registered users</h4></div>
      ) : (
        <div className="admin-record-list">
          {users.map((user) => (
            <article className="admin-record-row" key={user.id}>
              <div>
                <strong>{user.full_name || 'Unnamed user'}</strong>
                <small>{user.email}</small>
              </div>
              <span className="admin-account-id">{user.id}</span>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

const GESTURES = ['smile', 'worry', 'angry', 'thinking', 'listening'];
const ENGLISH_SAMPLE =
  'Hello! Today we will learn how plants make their own food using sunlight, water and air. Are you ready?';
const URDU_SAMPLE =
  'السلام علیکم! آج ہم سیکھیں گے کہ پودے روشنی، پانی اور ہوا سے اپنی خوراک کیسے بناتے ہیں۔ کیا آپ تیار ہیں؟';

export function GestureLipSyncLab() {
  const [avatars, setAvatars] = useState([]);
  const [avatarId, setAvatarId] = useState('');
  const [gesture, setGesture] = useState('smile');
  const [language, setLanguage] = useState('English');
  const [speechText, setSpeechText] = useState(ENGLISH_SAMPLE);
  const [clip, setClip] = useState(null);
  const [gestureResult, setGestureResult] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    api('/ai-tutor/admin/avatars')
      .then((result) => {
        const list = rowsOf(result);
        setAvatars(list);
        setAvatarId(list[0]?.id || '');
      })
      .catch((requestError) => setError(messageOf(requestError)));
  }, []);

  async function testGesture() {
    if (!avatarId) return;
    setBusy('gesture');
    setError('');
    setNotice('');
    try {
      const result = await api(
        `/ai-tutor/admin/avatars/${avatarId}/gestures/test`,
        {
          method: 'POST',
          body: JSON.stringify({ gesture, speaking: false }),
        },
      );
      setGestureResult(result);
      setNotice(`Gesture test completed: ${result.gesture?.name || gesture}.`);
    } catch (requestError) {
      setError(messageOf(requestError));
    } finally {
      setBusy('');
    }
  }

  async function previewSpeech(event) {
    event.preventDefault();
    setBusy('speech');
    setError('');
    setNotice('');
    setClip(null);
    try {
      const result = await api('/ai-tutor/admin/speech/preview', {
        method: 'POST',
        body: JSON.stringify({ text: speechText, language }),
      });
      setClip(result);
      setNotice('Speech generated. Review the audio and viseme timeline below.');
    } catch (requestError) {
      setError(messageOf(requestError));
    } finally {
      setBusy('');
    }
  }

  function playAudio() {
    if (!clip?.audio_base64) return;
    try {
      const binary = window.atob(clip.audio_base64);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
      }
      const blob = new Blob([bytes], { type: clip.audio_mime || 'audio/wav' });
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.onended = () => URL.revokeObjectURL(url);
      audio.onerror = () => {
        URL.revokeObjectURL(url);
        setError('The generated audio could not be played by this browser.');
      };
      audio.play().catch(() => {
        URL.revokeObjectURL(url);
        setError('Audio playback was blocked by the browser.');
      });
    } catch {
      setError('Could not decode the generated audio.');
    }
  }

  const duration = Math.max(1, clip?.duration_ms || 1);

  return (
    <section className="admin-panel">
      <div className="admin-card-heading">
        <div>
          <span className="admin-kicker">TUTOR QUALITY ASSURANCE</span>
          <h3>Gesture &amp; Lip-sync Lab</h3>
          <p>Test gesture payloads and inspect real speech-generated visemes.</p>
        </div>
      </div>
      {error && <div className="admin-alert error" role="alert">{error}</div>}
      {notice && <div className="admin-alert success" role="status">{notice}</div>}

      <div className="admin-lab-grid">
        <div className="admin-asset-section">
          <h4>Gesture test</h4>
          <label className="admin-field">
            <span>Avatar</span>
            <select value={avatarId} onChange={(event) => setAvatarId(event.target.value)}>
              {avatars.map((avatar) => (
                <option key={avatar.id} value={avatar.id}>{avatar.name}</option>
              ))}
            </select>
          </label>
          <label className="admin-field">
            <span>Gesture</span>
            <select value={gesture} onChange={(event) => setGesture(event.target.value)}>
              {GESTURES.map((value) => (
                <option key={value} value={value}>{value}</option>
              ))}
            </select>
          </label>
          <button
            className="admin-button primary"
            disabled={!avatarId || busy === 'gesture'}
            onClick={testGesture}
          >
            {busy === 'gesture' ? 'Testing…' : 'Test gesture'}
          </button>
          {gestureResult && (
            <div className="admin-lab-result">
              <strong>{gestureResult.gesture?.name || gesture}</strong>
              {gestureResult.gesture?.image_url && (
                <img
                  src={gestureResult.gesture.image_url}
                  alt={`${gesture} gesture test`}
                />
              )}
              <pre>{JSON.stringify(gestureResult, null, 2)}</pre>
            </div>
          )}
        </div>

        <form className="admin-asset-section" onSubmit={previewSpeech}>
          <h4>Speech &amp; lip-sync preview</h4>
          <label className="admin-field">
            <span>Language</span>
            <select
              value={language}
              onChange={(event) => {
                const next = event.target.value;
                setLanguage(next);
                setSpeechText(next === 'Urdu' ? URDU_SAMPLE : ENGLISH_SAMPLE);
              }}
            >
              <option>English</option>
              <option>Urdu</option>
            </select>
          </label>
          <label className="admin-field">
            <span>Speech text (maximum 1,500 characters)</span>
            <textarea
              rows={5}
              maxLength={1500}
              required
              value={speechText}
              onChange={(event) => setSpeechText(event.target.value)}
            />
          </label>
          <button className="admin-button primary" disabled={busy === 'speech'}>
            {busy === 'speech' ? 'Generating speech…' : 'Generate speech preview'}
          </button>
        </form>
      </div>

      {clip && (
        <div className="admin-asset-section">
          <div className="admin-card-heading">
            <div>
              <h4>Generated speech</h4>
              <p>
                {clip.engine} · {clip.language} · {clip.duration_ms} ms · {clip.visemes?.length || 0} visemes
              </p>
            </div>
            <button className="admin-button secondary" onClick={playAudio}>
              Play audio
            </button>
          </div>
          <div className="admin-viseme-timeline" aria-label="Viseme timeline">
            {(clip.visemes || []).map((segment, index) => (
              <div
                className="admin-viseme-segment"
                key={`${segment.start_ms}-${index}`}
                style={{
                  left: `${(segment.start_ms / duration) * 100}%`,
                  width: `${Math.max(0.5, ((segment.end_ms - segment.start_ms) / duration) * 100)}%`,
                }}
                title={`${segment.viseme} (${segment.phoneme}) · ${segment.start_ms}–${segment.end_ms} ms`}
              >
                <span>{segment.viseme}</span>
              </div>
            ))}
          </div>
          <div className="admin-viseme-list">
            {(clip.visemes || []).map((segment, index) => (
              <span key={`${segment.start_ms}-${index}`}>
                {segment.viseme} ({segment.phoneme}) · {segment.start_ms}–{segment.end_ms} ms
              </span>
            ))}
          </div>
          <details>
            <summary>Audio and energy metadata</summary>
            <p>Sample rate: {clip.sample_rate} Hz</p>
            <p>Energy interval: {clip.energy_hop_ms} ms</p>
            <p>Energy samples: {clip.energy?.length || 0}</p>
          </details>
        </div>
      )}
    </section>
  );
}
