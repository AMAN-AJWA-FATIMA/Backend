"""Lip-sync data: viseme mapping, real speech synthesis and speech endpoints."""

import base64
import io
import wave
from array import array
from uuid import UUID

import pytest
from sqlalchemy import select
from test_ai_tutor import (
    create_student_chat_session,
    set_role,
)

from app.models.ai_tutor import AvatarMessage
from app.models.family import StudentProfile
from app.routers import ai_tutor as ai_tutor_router
from app.services import speech_synthesis
from app.services.speech_synthesis import (
    SpeechSynthesisError,
    SpeechUnavailableError,
)
from app.services.visemes import (
    VISEMES,
    build_viseme_timeline,
    energy_envelope,
    is_known_phoneme,
    phoneme_to_visemes,
)

# Every phoneme symbol eSpeak NG 1.51 produced for a broad English and Urdu
# corpus (collected while building the mapping).
OBSERVED_PHONEMES = (
    "0 3 3: ; @ @2 @L A: A@ D E I I# I2 N O2 O: OI S T U U@ V Z _ _: a a# aI aU aa "
    "b d dZ e@ eI f g h i i: i@ i@3 j k l m n oU p r r- s t t# t2 tS u: v w z "
    "(en) (ur) H J J# O Q R a: b# c d# d. d.# e: e~ g# k# o: o~ q r. t.# x"
).split()

needs_engine = pytest.mark.skipif(
    not speech_synthesis.is_available(),
    reason="libespeak-ng is not installed (apt install espeak-ng)",
)


# ---------------------------------------------------------------------------
# Mapping rules (no speech engine needed)
# ---------------------------------------------------------------------------


def test_every_observed_phoneme_has_a_mapping():
    unknown = [item for item in OBSERVED_PHONEMES if not is_known_phoneme(item)]
    assert unknown == []


@pytest.mark.parametrize(
    ("phoneme", "viseme"),
    [
        ("m", "MBP"),
        ("b", "MBP"),
        ("p", "MBP"),
        ("f", "FV"),
        ("v", "FV"),
        ("T", "TH"),
        ("A:", "AA"),
        ("a:", "AA"),
        ("i:", "IH"),
        ("u:", "UW"),
        ("w", "UW"),
        ("s", "SZ"),
        ("S", "SH"),
        ("k", "KG"),
        ("h", "KG"),
        ("@", "NEUT"),
        ("_", "REST"),
        ("_:", "REST"),
        # Modifiers (length, nasalisation, retroflex) keep the base shape.
        ("e~", "EH"),
        ("d.#", "TDN"),
        ("t.#", "TDN"),
        ("@2", "NEUT"),
    ],
)
def test_single_phoneme_mapping(phoneme, viseme):
    assert phoneme_to_visemes(phoneme) == [(viseme, 1.0)]


def test_diphthongs_move_between_two_shapes():
    first, second = phoneme_to_visemes("aI")
    assert (first[0], second[0]) == ("AA", "IH")
    assert first[1] + second[1] == pytest.approx(1.0)

    assert [item[0] for item in phoneme_to_visemes("oU")] == ["OH", "UW"]
    assert [item[0] for item in phoneme_to_visemes("tS")] == ["TDN", "SH"]


def test_unknown_phoneme_falls_back_to_relaxed_mouth():
    assert phoneme_to_visemes("ZZZ") == [("NEUT", 1.0)]


def test_all_mapped_visemes_are_part_of_the_contract():
    for phoneme in OBSERVED_PHONEMES:
        for viseme, _share in phoneme_to_visemes(phoneme):
            assert viseme in VISEMES


# ---------------------------------------------------------------------------
# Timeline construction
# ---------------------------------------------------------------------------


def test_timeline_is_contiguous_and_covers_the_audio():
    events = [("h", 11), ("@", 62), ("l", 112), ("oU", 219), ("_:", 439), ("_", 589)]
    timeline = build_viseme_timeline(events, 700)

    assert timeline[0]["start_ms"] == 0
    assert timeline[-1]["end_ms"] == 700

    for previous, current in zip(timeline, timeline[1:], strict=False):
        assert previous["end_ms"] == current["start_ms"]

    for segment in timeline:
        assert segment["end_ms"] > segment["start_ms"]
        assert segment["viseme"] in VISEMES


def test_timeline_starts_with_rest_before_the_first_sound():
    timeline = build_viseme_timeline([("a", 120)], 400)
    assert timeline[0]["viseme"] == "REST"
    assert timeline[0]["end_ms"] == 120


def test_timeline_merges_neighbouring_identical_visemes():
    # s then z are both SZ and must not produce two segments.
    timeline = build_viseme_timeline([("s", 0), ("z", 100), ("a", 200)], 300)
    assert [item["viseme"] for item in timeline] == ["SZ", "AA"]
    assert timeline[0]["end_ms"] == 200


def test_timeline_ignores_language_markers_and_zero_length_events():
    events = [("(en)", 0), ("a", 0), ("_:", 100), ("_", 100), ("(ur)", 100), ("b", 100)]
    timeline = build_viseme_timeline(events, 200)
    assert [item["viseme"] for item in timeline] == ["AA", "MBP"]


def test_timeline_for_empty_events_is_a_single_rest():
    timeline = build_viseme_timeline([], 500)
    assert timeline == [
        {"start_ms": 0, "end_ms": 500, "viseme": "REST", "phoneme": "_"}
    ]


def test_energy_envelope_tracks_loudness():
    rate = 1000
    quiet = array("h", [100, -100] * 100)
    loud = array("h", [20000, -20000] * 100)
    envelope = energy_envelope(quiet.tobytes() + loud.tobytes(), rate, hop_ms=100)

    assert envelope[0] < 10
    assert envelope[-1] == 100
    assert energy_envelope(b"", rate) == []


# ---------------------------------------------------------------------------
# Real speech engine (English and Urdu)
# ---------------------------------------------------------------------------

SAMPLES = {
    "English": "Hello, how are you today? Let's learn about plants and water.",
    "Urdu": "السلام علیکم، آپ کیسے ہیں؟ آج ہم پودوں اور پانی کے بارے میں پڑھیں گے۔",
}


@needs_engine
@pytest.mark.parametrize("language", ["English", "Urdu"])
def test_synthesis_returns_playable_audio_with_matching_timeline(language):
    result = speech_synthesis.synthesize(SAMPLES[language], language)

    with wave.open(io.BytesIO(result.wav_bytes)) as wav_file:
        seconds = wav_file.getnframes() / wav_file.getframerate()
        assert wav_file.getnchannels() == 1
        assert wav_file.getsampwidth() == 2

    # Reported duration equals the real length of the audio.
    assert result.duration_ms == pytest.approx(seconds * 1000, abs=2)
    assert seconds > 1.0

    # The viseme timeline spans exactly the audio.
    assert result.visemes[0]["start_ms"] == 0
    assert result.visemes[-1]["end_ms"] == result.duration_ms

    for previous, current in zip(result.visemes, result.visemes[1:], strict=False):
        assert previous["end_ms"] == current["start_ms"]

    # One loudness value per 20 ms of audio.
    assert len(result.energy) == pytest.approx(result.duration_ms / 20, abs=2)


@needs_engine
@pytest.mark.parametrize("language", ["English", "Urdu"])
def test_mouth_is_closed_when_the_audio_is_quiet_and_open_when_loud(language):
    """Objective sync check against the rendered audio itself.

    The mean loudness during REST segments (pauses) must be clearly lower
    than during open vowels. A timeline that drifted from the audio, or one
    that was random, would fail this.
    """
    result = speech_synthesis.synthesize(SAMPLES[language], language)
    hop = speech_synthesis.ENERGY_HOP_MS

    def mean_energy(viseme_names):
        values = []
        for segment in result.visemes:
            if segment["viseme"] not in viseme_names:
                continue
            first = segment["start_ms"] // hop
            last = max(first + 1, segment["end_ms"] // hop)
            values.extend(result.energy[first:last])
        return sum(values) / len(values)

    # Compare mid-pause loudness with open-vowel loudness.
    rest_energy = mean_energy({"REST"})
    vowel_energy = mean_energy({"AA", "EH", "OH"})

    assert rest_energy < 25
    assert vowel_energy > 55
    assert vowel_energy > rest_energy * 2.5


@needs_engine
def test_punctuation_creates_a_pause_in_the_timeline():
    result = speech_synthesis.synthesize("Hello, world.", "English")
    interior_rests = [
        item
        for item in result.visemes[1:-1]
        if item["viseme"] == "REST" and item["end_ms"] - item["start_ms"] >= 80
    ]
    assert interior_rests, "the comma should produce a visible pause"


@needs_engine
def test_urdu_text_with_english_words_is_spoken():
    result = speech_synthesis.synthesize(
        "Photosynthesis ایک عمل ہے جس میں پودے energy بناتے ہیں۔", "Urdu"
    )
    assert result.duration_ms > 2000
    assert len(result.visemes) > 15


@needs_engine
def test_same_text_is_served_from_the_cache():
    first = speech_synthesis.synthesize("Cache me please.", "English")
    second = speech_synthesis.synthesize("Cache me please.", "English")
    assert first is second


def test_clean_speech_text_removes_markup_urls_and_emoji(monkeypatch):
    cleaned = speech_synthesis.clean_speech_text(
        "**Great** job 🎉!\nSee https://example.com/page `code` [link]"
    )
    assert "*" not in cleaned
    assert "https" not in cleaned
    assert "🎉" not in cleaned
    assert "`" not in cleaned
    assert cleaned.startswith("Great job")


def test_clean_speech_text_truncates_at_a_sentence_boundary(monkeypatch):
    monkeypatch.setattr(speech_synthesis.settings, "tts_max_chars", 40)
    text = "First sentence is here and fine. Second sentence goes on and on."
    assert (
        speech_synthesis.clean_speech_text(text) == "First sentence is here and fine."
    )


def test_clean_speech_text_hard_cuts_when_no_late_boundary(monkeypatch):
    # A boundary in the first half would throw away most of the text.
    monkeypatch.setattr(speech_synthesis.settings, "tts_max_chars", 30)
    text = "Hi. This long sentence never ends within the limit at all"
    assert speech_synthesis.clean_speech_text(text) == text[:30]


def test_synthesis_rejects_unsupported_language_and_empty_text():
    with pytest.raises(SpeechSynthesisError):
        speech_synthesis.synthesize("Hola", "Spanish")

    with pytest.raises(SpeechSynthesisError):
        speech_synthesis.synthesize("?!... ***", "English")


def test_synthesis_reports_when_disabled(monkeypatch):
    monkeypatch.setattr(speech_synthesis.settings, "tts_enabled", False)

    with pytest.raises(SpeechUnavailableError):
        speech_synthesis.synthesize("Hello", "English")


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------


def chat_once(client, db_session, monkeypatch, answer, user_id=1):
    session = create_student_chat_session(client, db_session, user_id=user_id)
    monkeypatch.setenv("OPENAI_API_KEY", "test-secret")
    monkeypatch.setattr(
        ai_tutor_router, "generate_ai_response", lambda **kwargs: answer
    )
    response = client.post(
        f"/ai-tutor/sessions/{session['id']}/chat",
        json={"message": "Explain plants."},
    )
    assert response.status_code == 200, response.text
    return session, response.json()


@needs_engine
def test_student_can_hear_the_tutor_reply_with_visemes(client, db_session, monkeypatch):
    session, reply = chat_once(
        client, db_session, monkeypatch, "پودے روشنی سے خوراک بناتے ہیں۔"
    )
    assert reply["message_id"]

    response = client.post(
        f"/ai-tutor/sessions/{session['id']}/messages/{reply['message_id']}/speech"
    )

    assert response.status_code == 200, response.text
    body = response.json()

    # The session was created for an Urdu-profile student, so Urdu is spoken.
    assert body["language"] == "Urdu"
    assert body["audio_mime"] == "audio/wav"
    assert base64.b64decode(body["audio_base64"])[:4] == b"RIFF"
    assert body["duration_ms"] > 500
    assert body["visemes"][0]["start_ms"] == 0
    assert body["visemes"][-1]["end_ms"] == body["duration_ms"]
    assert body["energy_hop_ms"] == 20


def test_student_cannot_hear_another_students_message(client, db_session, monkeypatch):
    session, reply = chat_once(client, db_session, monkeypatch, "Hello there.")

    set_role(client, "student", user_id=2)
    response = client.post(
        f"/ai-tutor/sessions/{session['id']}/messages/{reply['message_id']}/speech"
    )

    assert response.status_code == 404


def test_student_cannot_speak_a_user_message(client, db_session, monkeypatch):
    session, _reply = chat_once(client, db_session, monkeypatch, "Hello there.")

    user_message = db_session.scalar(
        select(AvatarMessage).where(
            AvatarMessage.session_id == UUID(session["id"]),
            AvatarMessage.role == "user",
        )
    )
    response = client.post(
        f"/ai-tutor/sessions/{session['id']}/messages/{user_message.id}/speech"
    )

    assert response.status_code == 404


@pytest.mark.parametrize("role", ["parent", "admin"])
def test_non_students_cannot_use_student_speech(client, db_session, monkeypatch, role):
    session, reply = chat_once(client, db_session, monkeypatch, "Hello there.")

    set_role(client, role)
    response = client.post(
        f"/ai-tutor/sessions/{session['id']}/messages/{reply['message_id']}/speech"
    )

    assert response.status_code == 403


def test_speech_reports_503_when_engine_is_missing(client, db_session, monkeypatch):
    session, reply = chat_once(client, db_session, monkeypatch, "Hello there.")

    def missing(text, language):
        raise SpeechUnavailableError("Speech synthesis is not installed.")

    monkeypatch.setattr(speech_synthesis, "synthesize", missing)

    response = client.post(
        f"/ai-tutor/sessions/{session['id']}/messages/{reply['message_id']}/speech"
    )

    assert response.status_code == 503
    assert "not installed" in response.json()["detail"]


@needs_engine
def test_admin_can_preview_speech_for_both_languages(client):
    set_role(client, "admin")

    for language in ("English", "Urdu"):
        response = client.post(
            "/ai-tutor/admin/speech/preview",
            json={"text": SAMPLES[language], "language": language},
        )
        assert response.status_code == 200, response.text
        assert response.json()["language"] == language
        assert len(response.json()["visemes"]) > 10


@pytest.mark.parametrize("role", ["student", "parent"])
def test_non_admins_cannot_preview_speech(client, role):
    set_role(client, role)
    response = client.post(
        "/ai-tutor/admin/speech/preview",
        json={"text": "Hello", "language": "English"},
    )
    assert response.status_code == 403


def test_speech_preview_validates_input(client):
    set_role(client, "admin")

    for payload in (
        {"text": "   ", "language": "English"},
        {"text": "Hello", "language": "Spanish"},
        {"text": "x" * 1501, "language": "English"},
    ):
        response = client.post("/ai-tutor/admin/speech/preview", json=payload)
        assert response.status_code == 422


def test_minor_without_parental_consent_cannot_request_speech(
    client, db_session, monkeypatch
):
    session, reply = chat_once(client, db_session, monkeypatch, "Hello there.")

    profile = db_session.get(StudentProfile, 1)
    profile.parent_consent_given = False
    profile.parent_consent_date = None
    profile.consent_parent_id = None
    db_session.commit()

    monkeypatch.setattr(
        speech_synthesis,
        "synthesize",
        lambda *args, **kwargs: pytest.fail(
            "Speech synthesis must not be called without parental consent"
        ),
    )

    response = client.post(
        f"/ai-tutor/sessions/{session['id']}/messages/{reply['message_id']}/speech"
    )

    assert response.status_code == 403
    assert "Parent consent is required" in response.json()["detail"]


@needs_engine
def test_speech_releases_database_before_synthesis(client, db_session, monkeypatch):
    session, reply = chat_once(client, db_session, monkeypatch, "Hello there.")
    in_transaction = []
    real_synthesize = speech_synthesis.synthesize

    def spy(text, language):
        in_transaction.append(db_session.in_transaction())
        return real_synthesize(text, language)

    monkeypatch.setattr(speech_synthesis, "synthesize", spy)
    response = client.post(
        f"/ai-tutor/sessions/{session['id']}/messages/{reply['message_id']}/speech"
    )

    assert response.status_code == 200
    assert in_transaction == [False]
