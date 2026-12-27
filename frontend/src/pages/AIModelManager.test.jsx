import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import RoleWorkspacePage from './RoleWorkspacePage';
import { api } from '../lib/api';

vi.mock('../lib/api', () => ({
  api: vi.fn(),
}));

const externalModel = {
  id: 'model-external-1',
  provider: 'OpenRouter',
  model_name: 'openrouter/free',
  model_type: 'external',
  endpoint_url: 'https://openrouter.ai/api/v1',
  api_key_env: 'OPENROUTER_API_KEY',
  is_active: true,
  download_status: 'not_required',
  downloaded_bytes: 0,
  total_bytes: null,
};

const localModel = {
  id: 'model-local-1',
  provider: 'Local',
  model_name: 'Tutor GGUF',
  model_type: 'local',
  local_model_path: 'models/tutor.gguf',
  download_url: 'https://models.example.test/tutor.gguf',
  is_active: false,
  download_status: 'pending',
  downloaded_bytes: 0,
  total_bytes: null,
  download_progress: null,
};

async function openModels() {
  render(<RoleWorkspacePage />);
  fireEvent.click(screen.getByRole('tab', { name: 'AI Models' }));
}

describe('AI Model administration', () => {
  let models;

  beforeEach(() => {
    vi.clearAllMocks();
    models = [{ ...externalModel }];

    api.mockImplementation(async (url, options = {}) => {
      if (url === '/ai-tutor/admin/avatars') return [];

      if (url === '/ai-tutor/admin/models' && !options.method) {
        return models;
      }

      if (url === '/ai-tutor/admin/models' && options.method === 'POST') {
        return { id: 'model-new' };
      }

      if (url.endsWith('/download') && options.method === 'POST') {
        models = [{
          ...localModel,
          download_status: 'downloading',
          downloaded_bytes: 1024,
          total_bytes: 4096,
          download_progress: 0.25,
        }];
        return models[0];
      }

      if (url.endsWith('/test') && options.method === 'POST') {
        return {
          ok: true,
          answer: 'Hello! I am ready to help you learn.',
          emotion: 'smile',
        };
      }

      return {};
    });
  });

  it('loads and displays configured external models', async () => {
    await openModels();

    expect(
      await screen.findByRole('heading', { name: 'openrouter/free' }),
    ).toBeInTheDocument();

    expect(screen.getByText('OPENROUTER_API_KEY')).toBeInTheDocument();
    expect(screen.getByText('External API')).toBeInTheDocument();
  });

  it('creates an external model without exposing an API key value', async () => {
    await openModels();

    fireEvent.click(await screen.findByRole('button', { name: /add model/i }));

    fireEvent.change(screen.getByLabelText('Provider'), {
      target: { value: 'OpenRouter' },
    });
    fireEvent.change(screen.getByLabelText('Model name'), {
      target: { value: 'openrouter/free' },
    });
    fireEvent.change(screen.getByLabelText('API endpoint URL'), {
      target: { value: 'https://openrouter.ai/api/v1' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Create model' }));

    await waitFor(() => {
      expect(api).toHaveBeenCalledWith(
        '/ai-tutor/admin/models',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            provider: 'OpenRouter',
            model_name: 'openrouter/free',
            is_active: false,
            model_type: 'external',
            endpoint_url: 'https://openrouter.ai/api/v1',
            api_key_env: 'OPENROUTER_API_KEY',
          }),
        }),
      );
    });
  });

  it('starts a local model download and displays progress', async () => {
    models = [{ ...localModel }];

    await openModels();

    fireEvent.click(await screen.findByRole('button', { name: /download model/i }));

    await waitFor(() => {
      expect(api).toHaveBeenCalledWith(
        '/ai-tutor/admin/models/model-local-1/download',
        { method: 'POST' },
      );
    });

    expect(await screen.findByText('Downloading model…')).toBeInTheDocument();
    expect(screen.getByText('25%')).toBeInTheDocument();
  });

  it('tests a model without sending a request body', async () => {
    await openModels();

    fireEvent.click(await screen.findByRole('button', { name: 'Test model' }));

    await waitFor(() => {
      expect(api).toHaveBeenCalledWith(
        '/ai-tutor/admin/models/model-external-1/test',
        { method: 'POST' },
      );
    });

    expect(
      await screen.findByText('Hello! I am ready to help you learn.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Test passed · smile')).toBeInTheDocument();
  });
});
