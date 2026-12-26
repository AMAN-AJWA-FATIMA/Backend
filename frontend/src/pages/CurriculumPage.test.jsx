import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import CurriculumPage from './CurriculumPage';
import { api } from '../lib/api';

vi.mock('../lib/api', () => ({
  api: vi.fn(),
}));

const pageOne = {
  id: 'page-1',
  page_no: 1,
  text: 'Sample page content',
};

const pageTwo = {
  id: 'page-2',
  page_no: 2,
  text: 'Second page content',
};

function configureApi(progress = null) {
  api.mockImplementation(async (path, options = {}) => {
    const method = options.method || 'GET';

    if (path === '/curriculum/grades') {
      return [{ id: 'grade-1', name: 'Grade 5' }];
    }

    if (path === '/bookmarks' && method === 'GET') {
      return [];
    }

    if (path === '/curriculum/grades/grade-1/subjects') {
      return [{ id: 'subject-1', name: 'Mathematics' }];
    }

    if (path === '/curriculum/subjects/subject-1/books') {
      return [{ id: 'book-1', title: 'Mathematics Book' }];
    }

    if (path === '/curriculum/books/book-1/chapters') {
      return [{ id: 'chapter-1', title: 'Chapter 1' }];
    }

    if (path === '/reading-progress/book-1' && method === 'GET') {
      return progress;
    }

    if (path === '/curriculum/chapters/chapter-1/pages') {
      return [pageOne, pageTwo];
    }

    if (path === '/storage/pages/page-1/image') {
      return { url: 'https://files.example/page-1.png' };
    }

    if (path === '/storage/books/book-1/pdf') {
      return {
        url: 'https://files.example/book-1.pdf',
        expires_in: 900,
      };
    }

    if (path === '/reading-progress/book-1' && method === 'PUT') {
      return {
        book_id: 'book-1',
        ...JSON.parse(options.body),
      };
    }

    if (path === '/bookmarks' && method === 'POST') {
      return {
        id: 'bookmark-1',
        book_id: 'book-1',
        page_no: 1,
      };
    }

    if (path === '/bookmarks/bookmark-1' && method === 'DELETE') {
      return undefined;
    }

    throw new Error(`Unexpected API request: ${method} ${path}`);
  });
}

async function openBook() {
  render(<CurriculumPage />);

  fireEvent.click(await screen.findByRole('button', { name: /Grade 5/ }));
  fireEvent.click(await screen.findByRole('button', { name: /Mathematics/ }));
  fireEvent.click(
    await screen.findByRole('button', { name: /Mathematics Book/ }),
  );
}

async function openFirstPage() {
  await openBook();

  fireEvent.click(await screen.findByRole('button', { name: /Chapter 1/ }));
  fireEvent.click(await screen.findByRole('button', { name: /Page 1/ }));
}

function progressCalls() {
  return api.mock.calls.filter(
    ([path, options = {}]) =>
      path === '/reading-progress/book-1' &&
      options.method === 'PUT',
  );
}

describe('CurriculumPage reader', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    configureApi();
  });

  it('opens page content and loads its signed image URL', async () => {
    await openFirstPage();

    expect(await screen.findByText('Sample page content')).toBeInTheDocument();

    const image = await screen.findByAltText('Book page 1');

    await waitFor(() => {
      expect(image).toHaveAttribute(
        'src',
        'https://files.example/page-1.png',
      );
    });

    await waitFor(() => {
      expect(progressCalls().length).toBeGreaterThanOrEqual(1);
    });

    expect(JSON.parse(progressCalls()[0][1].body).page_no).toBe(1);
  });

  it('refreshes an expired page image URL once', async () => {
    await openFirstPage();

    const image = await screen.findByAltText('Book page 1');

    await waitFor(() => {
      expect(image).toHaveAttribute(
        'src',
        'https://files.example/page-1.png',
      );
    });

    const originalImplementation = api.getMockImplementation();

    api.mockImplementation(async (path, options = {}) => {
      if (path === '/storage/pages/page-1/image') {
        return { url: 'https://files.example/page-1-refreshed.png' };
      }

      return originalImplementation(path, options);
    });

    fireEvent.error(image);

    await waitFor(() => {
      expect(image).toHaveAttribute(
        'src',
        'https://files.example/page-1-refreshed.png',
      );
    });

    fireEvent.error(image);

    await waitFor(() => {
      expect(image).not.toBeInTheDocument();
    });

    expect(
      api.mock.calls.filter(
        ([requestPath]) => requestPath === '/storage/pages/page-1/image',
      ),
    ).toHaveLength(2);
  });

  it('adds and removes a bookmark', async () => {
    await openFirstPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Bookmark' }));

    await waitFor(() => {
      expect(api).toHaveBeenCalledWith('/bookmarks', {
        method: 'POST',
        body: JSON.stringify({ book_id: 'book-1', page_no: 1 }),
      });
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Saved' }));

    await waitFor(() => {
      expect(api).toHaveBeenCalledWith('/bookmarks/bookmark-1', {
        method: 'DELETE',
      });
    });
  });

  it('resumes from the last saved page', async () => {
    configureApi({
      book_id: 'book-1',
      page_no: 2,
      time_spent_seconds: 45,
    });

    await openBook();

    fireEvent.click(
      await screen.findByRole('button', { name: 'Resume reading' }),
    );

    expect(await screen.findByText('Second page content')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Page 2' })).toBeInTheDocument();
  });

  it('autosaves progress every 30 seconds with cumulative time', async () => {
    let currentTime = 100_000;
    const nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => currentTime);
    const intervalSpy = vi.spyOn(window, 'setInterval');

    try {
      await openFirstPage();

      await waitFor(() => {
        expect(progressCalls().length).toBeGreaterThanOrEqual(1);
      });

      const interval = intervalSpy.mock.calls.find(
        ([, delay]) => delay === 30_000,
      );

      expect(interval).toBeDefined();

      const initialSeconds = JSON.parse(
        progressCalls()[0][1].body,
      ).time_spent_seconds;

      currentTime += 30_000;

      await act(async () => {
        interval[0]();
        await Promise.resolve();
      });

      await waitFor(() => {
        expect(progressCalls().length).toBeGreaterThanOrEqual(2);
      });

      const nextSeconds = JSON.parse(
        progressCalls()[1][1].body,
      ).time_spent_seconds;

      expect(nextSeconds).toBeGreaterThanOrEqual(initialSeconds + 30);
    } finally {
      nowSpy.mockRestore();
      intervalSpy.mockRestore();
    }
  });

  it('requests a fresh signed PDF URL from the storage endpoint', async () => {
    await openBook();

    fireEvent.click(
      await screen.findByRole('button', { name: /Open book PDF/ }),
    );

    await waitFor(() => {
      expect(api).toHaveBeenCalledWith('/storage/books/book-1/pdf');
    });
  });
});
