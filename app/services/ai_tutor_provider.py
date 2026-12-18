import logging

import httpx

logger = logging.getLogger(__name__)


class AIProviderError(Exception):
    pass


EMOTION_INSTRUCTION = (
    "Begin every reply with exactly one expression tag, chosen from "
    "[[emotion:smile]], [[emotion:worry]], [[emotion:angry]], "
    "[[emotion:thinking]] or [[emotion:listening]]. "
    "Use smile when encouraging or praising, worry when the student seems "
    "stuck or discouraged, thinking when working through a hard idea, "
    "listening when you ask the student a question, and angry only to "
    "firmly but kindly discourage cheating or rude language. "
    "Never mention or explain the tag."
)


def build_chat_messages(
    *,
    persona: str,
    language: str,
    message: str,
    conversation_history: list[dict[str, str]] | None = None,
) -> list[dict[str, str]]:
    """Chat messages shared by external APIs and local models."""
    if language == "Urdu":
        language_instruction = (
            "You MUST reply entirely in natural Urdu using Urdu script "
            "(اردو رسم الخط). Do not reply in English or Roman Urdu. "
            "Keep technical terms in English only when necessary, and "
            "explain them in Urdu. Continue using Urdu script throughout."
        )
    else:
        language_instruction = (
            "Reply in clear, natural English. Use language appropriate for a student."
        )

    return [
        {
            "role": "system",
            "content": (
                "You are a student learning tutor. "
                f"Your persona: {persona}\n"
                f"{language_instruction}\n"
                "Explain concepts clearly and appropriately for a student. "
                "Do not claim to have performed actions you have not performed.\n"
                f"{EMOTION_INSTRUCTION}"
            ),
        },
        *(conversation_history or []),
        {"role": "user", "content": message},
    ]


def extract_answer_text(content) -> str:
    """Normalise string or content-part replies into plain text."""
    if isinstance(content, str):
        return content.strip()

    if isinstance(content, list):
        text_parts = [
            part.get("text", "")
            for part in content
            if isinstance(part, dict) and isinstance(part.get("text"), str)
        ]
        return "\n".join(part for part in text_parts if part.strip()).strip()

    return ""


def generate_ai_response(
    *,
    endpoint_url: str,
    api_key: str,
    model_name: str,
    persona: str,
    language: str,
    message: str,
    conversation_history: list[dict[str, str]] | None = None,
) -> str:
    url = endpoint_url.rstrip("/")

    if not url.endswith("/chat/completions"):
        url += "/chat/completions"

    payload = {
        "model": model_name,
        "messages": build_chat_messages(
            persona=persona,
            language=language,
            message=message,
            conversation_history=conversation_history,
        ),
        "temperature": 0.7,
        "max_tokens": 1000,
    }

    try:
        response = httpx.post(
            url,
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json=payload,
            timeout=30.0,
        )
        response.raise_for_status()
        data = response.json()

        choices = data.get("choices") if isinstance(data, dict) else None

        if not isinstance(choices, list) or not choices:
            logger.warning(
                "AI provider returned no choices. Requested model: %s; "
                "response model: %s",
                model_name,
                data.get("model") if isinstance(data, dict) else None,
            )
            raise AIProviderError("The AI provider returned no response choices.")

        choice = choices[0]
        response_message = choice.get("message", {}) if isinstance(choice, dict) else {}

        if not isinstance(response_message, dict):
            response_message = {}

        content = response_message.get("content")
        answer = extract_answer_text(content)

        if not answer:
            logger.warning(
                "AI provider returned no usable text. "
                "Requested model: %s; response model: %s; "
                "finish reason: %s; content type: %s; "
                "message fields: %s; refusal present: %s; "
                "reasoning present: %s",
                model_name,
                data.get("model"),
                choice.get("finish_reason"),
                type(content).__name__,
                list(response_message.keys()),
                bool(response_message.get("refusal")),
                bool(response_message.get("reasoning")),
            )
            raise AIProviderError(
                "The AI provider returned no usable text. Please try again."
            )

        return answer

    except AIProviderError:
        raise
    except httpx.TimeoutException as exc:
        raise AIProviderError("The AI provider request timed out.") from exc
    except httpx.HTTPStatusError as exc:
        raise AIProviderError("The AI provider rejected the request.") from exc
    except httpx.HTTPError as exc:
        raise AIProviderError("Could not connect to the AI provider.") from exc
    except (KeyError, IndexError, TypeError, ValueError) as exc:
        raise AIProviderError("The AI provider returned an invalid response.") from exc
