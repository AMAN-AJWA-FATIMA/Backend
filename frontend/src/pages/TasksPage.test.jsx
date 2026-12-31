import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import TasksPage from './TasksPage';

const { apiMock, authMock } = vi.hoisted(() => ({
  apiMock: vi.fn(),
  authMock: vi.fn(),
}));

vi.mock('../lib/api', () => ({ api: apiMock }));
vi.mock('../features/auth/useAuth', () => ({ useAuth: authMock }));

const student = { id: 7, role: 'student', name: 'Student' };
const admin = { id: 1, role: 'admin', name: 'Administrator' };

const sampleTasks = [
  {
    id: 11,
    title: 'Complete mathematics',
    description: 'Finish chapter exercises',
    is_completed: false,
    user_id: 7,
  },
];

describe('TasksPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authMock.mockReturnValue({ user: student });
    apiMock.mockResolvedValue(sampleTasks);
    vi.stubGlobal('confirm', vi.fn(() => true));
  });

  it('loads and displays a student task list', async () => {
    render(<TasksPage />);

    expect(await screen.findByText('Complete mathematics')).toBeInTheDocument();
    expect(apiMock).toHaveBeenCalledWith('/tasks/');
    expect(screen.queryByLabelText('Assign to user ID')).not.toBeInTheDocument();
  });

  it('creates a task for the logged-in student', async () => {
    apiMock
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce({ id: 12 })
      .mockResolvedValueOnce(sampleTasks);

    render(<TasksPage />);
    await screen.findByText('No tasks found');

    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'Read chapter two' },
    });
    fireEvent.change(screen.getByLabelText('Description'), {
      target: { value: 'Read and take notes' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add task' }));

    await waitFor(() => {
      expect(apiMock).toHaveBeenCalledWith('/tasks/', expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          title: 'Read chapter two',
          description: 'Read and take notes',
          user_id: 7,
        }),
      }));
    });
  });

  it('allows an administrator to view all tasks and assign a task to a user', async () => {
    authMock.mockReturnValue({ user: admin });
    apiMock.mockResolvedValue([]);

    render(<TasksPage />);
    await screen.findByText('No tasks found');

    expect(apiMock).toHaveBeenCalledWith('/tasks/');
    expect(screen.getByLabelText('Assign to user ID')).toHaveValue(1);

    fireEvent.change(screen.getByLabelText('Assign to user ID'), {
      target: { value: '7' },
    });
    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'Review student progress' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add task' }));

    await waitFor(() => {
      expect(apiMock).toHaveBeenCalledWith('/tasks/', expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          title: 'Review student progress',
          description: null,
          user_id: 7,
        }),
      }));
    });
  });

  it('marks a task complete', async () => {
    apiMock
      .mockResolvedValueOnce(sampleTasks)
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce([{ ...sampleTasks[0], is_completed: true }]);

    render(<TasksPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Complete' }));

    await waitFor(() => {
      expect(apiMock).toHaveBeenCalledWith('/tasks/11', expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ is_completed: true }),
      }));
    });
    expect(await screen.findByText('Completed')).toBeInTheDocument();
  });

  it('edits a task', async () => {
    apiMock
      .mockResolvedValueOnce(sampleTasks)
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce([{ ...sampleTasks[0], title: 'Updated mathematics' }]);

    render(<TasksPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));

    fireEvent.change(screen.getByDisplayValue('Complete mathematics'), {
      target: { value: 'Updated mathematics' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(apiMock).toHaveBeenCalledWith('/tasks/11', expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({
          title: 'Updated mathematics',
          description: 'Finish chapter exercises',
        }),
      }));
    });
  });

  it('deletes a task after confirmation', async () => {
    apiMock
      .mockResolvedValueOnce(sampleTasks)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce([]);

    render(<TasksPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));

    await waitFor(() => {
      expect(apiMock).toHaveBeenCalledWith('/tasks/11', { method: 'DELETE' });
    });
    expect(window.confirm).toHaveBeenCalled();
  });

  it('shows an API error when task loading fails', async () => {
    apiMock.mockRejectedValueOnce(new Error('Unable to load tasks'));

    render(<TasksPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load tasks');
  });
});
