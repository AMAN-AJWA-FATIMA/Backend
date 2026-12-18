"""Server-side speech synthesis with phoneme timestamps (eSpeak NG).

eSpeak NG renders the audio *and* reports, for every phoneme, the millisecond
at which it starts in that audio. Using the same engine for both is what makes
the mouth shapes line up with the sound: there is no separate alignment step
that could drift.

The engine is the system library ``libespeak-ng`` (``apt install espeak-ng``),
called through ``ctypes`` so no Python package is needed. When the library is
missing, ``SpeechUnavailableError`` is raised and the web client falls back to
the browser's own speech synthesis with approximate lip-sync.
"""

import ctypes
import hashlib
import io
import re
import threading
import wave
from collections import OrderedDict
from dataclasses import dataclass

from app.core.config import settings
from app.services.visemes import build_viseme_timeline, energy_envelope

ENERGY_HOP_MS = 20
CACHE_SIZE = 24

# Silence added before and after the speech. The lead-in gives the mouth time
# to form the first shape before any sound; the tail lets it close afterwards.
LEAD_IN_MS = 120
TAIL_MS = 160

# Voice names understood by eSpeak NG for each tutor language.
VOICES = {"English": "en-us", "Urdu": "ur"}

_AUDIO_OUTPUT_SYNCHRONOUS = 2
_INITIALIZE_PHONEME_EVENTS = 1
_CHARS_UTF8 = 1
_PARAM_RATE = 1
_EVENT_LIST_TERMINATED = 0
_EVENT_PHONEME = 7


class SpeechUnavailableError(Exception):
    """The speech engine is not installed or is disabled."""


class SpeechSynthesisError(Exception):
    """The engine failed to synthesise the requested text."""


@dataclass
class SpeechResult:
    language: str
    sample_rate: int
    duration_ms: int
    wav_bytes: bytes
    visemes: list[dict]
    energy: list[int]


class _Event(ctypes.Structure):
    class _Id(ctypes.Union):
        _fields_ = [
            ("number", ctypes.c_int),
            ("name", ctypes.c_char_p),
            ("string", ctypes.c_char * 8),
        ]

    _fields_ = [
        ("type", ctypes.c_int),
        ("unique_identifier", ctypes.c_uint),
        ("text_position", ctypes.c_int),
        ("length", ctypes.c_int),
        ("audio_position", ctypes.c_int),
        ("sample", ctypes.c_int),
        ("user_data", ctypes.c_void_p),
        ("id", _Id),
    ]


_CALLBACK = ctypes.CFUNCTYPE(
    ctypes.c_int,
    ctypes.POINTER(ctypes.c_short),
    ctypes.c_int,
    ctypes.POINTER(_Event),
)

_lock = threading.Lock()
_engine = None  # (library, sample_rate, callback) once initialised
_pcm = bytearray()
_phonemes: list[tuple[str, int]] = []
_cache: OrderedDict[str, SpeechResult] = OrderedDict()


def _on_synth(samples, count, events) -> int:
    """eSpeak callback: collect PCM samples and phoneme timestamps."""
    if samples and count > 0:
        _pcm.extend(ctypes.string_at(samples, count * 2))

    index = 0
    while events[index].type != _EVENT_LIST_TERMINATED:
        event = events[index]
        if event.type == _EVENT_PHONEME:
            name = event.id.string.decode("utf-8", "replace").rstrip("\x00")
            _phonemes.append((name, event.audio_position))
        index += 1

    return 0


def _load_engine():
    global _engine

    if _engine is not None:
        return _engine

    for library_name in ("libespeak-ng.so.1", "libespeak-ng.so", "libespeak-ng.dylib"):
        try:
            library = ctypes.CDLL(library_name)
            break
        except OSError:
            continue
    else:
        raise SpeechUnavailableError(
            "Speech synthesis is not installed. Install it with: apt install espeak-ng"
        )

    library.espeak_Initialize.restype = ctypes.c_int
    library.espeak_Initialize.argtypes = [
        ctypes.c_int,
        ctypes.c_int,
        ctypes.c_char_p,
        ctypes.c_int,
    ]
    library.espeak_SetVoiceByName.argtypes = [ctypes.c_char_p]
    library.espeak_SetParameter.argtypes = [ctypes.c_int, ctypes.c_int, ctypes.c_int]
    library.espeak_Synth.argtypes = [
        ctypes.c_char_p,
        ctypes.c_size_t,
        ctypes.c_uint,
        ctypes.c_int,
        ctypes.c_uint,
        ctypes.c_uint,
        ctypes.c_void_p,
        ctypes.c_void_p,
    ]

    sample_rate = library.espeak_Initialize(
        _AUDIO_OUTPUT_SYNCHRONOUS, 0, None, _INITIALIZE_PHONEME_EVENTS
    )

    if sample_rate <= 0:
        raise SpeechUnavailableError("The speech engine could not be initialised.")

    callback = _CALLBACK(_on_synth)  # keep a reference so it is not collected
    library.espeak_SetSynthCallback(callback)

    _engine = (library, sample_rate, callback)
    return _engine


def is_available() -> bool:
    if not settings.tts_enabled:
        return False

    try:
        with _lock:
            _load_engine()
    except SpeechUnavailableError:
        return False

    return True


_MARKDOWN = re.compile(r"[*_`#>~|\[\]{}<]")
_URL = re.compile(r"https?://\S+")
_EMOJI = re.compile(
    "[\U0001f000-\U0001faff\u2600-\u27bf\ufe0f\u200d]", flags=re.UNICODE
)


def clean_speech_text(text: str) -> str:
    """Prepare tutor text for the speech engine.

    Removes markup and emoji that would be read aloud, turns line breaks into
    short pauses and trims to ``TTS_MAX_CHARS`` at a sentence boundary.
    """
    text = _URL.sub(" ", text)
    text = _EMOJI.sub(" ", text)
    text = _MARKDOWN.sub(" ", text)
    text = re.sub(r"\s*\n+\s*", ". ", text)
    text = re.sub(r"[ \t]+", " ", text).strip()

    limit = settings.tts_max_chars

    if len(text) > limit:
        cut = text[:limit]
        boundary = max(cut.rfind(mark) for mark in (".", "!", "?", "۔", "؟"))
        text = cut[: boundary + 1] if boundary > limit // 2 else cut

    return text


def _silence(sample_rate: int, milliseconds: int) -> bytes:
    """16-bit mono PCM silence."""
    return bytes(2 * (sample_rate * milliseconds // 1000))


def _encode_wav(pcm: bytes, sample_rate: int) -> bytes:
    buffer = io.BytesIO()

    with wave.open(buffer, "wb") as wav_file:
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)
        wav_file.setframerate(sample_rate)
        wav_file.writeframes(pcm)

    return buffer.getvalue()


def synthesize(text: str, language: str) -> SpeechResult:
    """Render ``text`` and return audio with a viseme timeline."""
    if not settings.tts_enabled:
        raise SpeechUnavailableError("Speech synthesis is disabled.")

    if language not in VOICES:
        raise SpeechSynthesisError("Unsupported speech language.")

    cleaned = clean_speech_text(text)

    if not any(character.isalnum() for character in cleaned):
        raise SpeechSynthesisError("There is no speakable text.")

    cache_key = hashlib.sha256(
        f"{language}|{settings.tts_rate_wpm}|{cleaned}".encode()
    ).hexdigest()

    with _lock:
        cached = _cache.get(cache_key)

        if cached is not None:
            _cache.move_to_end(cache_key)
            return cached

        library, sample_rate, _callback = _load_engine()

        if library.espeak_SetVoiceByName(VOICES[language].encode()) != 0:
            raise SpeechUnavailableError(f"The {language} voice is not installed.")

        library.espeak_SetParameter(_PARAM_RATE, settings.tts_rate_wpm, 0)

        _pcm.clear()
        _phonemes.clear()
        encoded = cleaned.encode("utf-8")

        status = library.espeak_Synth(
            encoded, len(encoded) + 1, 0, 0, 0, _CHARS_UTF8, None, None
        )
        library.espeak_Synchronize()

        pcm = bytes(_pcm)
        phonemes = list(_phonemes)

    if status != 0 or not pcm:
        raise SpeechSynthesisError("The speech engine produced no audio.")

    pcm = _silence(sample_rate, LEAD_IN_MS) + pcm + _silence(sample_rate, TAIL_MS)
    phonemes = [(name, start + LEAD_IN_MS) for name, start in phonemes]

    duration_ms = round(len(pcm) / 2 / sample_rate * 1000)
    result = SpeechResult(
        language=language,
        sample_rate=sample_rate,
        duration_ms=duration_ms,
        wav_bytes=_encode_wav(pcm, sample_rate),
        visemes=build_viseme_timeline(phonemes, duration_ms),
        energy=energy_envelope(pcm, sample_rate, ENERGY_HOP_MS),
    )

    with _lock:
        _cache[cache_key] = result
        while len(_cache) > CACHE_SIZE:
            _cache.popitem(last=False)

    return result
