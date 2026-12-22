from collections.abc import Callable, Sequence
from threading import Event
from typing import Any


_OPEN_THINK_TAG = "<think>"
_CLOSE_THINK_TAG = "</think>"


def _content_text(content: Any) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "".join(
            item.get("text", "") if isinstance(item, dict) else str(item)
            for item in content
        )
    return str(content)


def stream_model_text(
    llm: Any,
    messages: Sequence[Any],
    on_token: Callable[[str], None],
    cancel_event: Event,
) -> str:
    output: list[str] = []
    pending = ""
    visible_buffer = ""
    inside_think_tag = False
    markers = (_OPEN_THINK_TAG, _CLOSE_THINK_TAG)

    def emit_visible(text: str) -> None:
        nonlocal visible_buffer
        output.append(text)
        visible_buffer += text
        if len(visible_buffer) >= 48:
            on_token(visible_buffer)
            visible_buffer = ""

    def consume(character: str) -> None:
        nonlocal pending, inside_think_tag
        pending += character
        while pending:
            if pending.startswith(_OPEN_THINK_TAG):
                inside_think_tag = True
                pending = pending[len(_OPEN_THINK_TAG) :]
                continue
            if pending.startswith(_CLOSE_THINK_TAG):
                inside_think_tag = False
                pending = pending[len(_CLOSE_THINK_TAG) :]
                continue
            if any(marker.startswith(pending) for marker in markers):
                return

            first_character = pending[0]
            pending = pending[1:]
            if not inside_think_tag:
                emit_visible(first_character)

    for chunk in llm.stream(messages):
        if cancel_event.is_set():
            raise InterruptedError("The client cancelled the response.")
        for character in _content_text(chunk.content):
            consume(character)

    if not inside_think_tag:
        for character in pending:
            emit_visible(character)
    if cancel_event.is_set():
        raise InterruptedError("The client cancelled the response.")
    if visible_buffer:
        on_token(visible_buffer)

    return "".join(output).strip()
