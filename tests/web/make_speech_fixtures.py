"""Render real English and Urdu speech for the browser lip-sync tests.

Run from the repository root (needs `apt install espeak-ng`):

    python tests/web/make_speech_fixtures.py

Writes tests/web/fixtures/{english,urdu}.{wav,json}. The JSON is exactly what
`POST /ai-tutor/.../speech` returns (minus the base64 audio), so the Node tests
exercise the same data a student's browser receives.
"""

import json
import os
import sys
from pathlib import Path

for name, value in {
    "DB_HOST": "localhost",
    "DB_PORT": "5432",
    "DB_NAME": "fixtures",
    "DB_USER": "fixtures",
    "DB_PASSWORD": "fixtures",
    "JWT_SECRET_KEY": "fixtures-only-secret",
}.items():
    os.environ.setdefault(name, value)

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from app.services import speech_synthesis  # noqa: E402

SAMPLES = {
    "english": (
        "English",
        "Hello, how are you today? Let's learn about plants. "
        "Plants make their own food using sunlight, water and air.",
    ),
    "urdu": (
        "Urdu",
        "السلام علیکم، آپ کیسے ہیں؟ آج ہم پودوں کے بارے میں پڑھیں گے۔ "
        "پودے روشنی، پانی اور ہوا سے اپنی خوراک خود بناتے ہیں۔",
    ),
}


def main() -> None:
    if not speech_synthesis.is_available():
        sys.exit("libespeak-ng is not installed (apt install espeak-ng).")

    target = Path(__file__).resolve().parent / "fixtures"
    target.mkdir(exist_ok=True)

    for slug, (language, text) in SAMPLES.items():
        result = speech_synthesis.synthesize(text, language)
        (target / f"{slug}.wav").write_bytes(result.wav_bytes)
        (target / f"{slug}.json").write_text(
            json.dumps(
                {
                    "language": language,
                    "text": text,
                    "duration_ms": result.duration_ms,
                    "visemes": result.visemes,
                    "energy_hop_ms": speech_synthesis.ENERGY_HOP_MS,
                    "energy": result.energy,
                },
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
        print(f"{language}: {result.duration_ms} ms, {len(result.visemes)} visemes")


if __name__ == "__main__":
    main()
