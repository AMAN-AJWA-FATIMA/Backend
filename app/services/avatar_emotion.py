"""Emotion selection for the tutor avatar.

The AI model is asked to begin each reply with a tag such as
``[[emotion:smile]]``. ``resolve_emotion`` strips that tag and validates it.
When the model omits or garbles the tag (small local models often do), a
conservative keyword heuristic picks a gesture instead, so the avatar always
has an expression that matches the conversation.
"""

import re

EMOTIONS = ("smile", "worry", "angry", "thinking", "listening")
DEFAULT_EMOTION = "smile"

LEADING_TAG = re.compile(r"^\s*\[\[\s*emotion\s*:\s*([A-Za-z]+)\s*\]\]\s*")
ANY_TAG = re.compile(r"\[\[\s*emotion\s*:[^\]]*\]\]", re.IGNORECASE)

# Student is upset, stuck, or discouraged -> the tutor looks concerned.
STRUGGLE_WORDS = (
    "don't understand",
    "dont understand",
    "do not understand",
    "confused",
    "too hard",
    "so hard",
    "difficult",
    "i'm stuck",
    "im stuck",
    "i give up",
    "i failed",
    "scared",
    "worried",
    "samajh nahi",
    "samjh nahi",
    "mushkil",
    "pareshan",
    "سمجھ نہیں",
    "مشکل",
    "پریشان",
    "ڈر",
    "ہار مان",
)

# Cheating or abusive language -> the tutor looks firm (never harsh).
FIRM_WORDS = (
    "do my homework for me",
    "write my exam",
    "give me the answers to the test",
    "cheat",
    "shut up",
    "you are stupid",
    "you're stupid",
    "i hate you",
    "idiot",
    "bakwas",
    "bewakoof",
    "بکواس",
    "بیوقوف",
    "بے وقوف",
    "چپ کرو",
    "نقل",
)

# The reply is praising the student -> the tutor smiles.
PRAISE_WORDS = (
    "great job",
    "well done",
    "excellent",
    "correct!",
    "that's right",
    "that is right",
    "perfect",
    "good question",
    "shabash",
    "bahut khoob",
    "شاباش",
    "بہت خوب",
    "درست",
    "زبردست",
)

THINKING_WORDS = (
    "let me think",
    "let's think",
    "let us think",
    "step by step",
    "hmm",
    "sochte hain",
    "آئیے سوچتے",
    "غور کرتے",
)


def _contains(text: str, words: tuple[str, ...]) -> bool:
    lowered = text.lower()
    return any(word in lowered for word in words)


def split_emotion_tag(raw_answer: str) -> tuple[str | None, str]:
    """Return ``(emotion or None, answer_without_tags)``."""
    emotion = None
    match = LEADING_TAG.match(raw_answer)

    if match:
        candidate = match.group(1).lower()
        emotion = candidate if candidate in EMOTIONS else None

    cleaned = ANY_TAG.sub("", raw_answer).strip()
    return emotion, cleaned


def infer_emotion(student_message: str, answer: str) -> str:
    """Pick a gesture from the conversation when the model gave no valid tag."""
    if _contains(student_message, FIRM_WORDS):
        return "angry"

    if _contains(student_message, STRUGGLE_WORDS):
        return "worry"

    if _contains(answer, PRAISE_WORDS):
        return "smile"

    if _contains(answer, THINKING_WORDS):
        return "thinking"

    # A reply that ends by asking the student something: wait and listen.
    if answer.rstrip().endswith(("?", "؟")):
        return "listening"

    return DEFAULT_EMOTION


def resolve_emotion(student_message: str, raw_answer: str) -> tuple[str, str]:
    """Return ``(emotion, clean_answer)`` for a model reply."""
    tagged, cleaned = split_emotion_tag(raw_answer)

    if tagged:
        return tagged, cleaned

    return infer_emotion(student_message, cleaned), cleaned
