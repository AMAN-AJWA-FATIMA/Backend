#!/usr/bin/env bash
set -euo pipefail

usage() {
  echo "Usage: $0 <audio.wav> <avatar-image-or-video> <output.mp4>" >&2
  exit 2
}

[[ $# -eq 3 ]] || usage

AUDIO=$(realpath -- "$1")
SOURCE=$(realpath -- "$2")
OUTPUT=$(realpath -m -- "$3")
DITTO_ROOT=${DITTO_ROOT:-"$(cd "$(dirname "${BASH_SOURCE[0]}")/../services/ditto/upstream" && pwd)"}
DITTO_PYTHON=${DITTO_PYTHON:-python}
DITTO_DATA_ROOT=${DITTO_DATA_ROOT:-"$DITTO_ROOT/checkpoints/ditto_pytorch"}
DITTO_CFG_PKL=${DITTO_CFG_PKL:-"$DITTO_ROOT/checkpoints/ditto_cfg/v0.4_hubert_cfg_pytorch.pkl"}

[[ -f "$AUDIO" ]] || { echo "Audio file not found: $AUDIO" >&2; exit 2; }
[[ -f "$SOURCE" ]] || { echo "Avatar source not found: $SOURCE" >&2; exit 2; }
[[ -x "$(command -v "$DITTO_PYTHON" || true)" ]] || { echo "Python executable not found: $DITTO_PYTHON" >&2; exit 2; }
[[ -f "$DITTO_ROOT/inference.py" ]] || { echo "Ditto source is missing: $DITTO_ROOT/inference.py" >&2; exit 2; }
[[ -d "$DITTO_DATA_ROOT" ]] || { echo "Ditto model directory is missing: $DITTO_DATA_ROOT" >&2; exit 2; }
[[ -f "$DITTO_CFG_PKL" ]] || { echo "Ditto config is missing: $DITTO_CFG_PKL" >&2; exit 2; }
command -v ffmpeg >/dev/null 2>&1 || { echo "ffmpeg is required by upstream inference." >&2; exit 2; }

mkdir -p -- "$(dirname -- "$OUTPUT")"
exec "$DITTO_PYTHON" "$DITTO_ROOT/inference.py" \
  --data_root "$DITTO_DATA_ROOT" \
  --cfg_pkl "$DITTO_CFG_PKL" \
  --audio_path "$AUDIO" \
  --source_path "$SOURCE" \
  --output_path "$OUTPUT"
