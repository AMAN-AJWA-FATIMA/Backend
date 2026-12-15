import httpx


class AIProviderError(Exception):
    pass


def generate_ai_response(
    *,
    endpoint_url: str,
    api_key: str,
    model_name: str,
    persona: str,
    language: str,
    message: str,
) -> str:
    url = endpoint_url.rstrip("/")

    if not url.endswith("/chat/completions"):
        url += "/chat/completions"

    payload = {
        "model": model_name,
        "messages": [
            {
                "role": "system",
                "content": (
                    f"You are a student learning tutor. "
                    f"Your persona: {persona}\n"
                    f"Respond in {language}. "
                    "Explain concepts clearly and appropriately for a student. "
                    "Do not claim to have performed actions you have not performed."
                ),
            },
            {"role": "user", "content": message},
        ],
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

        answer = data["choices"][0]["message"]["content"]

        if not isinstance(answer, str) or not answer.strip():
            raise AIProviderError("The AI provider returned an empty response.")

        return answer.strip()

    except httpx.TimeoutException as exc:
        raise AIProviderError("The AI provider request timed out.") from exc
    except httpx.HTTPStatusError as exc:
        raise AIProviderError("The AI provider rejected the request.") from exc
    except httpx.HTTPError as exc:
        raise AIProviderError("Could not connect to the AI provider.") from exc
    except (KeyError, IndexError, TypeError, ValueError) as exc:
        raise AIProviderError("The AI provider returned an invalid response.") from exc
