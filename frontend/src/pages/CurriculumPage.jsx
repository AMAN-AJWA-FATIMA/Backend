import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Bookmark,
  BookmarkCheck,
  FileText,
} from 'lucide-react';
import { api } from '../lib/api';
import Loading from '../components/Loading';

function items(data) {
  return Array.isArray(data) ? data : data?.items || [];
}

function title(item, fallback = 'Untitled') {
  return item?.name || item?.title || item?.label || fallback;
}

function getPageText(page) {
  const fields = ['text', 'content', 'body', 'content_text', 'description'];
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
  const [pageImageUrl, setPageImageUrl] = useState('');

  const [grade, setGrade] = useState(null);
  const [subject, setSubject] = useState(null);
  const [book, setBook] = useState(null);
  const [chapter, setChapter] = useState(null);
  const [page, setPage] = useState(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const progressSecondsRef = useRef(0);
  const imageRetryRef = useRef({ pageId: null, attempted: false });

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
      progressSecondsRef.current = progressData?.time_spent_seconds || 0;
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

  function selectPage(value) {
    setPage(value);
    setPageImageUrl('');
  }

  async function resumeReading() {
    if (!book || !progress?.page_no) return;

    setLoading(true);
    setError('');

    try {
      const chapterPages = await Promise.all(
        chapters.map(async (item) => ({
          chapter: item,
          pages: items(
            await api(`/curriculum/chapters/${item.id}/pages`),
          ),
        })),
      );

      const match = chapterPages.find(({ pages: chapterPageList }) =>
        chapterPageList.some(
          (item) => Number(item.page_no) === Number(progress.page_no),
        ),
      );

      if (!match) {
        setError('The last-read page is no longer available.');
        return;
      }

      setChapter(match.chapter);
      setPages(match.pages);
      setPage(
        match.pages.find(
          (item) => Number(item.page_no) === Number(progress.page_no),
        ),
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const currentPageNo = page?.page_no;


  useEffect(() => {
    if (!book || !page || !currentPageNo) return undefined;

    let active = true;
    let inFlight = false;
    let pendingSave = false;
    let sessionStartedAt = Date.now();
    let pendingElapsedMs = 0;

    async function saveProgress() {
      const now = Date.now();
      pendingElapsedMs += now - sessionStartedAt;
      sessionStartedAt = now;

      if (inFlight) {
        pendingSave = true;
        return;
      }

      inFlight = true;

      const elapsedSeconds = Math.floor(pendingElapsedMs / 1000);
      const totalSeconds = progressSecondsRef.current + elapsedSeconds;
      const savedElapsedMs = pendingElapsedMs;

      try {
        const result = await api(`/reading-progress/${book.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            page_no: currentPageNo,
            time_spent_seconds: totalSeconds,
          }),
        });

        progressSecondsRef.current = totalSeconds;
        pendingElapsedMs = Math.max(
          0,
          pendingElapsedMs - savedElapsedMs,
        );

        if (active) {
          setProgress(result);
        }
      } catch (err) {
        if (active) {
          setError(`Reading progress could not be saved: ${err.message}`);
        }
      } finally {
        inFlight = false;

        if (pendingSave) {
          pendingSave = false;
          void saveProgress();
        }
      }
    }

    void saveProgress();

    const interval = window.setInterval(saveProgress, 30_000);

    return () => {
      active = false;
      window.clearInterval(interval);
      void saveProgress();
    };
  }, [book, page, currentPageNo]);


  useEffect(() => {
    if (!page?.id) {
      setPageImageUrl('');
      return undefined;
    }

    let active = true;
    imageRetryRef.current = { pageId: page.id, attempted: false };

    async function loadPageImage() {
      setPageImageUrl('');

      try {
        const result = await api(`/storage/pages/${page.id}/image`);
        if (active) setPageImageUrl(result.url);
      } catch {
        if (active) {
          setPageImageUrl(
            typeof page.image_url === 'string' ? page.image_url : '',
          );
        }
      }
    }

    loadPageImage();

    return () => {
      active = false;
    };
  }, [page]);

  async function openBookPdf() {
    if (!book) return;

    setError('');

    try {
      const result = await api(`/storage/books/${book.id}/pdf`);
      if (result?.url) {
        window.location.assign(result.url);
      } else {
        setError('The server did not return a PDF link.');
      }
    } catch (err) {
      setError(err.message);
    }
  }

  async function toggleBookmark() {
    if (!book || !page) return;

    const pageNo = page.page_no;
    const existing = bookmarks.find(
      (item) =>
        item.book_id === book.id &&
        Number(item.page_no) === Number(pageNo),
    );

    setSaving(true);
    setError('');

    try {
      if (existing) {
        await api(`/bookmarks/${existing.id}`, { method: 'DELETE' });
        setBookmarks((current) =>
          current.filter((item) => item.id !== existing.id),
        );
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

  const pageNo = page?.page_no;
  const isBookmarked = Boolean(
    page &&
      bookmarks.some(
        (item) =>
          item.book_id === book?.id &&
          Number(item.page_no) === Number(pageNo),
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

      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}

      {(grade || subject || book || chapter || page) && (
        <button className="secondary-button" onClick={back}>
          <ArrowLeft size={16} /> Back
        </button>
      )}

      <div className="curriculum-breadcrumb">
        {[grade, subject, book, chapter]
          .filter(Boolean)
          .map((item) => title(item))
          .join(' / ')}
      </div>

      {loading && <Loading label="Loading learning material…" />}

      {!loading && !grade && (
        <div className="data-grid">
          {grades.map((item) => (
            <button
              className="data-card curriculum-item"
              key={item.id}
              onClick={() => selectGrade(item)}
            >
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
            <button
              className="data-card curriculum-item"
              key={item.id}
              onClick={() => selectSubject(item)}
            >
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
            <button
              className="data-card curriculum-item"
              key={item.id}
              onClick={() => selectBook(item)}
            >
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
            <div className="reader-resume">
              <p className="empty-state">
                Last read page: {progress.page_no}
              </p>
              <button
                className="secondary-button"
                onClick={resumeReading}
                disabled={loading}
              >
                Resume reading
              </button>
            </div>
          )}

          <button
            className="secondary-button"
            onClick={openBookPdf}
            style={{ marginBottom: 16 }}
          >
            <FileText size={17} /> Open book PDF
          </button>

          <div className="data-grid">
            {chapters.map((item) => (
              <button
                className="data-card curriculum-item"
                key={item.id}
                onClick={() => selectChapter(item)}
              >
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
            <button
              className="data-card curriculum-item"
              key={item.id}
              onClick={() => selectPage(item)}
            >
              <BookOpen size={23} />
              <h3>Page {item.page_no ?? index + 1}</h3>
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
            <button
              className="secondary-button"
              onClick={toggleBookmark}
              disabled={saving}
            >
              {isBookmarked ? (
                <BookmarkCheck size={17} />
              ) : (
                <Bookmark size={17} />
              )}
              {isBookmarked ? 'Saved' : 'Bookmark'}
            </button>
          </div>

          {pageImageUrl && (
            <div className="reader-image">
              <img
                src={pageImageUrl}
                alt={`Book page ${pageNo}`}
                onError={async () => {
                  if (
                    imageRetryRef.current.pageId !== page.id ||
                    imageRetryRef.current.attempted
                  ) {
                    setPageImageUrl('');
                    return;
                  }

                  imageRetryRef.current.attempted = true;

                  try {
                    const result = await api(
                      `/storage/pages/${page.id}/image`,
                    );

                    if (
                      imageRetryRef.current.pageId === page.id &&
                      result?.url
                    ) {
                      setPageImageUrl(result.url);
                    } else {
                      setPageImageUrl('');
                    }
                  } catch {
                    if (imageRetryRef.current.pageId === page.id) {
                      setPageImageUrl('');
                    }
                  }
                }}
                style={{
                  display: 'block',
                  maxWidth: '100%',
                  height: 'auto',
                  margin: '20px auto',
                }}
              />
            </div>
          )}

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
