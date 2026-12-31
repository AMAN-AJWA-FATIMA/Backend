import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  AdminCurriculumManager,
  AdminBooksManager,
  AdminFilesManager,
  AdminAccountsManager,
  GestureLipSyncLab,
} from './AdminManagement';
import { api } from '../lib/api';

vi.mock('../lib/api', () => ({
  api: vi.fn(),
}));

describe('React administration modules', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.confirm = vi.fn(() => true);
    window.open = vi.fn();

    api.mockImplementation(async (url) => {
      if (url === '/curriculum/admin/books?page=1&page_size=100') {
        return {
          items: [{
            id: 'book-1',
            title: 'Science',
            description: 'Science book',
            published: false,
            pdf_available: true,
            grade_name: 'Grade 1',
            subject_name: 'Science',
          }],
        };
      }
      if (url.includes('/curriculum/admin/grades')) {
        return {
          items: [{
            id: 'grade-1',
            name: 'Grade 1',
            available_for_registration: true,
          }],
        };
      }
      if (url.includes('/curriculum/admin/subjects')) {
        return { items: [{ id: 'subject-1', name: 'Science', grade_id: 'grade-1' }] };
      }
      if (url.endsWith('/books/book-1/chapters')) {
        return { items: [{ id: 'chapter-1', chapter_no: 1, title: 'Introduction' }] };
      }
      if (url.endsWith('/chapters/chapter-1/pages')) {
        return {
          items: [
            { id: 'page-1', page_no: 1, image_storage_key: 'books/book-1/pages/1/image.png' },
            { id: 'page-2', page_no: 2, image_storage_key: null },
          ],
        };
      }
      if (url === '/storage/pages/page-1/image') {
        return { url: 'https://example.test/page-1.png' };
      }
      if (url === '/users/?skip=0&limit=100') {
        return [{ id: 'user-1', full_name: 'Student One', email: 'student@example.test' }];
      }
      if (url === '/ai-tutor/admin/avatars') {
        return [{
          id: 'avatar-1',
          name: 'Ayla',
          persona: 'A supportive tutor',
          gestures: {},
        }];
      }
      if (url.endsWith('/gestures/test')) {
        return {
          gesture: { name: 'smile', image_url: 'https://example.test/smile.png' },
          speaking: false,
        };
      }
      if (url === '/ai-tutor/admin/speech/preview') {
        return {
          language: 'English',
          engine: 'espeak-ng',
          duration_ms: 1000,
          sample_rate: 22050,
          audio_mime: 'audio/wav',
          audio_base64: 'AQID',
          energy_hop_ms: 10,
          energy: [1, 2],
          visemes: [
            { start_ms: 0, end_ms: 250, viseme: 'AA', phoneme: 'a' },
            { start_ms: 250, end_ms: 500, viseme: 'MBP', phoneme: 'm' },
          ],
        };
      }
      if (url === '/storage/books/book-1/pdf') {
        return { url: 'https://example.test/signed.pdf' };
      }
      return {};
    });
  });

  it('loads curriculum records and exposes resource creation', async () => {
    render(<AdminCurriculumManager />);
    expect(await screen.findByText('Grade 1')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '+ Add record' }));
    expect(screen.getByRole('button', { name: 'Save record' })).toBeInTheDocument();
  });

  it('creates new grades with registration visibility enabled', async () => {
    render(<AdminCurriculumManager />);
    await screen.findByText('Grade 1');

    fireEvent.click(screen.getByRole('button', { name: '+ Add record' }));
    fireEvent.change(screen.getByLabelText('Grade name'), {
      target: { value: 'Grade 6' },
    });

    const visibility = screen.getByLabelText('Available during registration');
    expect(visibility).toBeChecked();

    fireEvent.click(screen.getByRole('button', { name: 'Save record' }));

    await waitFor(() => {
      expect(api).toHaveBeenCalledWith(
        '/curriculum/admin/grades',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            name: 'Grade 6',
            available_for_registration: true,
          }),
        }),
      );
    });
  });

  it('allows admins to disable registration visibility for a grade', async () => {
    render(<AdminCurriculumManager />);
    await screen.findByText('Grade 1');

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const visibility = screen.getByLabelText('Available during registration');
    expect(visibility).toBeChecked();
    fireEvent.click(visibility);
    expect(visibility).not.toBeChecked();

    fireEvent.click(screen.getByRole('button', { name: 'Save record' }));

    await waitFor(() => {
      expect(api).toHaveBeenCalledWith(
        '/curriculum/admin/grades/grade-1',
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({
            name: 'Grade 1',
            available_for_registration: false,
          }),
        }),
      );
    });
  });

  it('loads book publication data and supports publication changes', async () => {
    render(<AdminBooksManager />);
    expect(await screen.findByText('Science')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await waitFor(() => {
      expect(api).toHaveBeenCalledWith(
        '/curriculum/admin/books/book-1',
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({ published: true }),
        }),
      );
    });
  });

  it('loads books and displays stored and missing page images in the gallery', async () => {
    render(<AdminFilesManager />);

    fireEvent.change(await screen.findByLabelText(/Book/), {
      target: { value: 'book-1' },
    });
    fireEvent.change(await screen.findByLabelText('Chapter'), {
      target: { value: 'chapter-1' },
    });

    expect(await screen.findByAltText('Page 1 image')).toHaveAttribute(
      'src',
      'https://example.test/page-1.png',
    );
    expect(screen.getByText('Page 2')).toBeInTheDocument();
    expect(screen.getByText('Image missing')).toBeInTheDocument();
    expect(api).toHaveBeenCalledWith('/curriculum/admin/books?page=1&page_size=100');
    expect(api).toHaveBeenCalledWith('/storage/pages/page-1/image');
  });

  it('opens a page image through its signed URL', async () => {
    render(<AdminFilesManager />);

    fireEvent.change(await screen.findByLabelText(/Book/), {
      target: { value: 'book-1' },
    });
    fireEvent.change(await screen.findByLabelText('Chapter'), {
      target: { value: 'chapter-1' },
    });

    fireEvent.click(await screen.findByRole('button', { name: 'View image' }));

    await waitFor(() => {
      expect(window.open).toHaveBeenCalledWith(
        'https://example.test/page-1.png',
        '_blank',
        'noopener,noreferrer',
      );
    });
  });

  it('loads registered accounts only after the Load Accounts button is selected', async () => {
    render(<AdminAccountsManager />);

    expect(screen.getByRole('button', { name: 'Load Accounts' })).toBeInTheDocument();
    expect(api).not.toHaveBeenCalledWith('/users/?skip=0&limit=100');
    expect(screen.getByText('Account directory not loaded')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Load Accounts' }));

    expect(await screen.findByText('Student One')).toBeInTheDocument();
    expect(screen.getByText('student@example.test')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Refresh Accounts' })).toBeInTheDocument();
    expect(api).toHaveBeenCalledWith('/users/?skip=0&limit=100');
  });

  it('tests gestures through the admin gesture endpoint', async () => {
    render(<GestureLipSyncLab />);
    await screen.findByRole('option', { name: 'Ayla' });
    fireEvent.click(screen.getByRole('button', { name: 'Test gesture' }));

    await waitFor(() => {
      expect(api).toHaveBeenCalledWith(
        '/ai-tutor/admin/avatars/avatar-1/gestures/test',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ gesture: 'smile', speaking: false }),
        }),
      );
    });
  });

  it('requests speech preview and renders returned visemes', async () => {
    render(<GestureLipSyncLab />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate speech preview' }));

    expect(await screen.findByText(/Generated speech/)).toBeInTheDocument();
    expect(screen.getByText(/AA \(a\)/)).toBeInTheDocument();
    expect(screen.getByText(/MBP \(m\)/)).toBeInTheDocument();

    expect(api).toHaveBeenCalledWith(
      '/ai-tutor/admin/speech/preview',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"language":"English"'),
      }),
    );
  });
});
