"""Phoneme -> viseme mapping and timeline construction for tutor lip-sync.

The speech engine reports eSpeak phoneme mnemonics with the millisecond at
which each phoneme starts in the rendered audio. This module converts that
list into a viseme timeline. Clients draw one mouth shape per viseme and
blend between neighbouring shapes while the audio plays, so the mouth follows
the real sounds instead of moving randomly.

The 13 visemes are the contract shared with the web (and Flutter) clients:

    REST  closed, neutral (silence, pauses)
    MBP   lips pressed together (p, b, m)
    FV    lower lip under upper teeth (f, v)
    TH    tongue between the teeth (th)
    AA    wide open vowel (father)
    EH    mid-open spread vowel (bed)
    IH    narrow spread vowel (see, sit, y)
    OH    rounded open vowel (law, go)
    UW    small rounded vowel (boot, w)
    SH    pursed, teeth close (sh, ch, j)
    SZ    teeth together, lips spread (s, z)
    TDN   tongue-tip contact (t, d, n, l, r)
    KG    back-of-mouth consonants (k, g, h, ng)
    NEUT  relaxed mid vowel (schwa, uh)
"""

import math
from array import array
from collections.abc import Sequence

VISEMES = (
    "REST",
    "MBP",
    "FV",
    "TH",
    "AA",
    "EH",
    "IH",
    "OH",
    "UW",
    "SH",
    "SZ",
    "TDN",
    "KG",
    "NEUT",
)

# Characters eSpeak appends to a phoneme as modifiers (length, nasalisation,
# retroflex, stress variants...). They never change the mouth shape enough to
# matter, so they are stripped before lookup.
_MODIFIER_CHARS = ":~#.-;23L"

_SINGLE = {
    # vowels
    "0": "OH",
    "A": "AA",
    "a": "AA",
    "aa": "AA",
    "E": "EH",
    "e": "EH",
    "I": "IH",
    "i": "IH",
    "O": "OH",
    "o": "OH",
    "Q": "OH",
    "U": "UW",
    "u": "UW",
    "V": "NEUT",
    "@": "NEUT",
    "3": "NEUT",
    # bilabial / labiodental / dental
    "p": "MBP",
    "b": "MBP",
    "m": "MBP",
    "f": "FV",
    "v": "FV",
    "T": "TH",
    "D": "TH",
    # sibilants and affricates
    "s": "SZ",
    "z": "SZ",
    "S": "SH",
    "Z": "SH",
    "J": "SH",
    "c": "SH",
    # alveolar and retroflex tongue-tip sounds
    "t": "TDN",
    "d": "TDN",
    "n": "TDN",
    "l": "TDN",
    "r": "TDN",
    "R": "TDN",
    # velar, uvular, glottal
    "k": "KG",
    "g": "KG",
    "q": "KG",
    "x": "KG",
    "N": "KG",
    "h": "KG",
    "H": "KG",
    "?": "KG",
    # glides
    "w": "UW",
    "j": "IH",
}

# Multi-symbol phonemes become two shapes, split by the given first share.
_COMPOUND = {
    "aI": ("AA", "IH", 0.55),
    "aU": ("AA", "UW", 0.55),
    "OI": ("OH", "IH", 0.55),
    "eI": ("EH", "IH", 0.55),
    "oU": ("OH", "UW", 0.55),
    "A@": ("AA", "NEUT", 0.6),
    "e@": ("EH", "NEUT", 0.6),
    "i@": ("IH", "NEUT", 0.6),
    "U@": ("UW", "NEUT", 0.6),
    "tS": ("TDN", "SH", 0.35),
    "dZ": ("TDN", "SH", 0.35),
}

# Pause markers and language-switch markers such as "(en)".
_SILENT = {"_", "_:", ";"}


def is_marker(phoneme: str) -> bool:
    """True for zero-duration language markers such as ``(en)``."""
    return phoneme.startswith("(")


def normalise_phoneme(phoneme: str) -> str:
    """Remove modifier characters, keeping compound names like ``aI``."""
    if phoneme in _COMPOUND or phoneme in _SINGLE:
        return phoneme

    stripped = phoneme.rstrip(_MODIFIER_CHARS) or phoneme
    stripped = stripped.replace("#", "").replace(":", "")

    if stripped in _COMPOUND or stripped in _SINGLE:
        return stripped

    # "i@3" -> "i@"; "d.#" -> "d"
    base = stripped.rstrip("3")
    return base if (base in _COMPOUND or base in _SINGLE) else stripped


def phoneme_to_visemes(phoneme: str) -> list[tuple[str, float]]:
    """Return ``[(viseme, share_of_duration), ...]`` for one phoneme.

    Unknown symbols return the relaxed ``NEUT`` shape rather than failing, so
    a new engine release can never break playback.
    """
    if phoneme in _SILENT:
        return [("REST", 1.0)]

    name = normalise_phoneme(phoneme)

    if name in _COMPOUND:
        first, second, share = _COMPOUND[name]
        return [(first, share), (second, 1.0 - share)]

    return [(_SINGLE.get(name, "NEUT"), 1.0)]


def is_known_phoneme(phoneme: str) -> bool:
    if phoneme in _SILENT or is_marker(phoneme):
        return True
    name = normalise_phoneme(phoneme)
    return name in _SINGLE or name in _COMPOUND


def build_viseme_timeline(
    phoneme_events: Sequence[tuple[str, int]],
    total_ms: int,
) -> list[dict]:
    """Turn ``[(phoneme, start_ms), ...]`` into viseme segments.

    Each segment lasts until the next phoneme begins (the last one until the
    end of the audio). Neighbouring segments with the same viseme are merged
    and the timeline always starts at 0 ms and ends at ``total_ms``.
    """
    events = sorted(
        (item for item in phoneme_events if not is_marker(item[0])),
        key=lambda item: item[1],
    )
    segments: list[dict] = []

    def add(start: int, end: int, viseme: str, phoneme: str) -> None:
        if end <= start:
            return

        if segments and segments[-1]["viseme"] == viseme:
            segments[-1]["end_ms"] = end
            return

        segments.append(
            {"start_ms": start, "end_ms": end, "viseme": viseme, "phoneme": phoneme}
        )

    if not events or events[0][1] > 0:
        first_start = events[0][1] if events else total_ms
        add(0, min(first_start, total_ms), "REST", "_")

    for index, (phoneme, start) in enumerate(events):
        end = events[index + 1][1] if index + 1 < len(events) else total_ms
        end = min(max(end, start), total_ms)
        cursor = start

        for viseme, share in phoneme_to_visemes(phoneme):
            part_end = min(end, cursor + round((end - start) * share))
            add(cursor, part_end, viseme, phoneme)
            cursor = part_end

        if cursor < end:
            add(cursor, end, segments[-1]["viseme"] if segments else "REST", phoneme)

    if segments and segments[-1]["end_ms"] < total_ms:
        segments[-1]["end_ms"] = total_ms

    return segments


def energy_envelope(
    pcm: bytes,
    sample_rate: int,
    hop_ms: int = 20,
) -> list[int]:
    """Loudness (0-100) per ``hop_ms`` window of 16-bit mono PCM.

    Clients scale mouth opening by this value so louder syllables open wider
    and quiet trailing sounds do not.
    """
    samples = array("h")
    samples.frombytes(pcm[: len(pcm) - (len(pcm) % 2)])

    if not samples:
        return []

    window = max(1, sample_rate * hop_ms // 1000)
    rms_values = []

    for start in range(0, len(samples), window):
        chunk = samples[start : start + window]
        rms_values.append(math.sqrt(sum(s * s for s in chunk) / len(chunk)))

    peak = max(rms_values) or 1.0

    return [round(100 * (value / peak) ** 0.7) for value in rms_values]
