import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import RegisterPage from './RegisterPage';
import { api } from '../lib/api';
import { useAuth } from '../features/auth/useAuth';

const { mockRegister, mockLogin, mockNavigate } = vi.hoisted(() => ({
  mockRegister: vi.fn(),
  mockLogin: vi.fn(),
  mockNavigate: vi.fn(),
}));

vi.mock('../lib/api', () => ({
  api: vi.fn(),
}));

vi.mock('../features/auth/useAuth', () => ({
  useAuth: vi.fn(),
}));

vi.mock('../features/theme/useTheme', () => ({
  useTheme: () => ({ theme: 'light', toggleTheme: vi.fn() }),
}));

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal();

  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

describe('RegisterPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    useAuth.mockReturnValue({
      user: null,
      loading: false,
      register: mockRegister.mockResolvedValue({}),
      login: mockLogin.mockResolvedValue({}),
    });

    api.mockResolvedValue({
      items: [{ id: 'grade-10', name: 'Grade 10' }],
    });
  });

  it('creates a student profile with the submitted details', async () => {
    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText('Full name'), {
      target: { value: 'Student One' },
    });
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'student@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'password123' },
    });
    fireEvent.change(screen.getByLabelText('Confirm password'), {
      target: { value: 'password123' },
    });

    const gradeSelect = await screen.findByLabelText('Grade');

    expect(api).toHaveBeenCalledWith('/curriculum/grades', {}, false);

    fireEvent.change(gradeSelect, {
      target: { value: 'grade-10' },
    });
    fireEvent.change(screen.getByLabelText('School (optional)'), {
      target: { value: 'Example School' },
    });
    fireEvent.change(screen.getByLabelText('Date of birth (optional)'), {
      target: { value: '2010-05-15' },
    });
    fireEvent.change(screen.getByLabelText('Exam date (optional)'), {
      target: { value: '2027-03-15' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    await waitFor(() => {
      expect(mockRegister).toHaveBeenCalledWith({
        full_name: 'Student One',
        email: 'student@example.com',
        password: 'password123',
        role: 'student',
      });
    });

    expect(mockLogin).toHaveBeenCalledWith(
      'student@example.com',
      'password123',
    );

    expect(api).toHaveBeenCalledWith('/profiles/student', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Student One',
        grade_id: 'grade-10',
        school: 'Example School',
        date_of_birth: '2010-05-15',
        exam_date: '2027-03-15',
      }),
    });

    expect(mockNavigate).toHaveBeenCalledWith('/dashboard', {
      replace: true,
    });
  });

  it('creates a parent profile with the submitted phone number', async () => {
    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText('Account type'), {
      target: { value: 'parent' },
    });
    fireEvent.change(screen.getByLabelText('Full name'), {
      target: { value: 'Parent One' },
    });
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'parent@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'password123' },
    });
    fireEvent.change(screen.getByLabelText('Confirm password'), {
      target: { value: 'password123' },
    });
    fireEvent.change(screen.getByLabelText('Phone number (optional)'), {
      target: { value: '+923001234567' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    await waitFor(() => {
      expect(api).toHaveBeenCalledWith('/profiles/parent', {
        method: 'POST',
        body: JSON.stringify({
          name: 'Parent One',
          phone: '+923001234567',
        }),
      });
    });

    expect(mockRegister).toHaveBeenCalledWith({
      full_name: 'Parent One',
      email: 'parent@example.com',
      password: 'password123',
      role: 'parent',
    });

    expect(mockNavigate).toHaveBeenCalledWith('/dashboard', {
      replace: true,
    });
  });

  it('requires a grade before student registration can be submitted', async () => {
    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    );

    const gradeSelect = await screen.findByLabelText('Grade');

    expect(gradeSelect).toBeRequired();
    expect(gradeSelect).toHaveValue('');

    fireEvent.change(screen.getByLabelText('Full name'), {
      target: { value: 'Student One' },
    });
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'student@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'password123' },
    });
    fireEvent.change(screen.getByLabelText('Confirm password'), {
      target: { value: 'password123' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(mockRegister).not.toHaveBeenCalled();
    expect(api).not.toHaveBeenCalledWith(
      '/profiles/student',
      expect.anything(),
    );
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('allows completing the profile again after profile creation fails', async () => {
    api
      .mockResolvedValueOnce({
        items: [{ id: 'grade-10', name: 'Grade 10' }],
      })
      .mockRejectedValueOnce(new Error('Profile creation failed'));

    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText('Full name'), {
      target: { value: 'Parent One' },
    });
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'parent@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'password123' },
    });
    fireEvent.change(screen.getByLabelText('Confirm password'), {
      target: { value: 'password123' },
    });
    fireEvent.change(screen.getByLabelText('Account type'), {
      target: { value: 'parent' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText('Profile creation failed')).toBeInTheDocument();
    expect(
      screen.getByText(/Your account has been created/),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Complete profile' }));

    await waitFor(() => {
      expect(mockRegister).toHaveBeenCalledTimes(1);
      expect(mockLogin).toHaveBeenCalledTimes(2);
    });

    expect(mockNavigate).toHaveBeenCalledWith('/dashboard', {
      replace: true,
    });
  });

  it('blocks registration when passwords do not match', async () => {
    render(<MemoryRouter><RegisterPage /></MemoryRouter>);

    fireEvent.change(screen.getByLabelText('Account type'), {
      target: { value: 'parent' },
    });
    fireEvent.change(screen.getByLabelText('Full name'), {
      target: { value: 'Parent One' },
    });
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'parent@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'password123' },
    });
    fireEvent.change(screen.getByLabelText('Confirm password'), {
      target: { value: 'different123' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Passwords do not match.');
    expect(mockRegister).not.toHaveBeenCalled();
    expect(mockLogin).not.toHaveBeenCalled();
  });

  it('shows and hides both password fields independently', async () => {
    render(<MemoryRouter><RegisterPage /></MemoryRouter>);
    await screen.findByLabelText('Grade');

    const password = screen.getByLabelText('Password');
    const confirmation = screen.getByLabelText('Confirm password');

    expect(password).toHaveAttribute('type', 'password');
    expect(confirmation).toHaveAttribute('type', 'password');

    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(password).toHaveAttribute('type', 'text');
    expect(confirmation).toHaveAttribute('type', 'password');

    fireEvent.click(screen.getByRole('button', { name: 'Show confirm password' }));
    expect(confirmation).toHaveAttribute('type', 'text');

    fireEvent.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(password).toHaveAttribute('type', 'password');
    expect(confirmation).toHaveAttribute('type', 'text');
  });

  it('displays the dark-mode switch on registration', async () => {
    render(<MemoryRouter><RegisterPage /></MemoryRouter>);
    await screen.findByLabelText('Grade');
    expect(screen.getByRole('button', { name: 'Switch to dark mode' })).toBeInTheDocument();
  });

});


it('does not display a tutor language field during registration', async () => {
  render(<MemoryRouter><RegisterPage /></MemoryRouter>);

  await screen.findByLabelText('Grade');

  expect(screen.queryByLabelText('Tutor language')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Tutor Language')).not.toBeInTheDocument();
});
