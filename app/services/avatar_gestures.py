"""Build the gesture payloads that clients use to animate a tutor avatar."""

from collections.abc import Callable

from app.models.ai_tutor import Avatar
from app.schemas.ai_tutor import GESTURE_NAMES


def gesture_image_key(avatar: Avatar, gesture: str) -> str | None:
    """Storage key of the image for a gesture.

    A gesture-specific upload wins; otherwise the avatar's base image is used.
    ``None`` tells the client to draw the built-in expressive face.
    """
    gesture_keys = avatar.gesture_asset_keys or {}
    return gesture_keys.get(gesture) or avatar.asset_storage_key


def build_gesture_payload(
    avatar: Avatar,
    gesture: str,
    sign_url: Callable[[str], str],
) -> dict:
    if gesture not in GESTURE_NAMES:
        raise ValueError("Unsupported gesture name.")

    key = gesture_image_key(avatar, gesture)

    return {
        "name": gesture,
        "identifier": (avatar.gestures or {}).get(gesture, ""),
        "image_url": sign_url(key) if key else None,
    }
