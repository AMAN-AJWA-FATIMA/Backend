import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ParentWorkspacePage from './ParentWorkspacePage';
import { api } from '../lib/api';

vi.mock('../lib/api', () => ({
  api: vi.fn(),
}));

vi.mock('../features/auth/useAuth', () => ({
  useAuth: () => ({
    user: {
      id: 10,
      email: 'parent@example.com',
      role: 'parent',
      full_name: 'Test Parent',
    },
  }),
}));

const parentProfile = {
  user_id: 10,
  name: 'Test Parent',
  phone: '03001234567',
};

const children = [
  {
    user_id: 21,
    name: 'Student One',
    grade_id: 'grade-1',
    school: 'School One',
    exam_date: '2027-03-15',
    preferred_language: 'English',
    date_of_birth: '2012-05-10',
    parent_consent_given: true,
    parent_consent_date: '2026-12-20T10:00:00Z',
  },
  {
    user_id: 22,
    name: 'Student Two',
    grade_id: 'grade-2',
    school: 'School Two',
    exam_date: '2027-04-20',
    preferred_language: 'Urdu',
    date_of_birth: '2013-06-12',
    parent_consent_given: false,
    parent_consent_date: null,
  },
];

describe('Parent family workspace', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    api.mockImplementation(async (url) => {
      if (url === '/profiles/parent/me') return parentProfile;
      if (url === '/family/children') return children;
      if (url === '/family/link') return { parent_id: 10, student_id: 22 };
      if (url.includes('/consent')) {
        return {
          student_id: 22,
          consent_given: true,
          consent_date: '2026-12-26T10:00:00Z',
          consent_parent_id: 10,
        };
      }
      if (url.includes('/curriculum/grades')) return [];
      return [];
    });
  });

  it('displays parent profile and linked student information', async () => {
    render(<ParentWorkspacePage />);

    expect(await screen.findByText('Test Parent')).toBeInTheDocument();
    expect(screen.getByText(/03001234567/)).toBeInTheDocument();

    expect(await screen.findByText('Student One')).toBeInTheDocument();
    expect(screen.getByText('Student Two')).toBeInTheDocument();

    expect(screen.getAllByText(/Exam date:/)).toHaveLength(2);
    expect(screen.getByText(/Tutor language: English/)).toBeInTheDocument();
    expect(screen.getByText(/Tutor language: Urdu/)).toBeInTheDocument();
    expect(screen.getByText(/Consent recorded:/)).toBeInTheDocument();
  });

  it('submits an invite code to link another student', async () => {
    render(<ParentWorkspacePage />);

    const codeInput = await screen.findByLabelText('Student invite code');

    fireEvent.change(codeInput, {
      target: { value: 'ABC234' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Link student' }));

    await waitFor(() => {
      expect(api).toHaveBeenCalledWith(
        '/family/link',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ code: 'ABC234' }),
        }),
      );
    });

    expect(await screen.findByText('Student linked successfully.')).toBeInTheDocument();
  });

  it('rejects an invalid invite code before calling the API', async () => {
    render(<ParentWorkspacePage />);

    const codeInput = await screen.findByLabelText('Student invite code');

    fireEvent.change(codeInput, {
      target: { value: 'ABC' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Link student' }));

    expect(
      await screen.findByText(/six-character invite code/i),
    ).toBeInTheDocument();

    expect(api).not.toHaveBeenCalledWith(
      '/family/link',
      expect.anything(),
    );
  });

  it('submits parental consent for a linked student', async () => {
    render(<ParentWorkspacePage />);

    const consentButton = await screen.findByRole('button', {
      name: 'Give consent',
    });

    fireEvent.click(consentButton);

    await waitFor(() => {
      expect(api).toHaveBeenCalledWith(
        '/family/children/22/consent',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ consent_given: true }),
        }),
      );
    });

    expect(
      await screen.findByText('Parental consent recorded successfully.'),
    ).toBeInTheDocument();
  });
});
