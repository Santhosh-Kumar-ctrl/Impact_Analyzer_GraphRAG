from threading import Event
from types import SimpleNamespace

import pytest

from streaming import stream_model_text


class FakeStreamingLLM:
    def __init__(self, chunks):
        self.chunks = chunks

    def stream(self, messages):
        return iter(SimpleNamespace(content=chunk) for chunk in self.chunks)


def test_stream_model_text_hides_think_tags_across_chunk_boundaries():
    llm = FakeStreamingLLM(
        ["<thi", "nk>private reasoning</think", ">The answer is ", "ready."]
    )
    deltas = []

    answer = stream_model_text(llm, [], deltas.append, Event())

    assert answer == "The answer is ready."
    assert "".join(deltas) == answer
    assert "private reasoning" not in "".join(deltas)


def test_stream_model_text_stops_when_cancelled():
    cancel_event = Event()
    llm = FakeStreamingLLM(["a" * 60, "remaining"])

    def cancel_after_first_delta(text):
        cancel_event.set()

    with pytest.raises(InterruptedError):
        stream_model_text(llm, [], cancel_after_first_delta, cancel_event)
