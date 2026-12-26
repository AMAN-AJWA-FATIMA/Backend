import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, BookOpen, Bookmark, BookmarkCheck } from 'lucide-react';
import { api } from '../lib/api';
import Loading from '../components/Loading';

function items(data) {
  return Array.isArray(data) ? data : data?.items || [];
}

function title(item, fallback = 'Untitled') {
  return item?.name || item?.title || item?.label || fallback;
}

function getPageText(page) {
  const fields = ['content', 'text', 'body', 'content_text', 'description'];
  for (const field of fields) {
    if (typeof page?.[field] === 'string' && page[field].trim()) {
      return page[field];
    }
  }
  return '';
}

export default function CurriculumPage() {
  const [grades, setGrades] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [books, setBooks] = useState([]);
  const [chapters, setChapters] = useState([]);
  const [pages, setPages] = useState([]);
  const [bookmarks, setBookmarks] = useState([]);
  const [progress, setProgress] = useState(null);

  const [grade, setGrade] = useState(null);
  const [subject, setSubject] = useState(null);
  const [book, setBook] = useState(null);
  const [chapter, setChapter] = useState(null);
  const [page, setPage] = useState(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const loadGrades = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [gradeData, bookmarkData] = await Promise.all([
        api('/curriculum/grades'),
        api('/bookmarks').catch(() => []),
      ]);
      setGrades(items(gradeData));
      setBookmarks(items(bookmarkData));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadGrades();
  }, [loadGrades]);

  async function selectGrade(value) {
    setLoading(true);
    setError('');
    try {
      const data = await api(`/curriculum/grades/${value.id}/subjects`);
      setGrade(value);
      setSubject(null);
      setBook(null);
      setChapter(null);
      setPage(null);
      setSubjects(items(data));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function selectSubject(value) {
    setLoading(true);
    setError('');
    try {
      const data = await api(`/curriculum/subjects/${value.id}/books`);
      setSubject(value);
      setBook(null);
      setChapter(null);
      setPage(null);
      setBooks(items(data));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function selectBook(value) {
    setLoading(true);
    setError('');
    try {
      const [chapterData, progressData] = await Promise.all([
        api(`/curriculum/books/${value.id}/chapters`),
        api(`/reading-progress/${value.id}`).catch(() => null),
      ]);
      setBook(value);
      setChapter(null);
      setPage(null);
      setChapters(items(chapterData));
      setProgress(progressData);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function selectChapter(value) {
    setLoading(true);
    setError('');
    try {
      const data = await api(`/curriculum/chapters/${value.id}/pages`);
      setChapter(value);
      setPage(null);
      setPages(items(data));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function selectPage(value) {
    setPage(value);
    if (!book) return;

    try {
      await api(`/reading-progress/${book.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          page_no: value.page_no ?? value.page_number ?? value.number,
          time_spent_seconds: 0,
        }),
      });
    } catch (err) {
      setError(`Page opened, but progress could not be saved: ${err.message}`);
    }
  }

  async function toggleBookmark() {
    if (!book || !page) return;

    const pageNo = page.page_no ?? page.page_number ?? page.number;
    const existing = bookmarks.find(
      (item) => item.book_id === book.id && item.page_no === pageNo,
    );

    setSaving(true);
    setError('');

    try {
      if (existing) {
        await api(`/bookmarks/${existing.id}`, { method: 'DELETE' });
        setBookmarks((current) => current.filter((item) => item.id !== existing.id));
      } else {
        const created = await api('/bookmarks', {
          method: 'POST',
          body: JSON.stringify({ book_id: book.id, page_no: pageNo }),
        });
        setBookmarks((current) => [...current, created]);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  function back() {
    if (page) setPage(null);
    else if (chapter) setChapter(null);
    else if (book) setBook(null);
    else if (subject) setSubject(null);
    else if (grade) setGrade(null);
  }

  const pageNo = page?.page_no ?? page?.page_number ?? page?.number;
  const isBookmarked = Boolean(
    page && bookmarks.some(
      (item) => item.book_id === book?.id && item.page_no === pageNo,
    ),
  );

  if (loading && grades.length === 0) {
    return <Loading label="Loading your curriculum…" />;
  }

  return (
    <div className="content-section">
      <span className="eyebrow">STUDENT LEARNING</span>
      <h2>Your curriculum</h2>
      <p className="muted">Browse your assigned learning material.</p>

      {error && <p className="error-message" role="alert">{error}</p>}

      {(grade || subject || book || chapter || page) && (
        <button className="secondary-button" onClick={back}>
          <ArrowLeft size={16} /> Back
        </button>
      )}

      <div className="curriculum-breadcrumb">
        {[grade, subject, book, chapter].filter(Boolean).map((item) => title(item)).join(' / ')}
      </div>

      {loading && <Loading label="Loading learning material…" />}

      {!loading && !grade && (
        <div className="data-grid">
          {grades.map((item) => (
            <button className="data-card curriculum-item" key={item.id} onClick={() => selectGrade(item)}>
              <BookOpen size={23} />
              <h3>{title(item, `Grade ${item.grade_number ?? ''}`)}</h3>
              <span className="card-link">Explore subjects →</span>
            </button>
          ))}
        </div>
      )}

      {!loading && grade && !subject && (
        <div className="data-grid">
          {subjects.map((item) => (
            <button className="data-card curriculum-item" key={item.id} onClick={() => selectSubject(item)}>
              <BookOpen size={23} />
              <h3>{title(item)}</h3>
              <span className="card-link">Explore books →</span>
            </button>
          ))}
        </div>
      )}

      {!loading && subject && !book && (
        <div className="data-grid">
          {books.map((item) => (
            <button className="data-card curriculum-item" key={item.id} onClick={() => selectBook(item)}>
              <BookOpen size={23} />
              <h3>{title(item)}</h3>
              <span className="card-link">Open book →</span>
            </button>
          ))}
        </div>
      )}

      {!loading && book && !chapter && (
        <>
          {progress && (
            <p className="empty-state">
              Last read page: {progress.page_no}
            </p>
          )}
          <div className="data-grid">
            {chapters.map((item) => (
              <button className="data-card curriculum-item" key={item.id} onClick={() => selectChapter(item)}>
                <BookOpen size={23} />
                <h3>{title(item)}</h3>
                <span className="card-link">Read chapter →</span>
              </button>
            ))}
          </div>
        </>
      )}

      {!loading && chapter && !page && (
        <div className="data-grid">
          {pages.map((item, index) => (
            <button className="data-card curriculum-item" key={item.id} onClick={() => selectPage(item)}>
              <BookOpen size={23} />
              <h3>Page {item.page_no ?? item.page_number ?? item.number ?? index + 1}</h3>
              <span className="card-link">Open page →</span>
            </button>
          ))}
        </div>
      )}

      {!loading && page && (
        <article className="reader-panel">
          <div className="reader-toolbar">
            <div>
              <span className="eyebrow">{title(chapter, 'CHAPTER')}</span>
              <h3>Page {pageNo ?? ''}</h3>
            </div>
            <button className="secondary-button" onClick={toggleBookmark} disabled={saving}>
              {isBookmarked ? <BookmarkCheck size={17} /> : <Bookmark size={17} />}
              {isBookmarked ? 'Saved' : 'Bookmark'}
            </button>
          </div>
          <div className="reader-content">
            {getPageText(page) || 'No readable text is available for this page.'}
          </div>
        </article>
      )}

      {!loading && grade && !subject && subjects.length === 0 && (
        <p className="empty-state">No subjects are currently available.</p>
      )}
      {!loading && subject && !book && books.length === 0 && (
        <p className="empty-state">No books are currently available.</p>
      )}
      {!loading && book && !chapter && chapters.length === 0 && (
        <p className="empty-state">No chapters are currently available.</p>
      )}
      {!loading && chapter && !page && pages.length === 0 && (
        <p className="empty-state">No pages are currently available.</p>
      )}
    </div>
  );
}
