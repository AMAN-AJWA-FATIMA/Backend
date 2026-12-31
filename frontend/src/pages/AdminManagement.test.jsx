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
      if (url.includes('/curriculum/admin/books')) {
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
        return { items: [{ id: 'grade-1', name: 'Grade 1' }] };
      }
      if (url.includes('/curriculum/admin/subjects')) {
        return { items: [{ id: 'subject-1', name: 'Science', grade_id: 'grade-1' }] };
      }
      if (url.includes('/curriculum/admin/chapters')) {
        return { items: [{ id: 'chapter-1', chapter_no: 1, title: 'Introduction' }] };
      }
      if (url.includes('/curriculum/admin/pages')) return { items: [] };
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

  it('loads all admin books in the file manager', async () => {
    render(<AdminFilesManager />);
    expect(await screen.findByRole('option', { name: /Science/ })).toBeInTheDocument();
    expect(api).toHaveBeenCalledWith('/curriculum/admin/books?page=1&page_size=100');
  });

  it('lists registered accounts', async () => {
    render(<AdminAccountsManager />);
    expect(await screen.findByText('Student One')).toBeInTheDocument();
    expect(screen.getByText('student@example.test')).toBeInTheDocument();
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
