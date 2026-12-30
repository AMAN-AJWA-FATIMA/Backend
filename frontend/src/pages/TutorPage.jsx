import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import {
  cleanSpeechText,
  estimateClip,
  mouthPath,
  sampleClip,
  SHAPES,
} from '../features/tutor/lip-sync';
import '../styles/tutor.css';

const SESSION_KEY = 'studentTutorActiveSession';
const AUTO_SPEAK_KEY = 'tutorAutoSpeak';
const HISTORY_PAGE_SIZE = 3;

const SUGGESTIONS = {
  English: [
    'Explain this page in simple words',
    'Give me an example',
    'Ask me 3 quick questions',
    "I don't understand this part",
  ],
  Urdu: [
    'اس صفحے کو آسان الفاظ میں سمجھائیں',
    'ایک مثال دیں',
    'مجھ سے تین مختصر سوال پوچھیں',
    'مجھے یہ حصہ سمجھ نہیں آیا',
  ],
};

function readStoredSession() {
  try {
    return JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
  } catch {
    return null;
  }
}

function TutorAvatar({ avatar, speaking, emotion, mouthRendererRef }) {
  const image =
    avatar?.gesture_images?.[emotion] ||
    avatar?.image_url ||
    Object.values(avatar?.gesture_images || {})[0];

  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
  const mouthRef = useRef(null);

  useEffect(() => {
    setDimensions({ width: 0, height: 0 });
  }, [image]);

  useEffect(() => {
    if (!avatar?.mouth_anchor || !dimensions.width || !dimensions.height) {
      mouthRendererRef.current = null;
      return undefined;
    }

    const renderMouth = (params, energy = 1) => {
      if (!mouthRef.current) return;

      mouthRef.current.setAttribute(
        'd',
        mouthPath(
          params,
          avatar.mouth_anchor,
          dimensions.width,
          dimensions.height,
          energy,
        ),
      );
    };

    mouthRendererRef.current = renderMouth;
    renderMouth(SHAPES.REST, 0);

    return () => {
      if (mouthRendererRef.current === renderMouth) {
        mouthRendererRef.current = null;
      }
    };
  }, [avatar, dimensions, mouthRendererRef]);

  return (
    <div className={`tutor-avatar ${speaking ? 'is-speaking' : ''}`}>
      {image ? (
        <>
          <img
            src={image}
            alt={avatar?.name || 'AI tutor'}
            onLoad={(event) => {
              setDimensions({
                width: event.currentTarget.naturalWidth,
                height: event.currentTarget.naturalHeight,
              });
            }}
          />
          {avatar?.mouth_anchor && dimensions.width > 0 && (
            <svg
              className="tutor-mouth-overlay"
              viewBox={`0 0 ${dimensions.width} ${dimensions.height}`}
              preserveAspectRatio="xMidYMid meet"
              aria-hidden="true"
            >
              <path
                ref={mouthRef}
                fill="#6b2531"
                stroke="#252525"
                strokeWidth={Math.max(
                  2,
                  avatar.mouth_anchor.width * dimensions.width * 0.035,
                )}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          )}
        </>
      ) : (
        <div className="tutor-avatar-placeholder">✦</div>
      )}
      <span className="tutor-avatar-indicator" />
    </div>
  );
}

export default function TutorPage() {
  const [avatars, setAvatars] = useState([]);
  const [avatarId, setAvatarId] = useState('');
  const [language, setLanguage] = useState('English');
  const [active, setActive] = useState(null);
  const [viewingId, setViewingId] = useState(null);
  const [readOnly, setReadOnly] = useState(false);
  const [messages, setMessages] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [historyHasMore, setHistoryHasMore] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [input, setInput] = useState('');
  const [pageContext, setPageContext] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(() => {
    try {
      return localStorage.getItem(AUTO_SPEAK_KEY) !== 'off';
    } catch {
      return true;
    }
  });
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [emotion, setEmotion] = useState('smile');

  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);
  const speechRef = useRef(null);
  const speechAudioRef = useRef(null);
  const speechUrlRef = useRef(null);
  const speechRequestRef = useRef(0);
  const mouthRendererRef = useRef(null);
  const lipSyncFrameRef = useRef(null);
  const lipSyncStartedAtRef = useRef(0);
  const lipSyncElapsedRef = useRef(0);
  const lipSyncOffsetRef = useRef(0);
  const activeRef = useRef(null);
  const historyOffsetRef = useRef(0);
  const historyLoadingRef = useRef(false);

  const avatar = avatars.find((item) => item.id === avatarId) || null;

  const stopSpeech = useCallback(() => {
    speechRequestRef.current += 1;

    if (lipSyncFrameRef.current !== null) {
      cancelAnimationFrame(lipSyncFrameRef.current);
      lipSyncFrameRef.current = null;
    }

    if (speechRef.current) {
      speechRef.current.onstart = null;
      speechRef.current.onboundary = null;
      speechRef.current.onpause = null;
      speechRef.current.onresume = null;
      speechRef.current.onend = null;
      speechRef.current.onerror = null;
    }

    const audio = speechAudioRef.current;
    if (audio) {
      audio.onplay = null;
      audio.onpause = null;
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      speechAudioRef.current = null;
    }

    if (speechUrlRef.current) {
      URL.revokeObjectURL(speechUrlRef.current);
      speechUrlRef.current = null;
    }

    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }

    lipSyncElapsedRef.current = 0;
    lipSyncOffsetRef.current = 0;
    mouthRendererRef.current?.(SHAPES.REST, 0);
    speechRef.current = null;
    setSpeaking(false);
  }, []);

  const loadHistory = useCallback(async (reset = true) => {
    if (historyLoadingRef.current) return;

    historyLoadingRef.current = true;
    setHistoryLoading(true);

    try {
      const offset = reset ? 0 : historyOffsetRef.current;
      const result = await api(
        `/ai-tutor/sessions?limit=${HISTORY_PAGE_SIZE}&offset=${offset}`,
      );
      const page = Array.isArray(result) ? result : [];

      setSessions((previous) => {
        const combined = reset ? page : [...previous, ...page];
        return [...new Map(combined.map((item) => [item.id, item])).values()];
      });

      historyOffsetRef.current = offset + page.length;
      setHistoryHasMore(page.length === HISTORY_PAGE_SIZE);
    } catch {
      setError('Could not load previous conversations.');
    } finally {
      historyLoadingRef.current = false;
      setHistoryLoading(false);
    }
  }, []);

  const loadMessages = useCallback(async (session) => {
    const result = await api(
      `/ai-tutor/sessions/${encodeURIComponent(session.id)}/messages`,
    );

    setMessages(
      result.map((item) => ({
        ...item,
        sessionId: session.id,
        language: session.language,
      })),
    );

    const last = [...result].reverse().find((item) => item.role === 'assistant');
    if (last?.emotion) setEmotion(last.emotion);
  }, []);

  const selectSession = useCallback(async (session, isReadOnly) => {
    stopSpeech();
    setError('');

    try {
      await loadMessages(session);
      setViewingId(session.id);
      setReadOnly(isReadOnly);

      if (!isReadOnly) {
        setActive(session);
        activeRef.current = session;
        setLanguage(session.language);
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
      } else {
        setLanguage(session.language);
      }

      const selectedAvatar = session.avatar_id;
      setAvatarId(selectedAvatar);
      setStatus(isReadOnly ? 'Previous conversation (read-only).' : 'Active conversation.');
    } catch (err) {
      setError(err.message || 'Could not load this conversation.');
    }
  }, [loadMessages, stopSpeech]);

  useEffect(() => {
    let mounted = true;

    async function initialize() {
      try {
        const result = await api('/ai-tutor/avatars');
        if (!mounted) return;

        const available = Array.isArray(result) ? result : [];
        setAvatars(available);

        if (available.length) {
          const stored = readStoredSession();
          const valid = stored &&
            stored.id &&
            !stored.ended_at &&
            available.some((item) => item.id === stored.avatar_id);

          if (valid) {
            try {
              const history = await api(
                `/ai-tutor/sessions/${encodeURIComponent(stored.id)}/messages`,
              );
              if (!mounted) return;

              setActive(stored);
              activeRef.current = stored;
              setViewingId(stored.id);
              setLanguage(stored.language);
              setAvatarId(stored.avatar_id);
              setMessages(
                history.map((item) => ({
                  ...item,
                  sessionId: stored.id,
                  language: stored.language,
                })),
              );
              setStatus('Your previous learning session has been restored.');
            } catch {
              sessionStorage.removeItem(SESSION_KEY);
              setAvatarId(available[0].id);
            }
          } else {
            sessionStorage.removeItem(SESSION_KEY);
            setAvatarId(available[0].id);
          }
        }

        if (mounted) await loadHistory(true);
      } catch (err) {
        if (mounted) setError(err.message || 'Could not load the AI tutor.');
      } finally {
        if (mounted) setLoading(false);
      }
    }

    initialize();

    return () => {
      mounted = false;
      stopSpeech();
    };
  }, [loadHistory, stopSpeech]);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    const handler = (event) => {
      setPageContext(event.detail || null);
      setStatus('Curriculum page shared. Ask your tutor about it.');
    };

    window.addEventListener('curriculum-page-selected', handler);
    return () => window.removeEventListener('curriculum-page-selected', handler);
  }, []);

  async function startSession() {
    if (!avatarId || active) return;

    setError('');
    setStatus('Starting your learning session...');

    try {
      const session = await api('/ai-tutor/sessions', {
        method: 'POST',
        body: JSON.stringify({
          avatar_id: avatarId,
          language,
        }),
      });

      setActive(session);
      activeRef.current = session;
      setViewingId(session.id);
      setReadOnly(false);
      setLanguage(session.language);
      setMessages([]);
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
      setStatus(`Learning session started in ${session.language}.`);
      await loadHistory();
      inputRef.current?.focus();
    } catch (err) {
      setError(err.message || 'Could not start the learning session.');
    }
  }

  async function endSession() {
    if (!active) return;

    stopSpeech();
    setError('');

    try {
      await api(
        `/ai-tutor/sessions/${encodeURIComponent(active.id)}/end`,
        { method: 'POST', body: JSON.stringify({}) },
      );

      setActive(null);
      activeRef.current = null;
      setViewingId(null);
      setReadOnly(false);
      setMessages([]);
      sessionStorage.removeItem(SESSION_KEY);
      setStatus('Session ended. Your conversation is saved in Past sessions.');
      await loadHistory();
    } catch (err) {
      setError(err.message || 'Could not end the session.');
    }
  }

  async function changeLanguage(nextLanguage) {
    if (active && !readOnly && active.language !== nextLanguage) {
      const confirmed = window.confirm(
        `Start a new ${nextLanguage} session? Your current conversation will be saved.`,
      );
      if (!confirmed) return;
      await endSession();
    }

    setLanguage(nextLanguage);
    setReadOnly(false);
    setViewingId(null);
    setMessages([]);
  }

  async function sendMessage(rawText = input) {
    const text = rawText.trim();

    if (!text || !active || readOnly || sending || viewingId !== active.id) {
      return;
    }

    stopSpeech();
    setSending(true);
    setError('');
    setStatus('');

    const userMessage = {
      id: `temporary-${Date.now()}`,
      role: 'user',
      content: text,
    };

    setMessages((previous) => [...previous, userMessage]);
    setInput('');

    const body = { message: text };

    if (pageContext?.text) {
      body.page_context = {
        book_title: pageContext.bookTitle || '',
        chapter_title: pageContext.chapterTitle || '',
        page_no: pageContext.pageNo,
        text: String(pageContext.text).slice(0, 4000),
      };
    }

    try {
      const reply = await api(
        `/ai-tutor/sessions/${encodeURIComponent(active.id)}/chat`,
        {
          method: 'POST',
          body: JSON.stringify(body),
        },
      );

      const assistantMessage = {
        id: reply.message_id,
        sessionId: active.id,
        role: 'assistant',
        content: reply.answer,
        emotion: reply.emotion,
        language: reply.language,
      };

      setMessages((previous) => [...previous, assistantMessage]);
      setEmotion(reply.emotion || 'smile');

      if (autoSpeak) speak(assistantMessage);
      else setStatus('Your tutor has replied.');
    } catch (err) {
      setMessages((previous) =>
        previous.filter((item) => item.id !== userMessage.id),
      );
      setInput(text);
      setError(err.message || 'Your question could not be answered.');
    } finally {
      setSending(false);
    }
  }

  function speakWithBrowser(message, spokenText) {
    if (
      !('speechSynthesis' in window) ||
      !('SpeechSynthesisUtterance' in window)
    ) {
      setStatus('Speech playback is not supported by this browser.');
      return;
    }

    const utterance = new SpeechSynthesisUtterance(spokenText);
    const voices = window.speechSynthesis.getVoices();
    const languageCode = message.language === 'Urdu' ? 'ur' : 'en';

    const voice =
      voices.find((item) =>
        item.lang.toLowerCase() ===
        (message.language === 'Urdu' ? 'ur-pk' : 'en-us'),
      ) ||
      voices.find((item) =>
        item.lang.toLowerCase().startsWith(languageCode),
      );

    if (voice) utterance.voice = voice;
    utterance.lang = message.language === 'Urdu' ? 'ur-PK' : 'en-US';
    utterance.rate = 0.95;
    utterance.pitch = 1;

    const clip = estimateClip(spokenText, message.language, utterance.rate);
    let lastBoundaryIndex = -1;

    const stopAnimation = () => {
      if (lipSyncFrameRef.current !== null) {
        cancelAnimationFrame(lipSyncFrameRef.current);
        lipSyncFrameRef.current = null;
      }
    };

    const animate = () => {
      const elapsed =
        lipSyncElapsedRef.current +
        (performance.now() - lipSyncStartedAtRef.current) +
        lipSyncOffsetRef.current;

      mouthRendererRef.current?.(sampleClip(clip, elapsed), 1);
      lipSyncFrameRef.current = requestAnimationFrame(animate);
    };

    utterance.onstart = () => {
      stopAnimation();
      lipSyncElapsedRef.current = 0;
      lipSyncOffsetRef.current = 0;
      lipSyncStartedAtRef.current = performance.now();

      setSpeaking(true);
      setEmotion(message.emotion || 'smile');
      setStatus('Your tutor is speaking...');
      animate();
    };

    utterance.onboundary = (event) => {
      if (event.name && event.name !== 'word') return;

      const index = Math.max(
        0,
        Math.min(Number(event.charIndex) || 0, clip.charTimes.length - 1),
      );

      if (index <= lastBoundaryIndex) return;
      lastBoundaryIndex = index;

      const elapsed =
        lipSyncElapsedRef.current +
        (performance.now() - lipSyncStartedAtRef.current) +
        lipSyncOffsetRef.current;

      lipSyncOffsetRef.current +=
        (clip.charTimes[index] - elapsed) * 0.7;
    };

    utterance.onpause = () => {
      lipSyncElapsedRef.current +=
        performance.now() - lipSyncStartedAtRef.current;

      stopAnimation();
      mouthRendererRef.current?.(SHAPES.REST, 0);
      setSpeaking(false);
      setStatus('Speech paused.');
    };

    utterance.onresume = () => {
      lipSyncStartedAtRef.current = performance.now();
      setSpeaking(true);
      setStatus('Your tutor is speaking...');
      animate();
    };

    utterance.onend = () => {
      stopAnimation();
      lipSyncElapsedRef.current = 0;
      lipSyncOffsetRef.current = 0;
      mouthRendererRef.current?.(SHAPES.REST, 0);
      setSpeaking(false);
      setStatus('');
    };

    utterance.onerror = (event) => {
      stopAnimation();
      mouthRendererRef.current?.(SHAPES.REST, 0);
      setSpeaking(false);

      if (event.error !== 'interrupted' && event.error !== 'canceled') {
        setStatus('Speech playback failed. You can still read the reply.');
      }
    };

    speechRef.current = utterance;
    window.speechSynthesis.speak(utterance);
  }

  async function speak(message) {
    stopSpeech();

    const spokenText = cleanSpeechText(message.content);
    if (!spokenText) return;

    // Messages without persisted IDs cannot use the authenticated speech endpoint.
    if (!message.sessionId || !message.id || String(message.id).startsWith('temporary-')) {
      speakWithBrowser(message, spokenText);
      return;
    }

    const requestId = speechRequestRef.current;

    let audio = null;
    let url = null;

    try {
      const response = await api(
        `/ai-tutor/sessions/${encodeURIComponent(message.sessionId)}/messages/${encodeURIComponent(message.id)}/speech`,
        { method: 'POST' },
      );

      if (requestId !== speechRequestRef.current) return;

      if (!response?.audio_base64 || !Array.isArray(response.visemes)) {
        throw new Error('The speech service returned an invalid audio response.');
      }

      const binary = atob(response.audio_base64);
      const bytes = new Uint8Array(binary.length);

      for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
      }

      const blob = new Blob([bytes], {
        type: response.audio_mime || 'audio/wav',
      });
      url = URL.createObjectURL(blob);
      speechUrlRef.current = url;

      audio = new Audio(url);
      speechAudioRef.current = audio;

      const clip = { visemes: response.visemes };
      const energy = Array.isArray(response.energy) ? response.energy : [];
      const hopMs = Math.max(1, Number(response.energy_hop_ms) || 20);

      const stopAnimation = () => {
        if (lipSyncFrameRef.current !== null) {
          cancelAnimationFrame(lipSyncFrameRef.current);
          lipSyncFrameRef.current = null;
        }
      };

      const animate = () => {
        if (
          requestId !== speechRequestRef.current ||
          audio.paused ||
          audio.ended
        ) {
          stopAnimation();
          return;
        }

        const elapsed = audio.currentTime * 1000;
        const energyIndex = Math.min(
          energy.length - 1,
          Math.floor(elapsed / hopMs),
        );
        const mouthEnergy = energyIndex >= 0
          ? (Number(energy[energyIndex]) || 0) / 100
          : 1;

        // Server viseme timestamps are already aligned to the WAV timeline.
        mouthRendererRef.current?.(
          sampleClip(clip, elapsed, 0),
          mouthEnergy,
        );

        lipSyncFrameRef.current = requestAnimationFrame(animate);
      };

      audio.onplay = () => {
        if (requestId !== speechRequestRef.current) return;

        setSpeaking(true);
        setEmotion(message.emotion || 'smile');
        setStatus('Your tutor is speaking...');
        stopAnimation();
        animate();
      };

      audio.onpause = () => {
        stopAnimation();
        mouthRendererRef.current?.(SHAPES.REST, 0);

        if (!audio.ended && requestId === speechRequestRef.current) {
          setSpeaking(false);
          setStatus('Speech paused.');
        }
      };

      audio.onended = () => {
        stopAnimation();
        mouthRendererRef.current?.(SHAPES.REST, 0);

        if (requestId === speechRequestRef.current) {
          setSpeaking(false);
          setStatus('');
        }

        audio.onplay = null;
        audio.onpause = null;
        audio.onended = null;
        audio.onerror = null;

        if (speechAudioRef.current === audio) {
          speechAudioRef.current = null;
        }
        if (speechUrlRef.current === url) {
          speechUrlRef.current = null;
        }

        URL.revokeObjectURL(url);
        audio.removeAttribute('src');
        audio.load();
      };

      audio.onerror = () => {
        if (requestId !== speechRequestRef.current) return;

        stopAnimation();
        audio.onplay = null;
        audio.onpause = null;
        audio.onended = null;
        audio.onerror = null;
        if (speechAudioRef.current === audio) {
          speechAudioRef.current = null;
        }
        if (speechUrlRef.current === url) {
          speechUrlRef.current = null;
        }

        URL.revokeObjectURL(url);
        audio.pause();
        audio.removeAttribute('src');
        audio.load();

        setSpeaking(false);
        speakWithBrowser(message, spokenText);
      };

      await audio.play();

      if (requestId !== speechRequestRef.current) {
        audio.pause();
      }
    } catch {
      if (requestId !== speechRequestRef.current) return;

      if (audio) {
        audio.onplay = null;
        audio.onpause = null;
        audio.onended = null;
        audio.onerror = null;
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      }

      if (url) {
        URL.revokeObjectURL(url);
      }

      if (speechAudioRef.current === audio) {
        speechAudioRef.current = null;
      }
      if (speechUrlRef.current === url) {
        speechUrlRef.current = null;
      }

      setSpeaking(false);
      speakWithBrowser(message, spokenText);
    }
  }

  function toggleSpeech(message) {
    const audio = speechAudioRef.current;

    if (audio && !audio.paused && !audio.ended) {
      audio.pause();
      return;
    }

    if (audio && audio.paused && audio.currentTime > 0 && !audio.ended) {
      audio.play().catch(() => speak(message));
      return;
    }

    if ('speechSynthesis' in window) {
      if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
        window.speechSynthesis.pause();
        setSpeaking(false);
        return;
      }

      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
        setSpeaking(true);
        return;
      }
    }

    speak(message);
  }

  function toggleAutoSpeak(checked) {
    setAutoSpeak(checked);
    try {
      localStorage.setItem(AUTO_SPEAK_KEY, checked ? 'on' : 'off');
    } catch {
      // Preference remains active for this page.
    }
    if (!checked) stopSpeech();
  }

  if (loading) {
    return <div className="tutor-loading">Preparing your AI tutor...</div>;
  }

  return (
    <main className="tutor-page">
      <header className="tutor-header">
        <div>
          <span className="tutor-eyebrow">PERSONAL LEARNING ASSISTANT</span>
          <h1>Your AI Tutor</h1>
          <p>Ask questions, explore concepts, and learn at your own pace.</p>
        </div>
        <label className="tutor-auto-speak">
          <input
            type="checkbox"
            checked={autoSpeak}
            onChange={(event) => toggleAutoSpeak(event.target.checked)}
          />
          Auto-speak replies
        </label>
      </header>

      {error && <div className="tutor-error" role="alert">{error}</div>}
      {status && <div className="tutor-status" role="status">{status}</div>}

      <div className="tutor-layout">
        <section className="tutor-main">
          <div className="tutor-card">
            <div className="tutor-stage">
              {avatar ? (
                <>
                  <TutorAvatar
                    avatar={avatar}
                    speaking={speaking}
                    emotion={emotion}
                    mouthRendererRef={mouthRendererRef}
                  />
                  <h2>{avatar.name}</h2>
                  <p>{avatar.persona}</p>
                </>
              ) : (
                <p>No active tutors are available.</p>
              )}
            </div>

            <div className="tutor-picker">
              {avatars.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  className={avatarId === item.id ? 'selected' : ''}
                  disabled={Boolean(active)}
                  onClick={() => setAvatarId(item.id)}
                >
                  {item.image_url ? (
                    <img src={item.image_url} alt="" />
                  ) : (
                    <span>✦</span>
                  )}
                  {item.name}
                </button>
              ))}
            </div>

            <div className="tutor-session-controls">
              <div className="tutor-languages">
                {['English', 'Urdu'].map((item) => (
                  <button
                    type="button"
                    key={item}
                    className={language === item ? 'selected' : ''}
                    disabled={Boolean(active && !readOnly)}
                    onClick={() => changeLanguage(item)}
                  >
                    {item}
                  </button>
                ))}
              </div>

              {!active ? (
                <button
                  type="button"
                  className="tutor-primary"
                  disabled={!avatar}
                  onClick={startSession}
                >
                  Start learning session
                </button>
              ) : (
                <button
                  type="button"
                  className="tutor-danger"
                  disabled={readOnly}
                  onClick={endSession}
                >
                  End session
                </button>
              )}
            </div>
          </div>

          <section className="tutor-chat-card">
            <div className="tutor-chat-heading">
              <div>
                <h2>Conversation</h2>
                <span>{viewingId ? language : 'Start a session to chat'}</span>
              </div>
              {readOnly && <span className="tutor-readonly">Read only</span>}
            </div>

            {pageContext && (
              <div className="tutor-context">
                <span>
                  Reading: {pageContext.bookTitle || 'Your book'} · Page {pageContext.pageNo}
                </span>
                <button type="button" onClick={() => setPageContext(null)}>
                  Remove
                </button>
              </div>
            )}

            <div className="tutor-messages" aria-live="polite">
              {messages.length === 0 && (
                <div className="tutor-empty">
                  {viewingId
                    ? 'Ask your tutor a question to begin.'
                    : 'Start a learning session to begin your conversation.'}
                </div>
              )}

              {messages.map((message) => (
                <article
                  key={message.id}
                  className={`tutor-message ${message.role}`}
                >
                  <p dir={/[\u0600-\u06FF]/.test(message.content) ? 'rtl' : 'auto'}>
                    {message.content}
                  </p>
                  {message.role === 'assistant' && (
                    <button
                      type="button"
                      className="tutor-listen"
                      onClick={() => toggleSpeech(message)}
                    >
                      Listen
                    </button>
                  )}
                </article>
              ))}

              {sending && (
                <div className="tutor-thinking">Your tutor is thinking...</div>
              )}
              <div ref={messagesEndRef} />
            </div>

            <div className="tutor-suggestions">
              {SUGGESTIONS[language].map((suggestion) => (
                <button
                  type="button"
                  key={suggestion}
                  disabled={!active || readOnly || sending}
                  onClick={() => sendMessage(suggestion)}
                >
                  {suggestion}
                </button>
              ))}
            </div>

            <form
              className="tutor-composer"
              onSubmit={(event) => {
                event.preventDefault();
                sendMessage();
              }}
            >
              <textarea
                ref={inputRef}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder={
                  readOnly
                    ? 'This conversation is read-only.'
                    : 'Ask your tutor anything...'
                }
                disabled={!active || readOnly || sending}
                rows={2}
                onKeyDown={(event) => {
                  if (
                    event.key === 'Enter' &&
                    !event.shiftKey &&
                    !event.nativeEvent.isComposing
                  ) {
                    event.preventDefault();
                    sendMessage();
                  }
                }}
              />
              <button
                type="submit"
                className="tutor-primary"
                disabled={!input.trim() || !active || readOnly || sending}
              >
                Send
              </button>
            </form>
          </section>
        </section>

        <aside className="tutor-history-card">
          <div className="tutor-history-heading">
            <h2>Past sessions</h2>
            <button type="button" onClick={loadHistory}>Refresh</button>
          </div>

          {sessions.length === 0 && !historyLoading ? (
            <p className="tutor-empty">No previous conversations yet.</p>
          ) : (
            <div className="tutor-history-list">
              {sessions.map((session) => (
                <article key={session.id} className="tutor-history-item">
                  <strong>{session.avatar_name}</strong>
                  <span>{session.language}</span>
                  <time>{new Date(session.started_at).toLocaleString()}</time>
                  <span className="tutor-history-status">
                    {session.ended_at ? 'Ended' : 'Active'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      selectSession(
                        session,
                        Boolean(session.ended_at) ||
                          Boolean(active && active.id !== session.id),
                      )
                    }
                  >
                    View conversation
                  </button>
                </article>
              ))}
            </div>
          )}

          {historyHasMore && (
            <button
              type="button"
              className="tutor-return tutor-load-more"
              disabled={historyLoading}
              onClick={() => loadHistory(false)}
            >
              {historyLoading ? 'Loading...' : 'Load more conversations'}
            </button>
          )}

          {readOnly && active && (
            <button
              type="button"
              className="tutor-return"
              onClick={() => selectSession(active, false)}
            >
              Return to active session
            </button>
          )}
        </aside>
      </div>
    </main>
  );
}
