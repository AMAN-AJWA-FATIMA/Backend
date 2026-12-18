"""Local AI models: storage, download management and inference.

Models are single GGUF files kept under ``LOCAL_MODELS_DIRECTORY``. An
administrator registers a model with a ``download_url``; the download runs in
the background, reports progress through the ``ai_model_configs`` row, and
verifies the optional SHA-256 checksum and the GGUF file signature before the
model is marked ``ready``.

Inference runs in-process through ``llama-cpp-python``. That package is large
and compiled, so it is an optional dependency (``requirements-local-models.txt``)
imported only when a local model is first used.
"""

import hashlib
import ipaddress
import logging
import socket
import threading
import time
from collections.abc import Callable
from pathlib import Path
from urllib.parse import urljoin, urlsplit
from uuid import UUID

import httpx
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.ai_tutor import AIModelConfig
from app.services.ai_tutor_provider import build_chat_messages, extract_answer_text

logger = logging.getLogger(__name__)

GGUF_MAGIC = b"GGUF"
CHUNK_SIZE = 1024 * 1024
MAX_REDIRECTS = 5
PROGRESS_INTERVAL_SECONDS = 1.5


class LocalModelError(Exception):
    """Raised for invalid paths, unsafe URLs and failed downloads."""


class LocalInferenceError(Exception):
    """Raised when a local model cannot produce a response."""


# ---------------------------------------------------------------------------
# Paths
# ---------------------------------------------------------------------------


def models_directory() -> Path:
    root = Path(settings.local_models_directory).expanduser().resolve()

    try:
        root.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        raise LocalModelError("The local models directory is unavailable.") from exc

    return root


def resolve_model_path(value: str | None) -> Path:
    """Resolve a configured model path, confined to the models directory."""
    if not value or "\x00" in value or "\\" in value:
        raise LocalModelError("The local model path is invalid.")

    root = models_directory()
    candidate = Path(value)
    candidate = candidate if candidate.is_absolute() else root / candidate
    resolved = candidate.resolve()

    try:
        resolved.relative_to(root)
    except ValueError as exc:
        raise LocalModelError(
            "The local model path must be inside the models directory."
        ) from exc

    if resolved == root:
        raise LocalModelError("The local model path must name a file.")

    return resolved


def require_ready_model_file(config: AIModelConfig) -> Path:
    if config.download_status != "ready":
        raise LocalModelError("The local model has not finished downloading.")

    path = resolve_model_path(config.local_model_path)

    if not path.is_file():
        raise LocalModelError("The local model file is missing on the server.")

    return path


def delete_model_files(config: AIModelConfig) -> bool:
    """Delete the downloaded file and any partial download. Returns True if any."""
    removed = False

    try:
        path = resolve_model_path(config.local_model_path)
    except LocalModelError:
        return False

    unload_model(path)

    for candidate in (path, path.with_name(path.name + ".part")):
        try:
            candidate.unlink()
            removed = True
        except FileNotFoundError:
            continue
        except OSError as exc:
            raise LocalModelError("The model file could not be deleted.") from exc

    return removed


# ---------------------------------------------------------------------------
# Download safety
# ---------------------------------------------------------------------------


def _allowed_hosts() -> list[str]:
    return [
        host.strip().lower()
        for host in settings.local_model_allowed_hosts.split(",")
        if host.strip()
    ]


def validate_download_url(url: str) -> None:
    """Allow only https downloads from configured hosts with public addresses."""
    parts = urlsplit(url)
    host = (parts.hostname or "").lower()

    if parts.scheme != "https" or not host or parts.username or parts.password:
        raise LocalModelError("Model downloads must use an https URL.")

    if not any(
        host == allowed or host.endswith("." + allowed) for allowed in _allowed_hosts()
    ):
        raise LocalModelError("The download host is not in LOCAL_MODEL_ALLOWED_HOSTS.")

    try:
        addresses = {
            info[4][0]
            for info in socket.getaddrinfo(
                host, parts.port or 443, type=socket.SOCK_STREAM
            )
        }
    except socket.gaierror as exc:
        raise LocalModelError("The download host could not be resolved.") from exc

    for address in addresses:
        if not ipaddress.ip_address(address).is_global:
            raise LocalModelError("The download host resolves to a private address.")


# ---------------------------------------------------------------------------
# Download management
# ---------------------------------------------------------------------------

_cancel_events: dict[UUID, threading.Event] = {}
_registry_lock = threading.Lock()


def is_download_running(model_id: UUID) -> bool:
    with _registry_lock:
        return model_id in _cancel_events


def request_cancel(model_id: UUID) -> bool:
    with _registry_lock:
        event = _cancel_events.get(model_id)

    if event is None:
        return False

    event.set()
    return True


def _update_config(
    session_factory: Callable[[], Session], model_id: UUID, **fields
) -> None:
    with session_factory() as db:
        config = db.get(AIModelConfig, model_id)

        if config is None:
            return

        for name, value in fields.items():
            setattr(config, name, value)

        db.commit()


def _open_stream(client: httpx.Client, url: str):
    """Open a streaming GET, following redirects only to validated hosts."""
    for _ in range(MAX_REDIRECTS + 1):
        validate_download_url(url)
        response = client.send(
            client.build_request("GET", url), stream=True, follow_redirects=False
        )

        if response.is_redirect:
            location = response.headers.get("location")
            response.close()

            if not location:
                raise LocalModelError("The download redirect was invalid.")

            url = urljoin(url, location)
            continue

        return response

    raise LocalModelError("The download redirected too many times.")


def run_download(model_id: UUID, session_factory: Callable[[], Session]) -> None:
    """Download a local model. Intended for a FastAPI background task."""
    with session_factory() as db:
        config = db.get(AIModelConfig, model_id)

        if config is None or config.model_type != "local" or not config.download_url:
            return

        url = config.download_url
        expected_sha256 = (config.expected_sha256 or "").lower() or None

        try:
            target = resolve_model_path(config.local_model_path)
        except LocalModelError as exc:
            config.download_status = "failed"
            config.download_error = str(exc)
            db.commit()
            return

        config.download_status = "downloading"
        config.download_error = None
        config.downloaded_bytes = 0
        config.total_bytes = None
        db.commit()

    cancel = threading.Event()

    with _registry_lock:
        _cancel_events[model_id] = cancel

    partial = target.with_name(target.name + ".part")
    max_bytes = settings.local_model_max_bytes

    try:
        target.parent.mkdir(parents=True, exist_ok=True)
        digest = hashlib.sha256()
        downloaded = 0
        last_report = time.monotonic()

        with httpx.Client(timeout=httpx.Timeout(30.0, read=60.0)) as client:
            response = _open_stream(client, url)

            try:
                if response.status_code != 200:
                    raise LocalModelError(
                        f"The download server returned HTTP {response.status_code}."
                    )

                length = response.headers.get("content-length")
                total = int(length) if length and length.isdigit() else None

                if total is not None and total > max_bytes:
                    raise LocalModelError("The model exceeds LOCAL_MODEL_MAX_BYTES.")

                _update_config(session_factory, model_id, total_bytes=total)

                with partial.open("wb") as handle:
                    for chunk in response.iter_bytes(CHUNK_SIZE):
                        if cancel.is_set():
                            raise LocalModelError("Download cancelled.")

                        downloaded += len(chunk)

                        if downloaded > max_bytes:
                            raise LocalModelError(
                                "The model exceeds LOCAL_MODEL_MAX_BYTES."
                            )

                        handle.write(chunk)
                        digest.update(chunk)

                        if time.monotonic() - last_report >= PROGRESS_INTERVAL_SECONDS:
                            _update_config(
                                session_factory, model_id, downloaded_bytes=downloaded
                            )
                            last_report = time.monotonic()
            finally:
                response.close()

        if downloaded == 0:
            raise LocalModelError("The download was empty.")

        if expected_sha256 and digest.hexdigest() != expected_sha256:
            raise LocalModelError("The downloaded file failed checksum verification.")

        with partial.open("rb") as handle:
            if handle.read(4) != GGUF_MAGIC:
                raise LocalModelError("The downloaded file is not a GGUF model.")

        partial.replace(target)
        unload_model(target)

        _update_config(
            session_factory,
            model_id,
            download_status="ready",
            downloaded_bytes=downloaded,
            total_bytes=downloaded,
            download_error=None,
        )

    except LocalModelError as exc:
        partial.unlink(missing_ok=True)
        _update_config(
            session_factory,
            model_id,
            download_status="failed",
            download_error=str(exc),
        )
    except (httpx.HTTPError, OSError):
        logger.exception("Local model download failed for %s", model_id)
        partial.unlink(missing_ok=True)
        _update_config(
            session_factory,
            model_id,
            download_status="failed",
            download_error="The download failed. Check the URL and server storage.",
        )
    finally:
        with _registry_lock:
            _cancel_events.pop(model_id, None)


# ---------------------------------------------------------------------------
# Inference
# ---------------------------------------------------------------------------

_inference_lock = threading.Lock()
_loaded_models: dict[str, object] = {}


def unload_model(path: Path | None = None) -> None:
    """Release a cached model (all of them when ``path`` is omitted)."""
    with _inference_lock:
        if path is None:
            _loaded_models.clear()
        else:
            _loaded_models.pop(str(path), None)


def _load_model(path: Path):
    key = str(path)
    model = _loaded_models.get(key)

    if model is not None:
        return model

    try:
        from llama_cpp import Llama
    except ImportError as exc:
        raise LocalInferenceError(
            "Local inference needs llama-cpp-python. "
            "Run: pip install -r requirements-local-models.txt"
        ) from exc

    try:
        model = Llama(
            model_path=key,
            n_ctx=settings.local_model_context_size,
            n_threads=settings.local_model_threads,
            verbose=False,
        )
    except Exception as exc:  # llama.cpp raises generic errors for bad files
        logger.exception("Could not load local model %s", key)
        raise LocalInferenceError("The local model could not be loaded.") from exc

    # Keep one model in memory at a time to bound RAM use.
    _loaded_models.clear()
    _loaded_models[key] = model
    return model


def generate_local_response(
    *,
    model_path: Path,
    persona: str,
    language: str,
    message: str,
    conversation_history: list[dict[str, str]] | None = None,
) -> str:
    messages = build_chat_messages(
        persona=persona,
        language=language,
        message=message,
        conversation_history=conversation_history,
    )

    with _inference_lock:
        model = _load_model(model_path)

        try:
            result = model.create_chat_completion(
                messages=messages,
                temperature=0.7,
                max_tokens=800,
            )
        except Exception as exc:
            logger.exception("Local model inference failed")
            raise LocalInferenceError(
                "The local model failed to generate a response."
            ) from exc

    try:
        content = result["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError) as exc:
        raise LocalInferenceError("The local model returned an invalid reply.") from exc

    answer = extract_answer_text(content)

    if not answer:
        raise LocalInferenceError("The local model returned no usable text.")

    return answer
