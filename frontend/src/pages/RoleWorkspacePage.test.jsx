import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import RoleWorkspacePage from './RoleWorkspacePage';
import { api } from '../lib/api';

vi.mock('../lib/api', () => ({
  api: vi.fn(),
}));

vi.mock('./AIModelManager', () => ({
  default: () => 'AI MODEL MANAGER SECTION',
}));

vi.mock('./AdminManagement', () => ({
  AdminCurriculumManager: () => 'CURRICULUM SECTION',
  AdminBooksManager: () => 'BOOKS SECTION',
  AdminFilesManager: () => 'FILES SECTION',
  AdminAccountsManager: () => 'ACCOUNTS SECTION',
  GestureLipSyncLab: () => 'GESTURE LAB SECTION',
}));

const avatars = [
  {
    id: 'avatar-1',
    name: 'Ayla',
    persona: 'A patient and supportive tutor.',
    gestures: {
      smile: 'smile',
      worry: 'worry',
      angry: 'angry',
      thinking: 'thinking',
      listening: 'listening',
    },
    gesture_asset_keys: {},
    mouth_anchor: { x: 0.5, y: 0.68, width: 0.15 },
    is_active: true,
  },
];

describe('AI Tutor avatar administration', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    api.mockImplementation(async (url, options = {}) => {
      if (url === '/ai-tutor/admin/avatars') return avatars;

      if (url.endsWith('/asset')) {
        return { url: 'https://example.test/avatar.png' };
      }

      if (url.endsWith('/gestures/test')) {
        const body = JSON.parse(options.body || '{}');

        return {
          gesture: {
            name: body.gesture,
            identifier: body.gesture,
            image_url: `https://example.test/${body.gesture}.png`,
          },
          speaking: body.speaking,
        };
      }

      if (url === '/ai-tutor/admin/avatars' && options.method === 'POST') {
        return { id: 'avatar-new' };
      }

      return {};
    });
  });

  it('loads the avatar library and signed gesture previews', async () => {
    render(<RoleWorkspacePage />);

    expect(await screen.findByRole('heading', { name: 'Ayla' })).toBeInTheDocument();

    await waitFor(() => {
      expect(api).toHaveBeenCalledWith(
        '/ai-tutor/admin/avatars/avatar-1/gestures/test',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ gesture: 'smile', speaking: false }),
        }),
      );
    });

    expect(await screen.findByAltText('smile expression')).toHaveAttribute(
      'src',
      'https://example.test/smile.png',
    );

    expect(screen.getByAltText('worry expression')).toBeInTheDocument();
    expect(screen.getByAltText('angry expression')).toBeInTheDocument();
    expect(screen.getByAltText('thinking expression')).toBeInTheDocument();
    expect(screen.getByAltText('listening expression')).toBeInTheDocument();
  });

  it('tests a gesture using the speaking flag', async () => {
    render(<RoleWorkspacePage />);

    await screen.findByAltText('smile expression');

    fireEvent.click(screen.getAllByRole('button', { name: 'Test' })[0]);

    await waitFor(() => {
      expect(api).toHaveBeenCalledWith(
        '/ai-tutor/admin/avatars/avatar-1/gestures/test',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ gesture: 'smile', speaking: true }),
        }),
      );
    });

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Gesture test completed: smile.',
    );
  });

  it('opens the avatar creation form', async () => {
    render(<RoleWorkspacePage />);

    fireEvent.click(screen.getByRole('button', { name: /create avatar/i }));

    expect(
      await screen.findByRole('heading', { name: 'Create a tutor avatar' }),
    ).toBeInTheDocument();

    expect(screen.getByPlaceholderText('e.g. Ayla')).toBeInTheDocument();
  });

  it('displays an API error when the avatar list cannot load', async () => {
    api.mockRejectedValueOnce(new Error('Permission denied'));

    render(<RoleWorkspacePage />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Permission denied',
    );
  });

  it('renders the correct component when each admin tab is selected', async () => {
    render(<RoleWorkspacePage />);
    await screen.findByRole('heading', { name: 'Ayla' });

    const sections = [
      ['AI Models', 'AI MODEL MANAGER SECTION'],
      ['Grades & Subjects', 'CURRICULUM SECTION'],
      ['Books & Content', 'BOOKS SECTION'],
      ['Files & PDFs', 'FILES SECTION'],
      ['Accounts', 'ACCOUNTS SECTION'],
      ['Gesture & Lip-sync Lab', 'GESTURE LAB SECTION'],
    ];

    for (const [tabName, expectedContent] of sections) {
      fireEvent.click(screen.getByRole('tab', { name: tabName }));
      expect(screen.getByText(expectedContent)).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: tabName }))
        .toHaveAttribute('aria-selected', 'true');
    }
  });

});
