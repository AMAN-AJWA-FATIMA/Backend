import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import TutorPage from './TutorPage';
import { api } from '../lib/api';

vi.mock('../lib/api', () => ({
  api: vi.fn(),
}));

const session = {
  id: 'session-1',
  avatar_id: 'avatar-1',
  language: 'English',
  ended_at: null,
};

const avatars = [
  {
    id: 'avatar-1',
    name: 'Ayla',
    image_url: null,
    gesture_images: {},
    mouth_anchor: null,
  },
];

const assistantMessage = {
  id: 'message-1',
  role: 'assistant',
  content: 'Hello, welcome to your lesson.',
  emotion: 'smile',
};

const speechResponse = {
  language: 'English',
  engine: 'espeak-ng',
  sample_rate: 22050,
  duration_ms: 500,
  audio_mime: 'audio/wav',
  audio_base64: 'UklGRg==',
  visemes: [
    {
      start_ms: 0,
      end_ms: 500,
      viseme: 'AA',
      phoneme: 'a',
    },
  ],
  energy_hop_ms: 20,
  energy: [80, 75, 70],
};

let audioInstances;

class MockAudio {
  constructor(url) {
    this.src = url;
    this.paused = true;
    this.ended = false;
    this.currentTime = 0;
    this.play = vi.fn(async () => {
      if (MockAudio.failNextPlay) {
        MockAudio.failNextPlay = false;
        throw new Error('Audio playback failed');
      }

      this.paused = false;
      this.onplay?.();
    });
    this.pause = vi.fn(() => {
      this.paused = true;
      this.onpause?.();
    });
    this.load = vi.fn();
    this.removeAttribute = vi.fn((name) => {
      if (name === 'src') this.src = '';
    });

    audioInstances.push(this);
  }
}

function configureApi(language = 'English', failSpeech = false) {
  sessionStorage.setItem(
    'studentTutorActiveSession',
    JSON.stringify({ ...session, language }),
  );

  api.mockImplementation(async (url) => {
    if (url === '/ai-tutor/avatars') return avatars;

    if (url === '/ai-tutor/sessions/session-1/messages') {
      return [assistantMessage];
    }

    if (url.startsWith('/ai-tutor/sessions?')) return [];

    if (url.endsWith('/messages/message-1/speech')) {
      if (failSpeech) {
        throw new Error('Speech service unavailable');
      }
      return { ...speechResponse, language };
    }

    return {};
  });
}

describe('React tutor server speech', () => {
  beforeEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.unstubAllGlobals();

    audioInstances = [];
    MockAudio.failNextPlay = false;
    sessionStorage.clear();

    vi.stubGlobal('Audio', MockAudio);
    vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      value: vi.fn(),
    });

    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn(() => 'blob:test-audio'),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn(),
    });
  });

  it.each(['English', 'Urdu'])(
    'requests and plays server-generated speech in %s',
    async (language) => {
      configureApi(language);

      render(<TutorPage />);

      fireEvent.click(
        await screen.findByRole('button', { name: 'Listen' }),
      );

      await waitFor(() => {
        expect(api).toHaveBeenCalledWith(
          '/ai-tutor/sessions/session-1/messages/message-1/speech',
          { method: 'POST' },
        );
      });

      await waitFor(() => {
        expect(audioInstances).toHaveLength(1);
        expect(audioInstances[0].play).toHaveBeenCalledOnce();
      });

      expect(URL.createObjectURL).toHaveBeenCalledOnce();
      expect(audioInstances[0].src).toBe('blob:test-audio');
    },
  );

  it('falls back to browser speech when the server request fails', async () => {
    configureApi('English', true);

    const speak = vi.fn();
    const speechSynthesis = {
      getVoices: () => [],
      speak,
      cancel: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
      speaking: false,
      paused: false,
    };

    class MockUtterance {
      constructor(text) {
        this.text = text;
      }
    }

    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: speechSynthesis,
    });
    vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance);

    render(<TutorPage />);

    fireEvent.click(
      await screen.findByRole('button', { name: 'Listen' }),
    );

    await waitFor(() => {
      expect(speak).toHaveBeenCalledOnce();
    });

    const utterance = speak.mock.calls[0][0];

    expect(utterance).toBeInstanceOf(MockUtterance);
    expect(utterance.text).toBe(assistantMessage.content);
    expect(utterance.lang).toBe('en-US');
    expect(audioInstances).toHaveLength(0);
  });

  it('pauses and resumes the same server audio without another request', async () => {
    configureApi();

    render(<TutorPage />);

    const listenButton = await screen.findByRole('button', { name: 'Listen' });
    fireEvent.click(listenButton);

    await waitFor(() => {
      expect(audioInstances).toHaveLength(1);
      expect(audioInstances[0].play).toHaveBeenCalledOnce();
    });

    const audio = audioInstances[0];
    audio.currentTime = 0.2;

    fireEvent.click(listenButton);

    expect(audio.pause).toHaveBeenCalledOnce();
    expect(audio.paused).toBe(true);

    fireEvent.click(listenButton);

    await waitFor(() => {
      expect(audio.play).toHaveBeenCalledTimes(2);
      expect(audio.paused).toBe(false);
    });

    expect(
      api.mock.calls.filter(([url]) =>
        url.endsWith('/messages/message-1/speech'),
      ),
    ).toHaveLength(1);
  });

  it('falls back to browser speech when audio playback fails', async () => {
    configureApi();
    MockAudio.failNextPlay = true;

    const speak = vi.fn();
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        getVoices: () => [],
        speak,
        cancel: vi.fn(),
        pause: vi.fn(),
        resume: vi.fn(),
        speaking: false,
        paused: false,
      },
    });

    class MockUtterance {
      constructor(text) {
        this.text = text;
      }
    }

    vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance);

    render(<TutorPage />);

    fireEvent.click(
      await screen.findByRole('button', { name: 'Listen' }),
    );

    await waitFor(() => {
      expect(speak).toHaveBeenCalledOnce();
    });

    expect(audioInstances).toHaveLength(1);
    expect(audioInstances[0].removeAttribute).toHaveBeenCalledWith('src');
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test-audio');
    expect(speak.mock.calls[0][0]).toBeInstanceOf(MockUtterance);
  });

  it('cleans up server audio when the tutor page unmounts', async () => {
    configureApi();

    const view = render(<TutorPage />);

    fireEvent.click(
      await screen.findByRole('button', { name: 'Listen' }),
    );

    await waitFor(() => {
      expect(audioInstances).toHaveLength(1);
      expect(audioInstances[0].play).toHaveBeenCalledOnce();
    });

    const audio = audioInstances[0];

    view.unmount();

    expect(audio.pause).toHaveBeenCalled();
    expect(audio.removeAttribute).toHaveBeenCalledWith('src');
    expect(audio.load).toHaveBeenCalled();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test-audio');
  });

});
