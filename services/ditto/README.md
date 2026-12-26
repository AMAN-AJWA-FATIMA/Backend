# Optional Ditto TalkingHead integration

Ditto is an **audio-driven avatar renderer**. It consumes an audio file and a source portrait/video and produces an MP4. It is not a text-to-speech engine. The existing FastAPI speech endpoint, English/Urdu eSpeak NG synthesis, viseme timeline, browser speech fallback, gesture system, and avatar renderer remain the primary application path.

This integration is deliberately isolated from the main Python 3.12 backend. Ditto has its own GPU-oriented dependency stack and model checkpoints; installing those packages into the backend environment can break the existing service.

## Included

- `upstream/`: source from the user-provided `antgroup/ditto-talkinghead` archive, including its Apache-2.0 license.
- `../../scripts/run_ditto_animation.sh`: guarded optional inference launcher.
- No model weights, checkpoints, generated videos, or user portraits are bundled.

## Setup (optional)

1. Install the system `ffmpeg` binary.
2. Create a separate Conda environment from `upstream/environment.yaml`, then follow the upstream README for the PyTorch/CUDA-compatible packages. Do not install these into the Backend `.venv`.
3. Download the official checkpoints from <https://huggingface.co/digital-avatar/ditto-talkinghead> into a private directory outside the repository. The recommended PyTorch files are `ditto_pytorch/` and `ditto_cfg/v0.4_hubert_cfg_pytorch.pkl`.
4. Set the following environment variables in the shell that runs the optional launcher:

```bash
export DITTO_ROOT="$PWD/services/ditto/upstream"
export DITTO_PYTHON="$HOME/miniconda3/envs/ditto/bin/python"
export DITTO_DATA_ROOT="/var/lib/tutor/ditto/ditto_pytorch"
export DITTO_CFG_PKL="/var/lib/tutor/ditto/ditto_cfg/v0.4_hubert_cfg_pytorch.pkl"
```

5. Invoke the launcher with an already-generated WAV file and the selected avatar portrait:

```bash
./scripts/run_ditto_animation.sh reply.wav avatar.png /tmp/tutor-reply.mp4
```

The launcher validates input files, checkpoint paths, executable availability, and output location before starting inference. It passes arguments without shell interpolation. The upstream `inference.py` itself uses FFmpeg to mux the generated video and audio.

## Runtime policy

- Ditto is opt-in and not called by the normal chat or speech routes.
- If the optional runtime or checkpoints are absent, the existing tutor remains fully usable with the current speech/viseme renderer.
- Do not expose this launcher as an unauthenticated web endpoint. A production integration must be invoked only by an authenticated, consent-checked backend job and must enforce upload limits, per-user ownership, timeouts, concurrency limits, and private output storage.
- The documented TensorRT engine is hardware-specific. Use the upstream PyTorch configuration where supported; do not assume real-time performance on CPU-only hardware.
- Review the upstream Apache-2.0 license and model/checkpoint terms before redistribution.

## Operational verification

This repository contains the upstream inference source but not the checkpoints or a compatible GPU runtime. Therefore, actual Ditto inference is **not verified** by the Backend test suite. The main application does not require Ditto to start.
