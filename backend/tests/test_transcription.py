from io import BytesIO
from pathlib import Path
from threading import Event
from time import monotonic, sleep
from types import SimpleNamespace
from typing import BinaryIO
from unittest.mock import Mock, patch

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.transcription import (
    FasterWhisperProvider,
    SpeechSegment,
    SpeechTrack,
    TranscriptionCancelled,
    TranscriptionOptions,
)

MEDIA_HEADERS = {"Content-Type": "application/octet-stream"}


class FixtureTranscriber:
    def __init__(self) -> None:
        self.started = Event()
        self.finish = Event()
        self.prepared = Event()
        self.options: TranscriptionOptions | None = None

    def check_available(self) -> None:
        pass

    def prepare(self) -> None:
        self.prepared.set()

    def transcribe(
        self, media: BinaryIO, cancelled: Event, options: TranscriptionOptions
    ) -> SpeechTrack:
        assert media.read() == b"local video fixture"
        self.options = options
        self.started.set()
        while not self.finish.wait(0.01):
            if cancelled.is_set():
                raise TranscriptionCancelled
        return SpeechTrack(
            language="de",
            segments=(SpeechSegment(start=0.3, end=1.25, text="Guten Morgen!"),),
        )


def test_upload_and_job_return_timed_speech_and_clean_up(tmp_path: Path) -> None:
    provider = FixtureTranscriber()
    with TestClient(
        create_app(settings(tmp_path), transcription_provider=provider)
    ) as client:
        job = client.post(
            "/transcription", headers=MEDIA_HEADERS, content=b"local video fixture"
        )
        assert job.status_code == 202, job.text
        path = f"/transcription/{job.json()['id']}"
        assert provider.started.wait(2)
        assert client.get(path).json()["status"] == "transcribing"
        assert (
            client.post(
                "/transcription", headers=MEDIA_HEADERS, content=b"another file"
            ).status_code
            == 409
        )
        provider.finish.set()
        assert wait_for_job(client, path, "complete")["track"] == {
            "language": "de",
            "segments": [{"start": 0.3, "end": 1.25, "text": "Guten Morgen!"}],
        }
        assert not list((tmp_path / "transcription").iterdir())


def test_audio_language_and_live_profile_reach_the_provider(tmp_path: Path) -> None:
    provider = FixtureTranscriber()
    provider.finish.set()
    with TestClient(
        create_app(settings(tmp_path), transcription_provider=provider)
    ) as client:
        assert client.post("/transcription/warm-up").status_code == 415
        assert client.post("/transcription/warm-up", json={}).status_code == 202
        assert provider.prepared.wait(2)
        for language in ("de", "en"):
            result = client.post(
                f"/transcription?live=true&language={language}",
                headers=MEDIA_HEADERS,
                content=b"local video fixture",
            )
            assert result.status_code == 202
            wait_for_job(client, f"/transcription/{result.json()['id']}", "complete")
            assert provider.options == TranscriptionOptions(
                language=language, live=True
            )
        invalid = client.post("/transcription?language=invalid", headers=MEDIA_HEADERS)
        assert invalid.status_code == 422


def test_quiet_live_speech_uses_aligned_word_boundaries(tmp_path: Path) -> None:
    np = pytest.importorskip("numpy")
    pytest.importorskip("faster_whisper")
    waveform = np.full(32000, 0.02, dtype=np.float32)
    segment = SimpleNamespace(
        start=0.0, end=2.0, text="Hallo. Danke.",
        words=[
            SimpleNamespace(word=" Hallo.", start=0.14, end=0.31),
            SimpleNamespace(word=" Danke.", start=1.19, end=1.52),
        ],
    )
    provider = FasterWhisperProvider(tmp_path)
    provider.model = Mock()
    provider.model.transcribe.return_value = ([segment], SimpleNamespace(language="de"))
    with patch("app.transcription.read_audio", return_value=(waveform, 0.1)):
        track = provider.transcribe(
            BytesIO(), Event(), TranscriptionOptions(language="de", live=True)
        )
    assert [cue.text for cue in track.segments] == ["Hallo.", "Danke."]
    assert [cue.start for cue in track.segments] == pytest.approx([0.24, 1.29])
    assert [cue.end for cue in track.segments] == pytest.approx([0.41, 1.62])
    args, kwargs = provider.model.transcribe.call_args
    assert max(args[0]) == pytest.approx(0.12)
    assert kwargs["language"] == "de"
    assert kwargs["word_timestamps"] and kwargs["vad_filter"]
    assert kwargs["temperature"] == 0.0


def test_cancel_drops_result_and_releases_temporary_file(tmp_path: Path) -> None:
    provider = FixtureTranscriber()
    with TestClient(
        create_app(settings(tmp_path), transcription_provider=provider)
    ) as client:
        response = client.post(
            "/transcription", headers=MEDIA_HEADERS, content=b"local video fixture"
        )
        path = f"/transcription/{response.json()['id']}"
        assert provider.started.wait(2)
        assert client.delete(path).json()["status"] == "cancelling"
        assert wait_for_job(client, path, "cancelled")["track"] is None
        assert not list((tmp_path / "transcription").iterdir())


def test_optional_setup_and_raw_local_file_contract(tmp_path: Path) -> None:
    with TestClient(create_app(settings(tmp_path))) as client:
        assert (
            client.post(
                "/transcription", json={"url": "https://example.com"}
            ).status_code
            == 415
        )
        assert (
            client.post(
                "/transcription", headers=MEDIA_HEADERS, content=b"local media"
            ).status_code
            == 503
        )
        assert client.get("/health").json()["status"] == "ok"
        assert client.post("/transcription/warm-up", json={}).status_code == 503

    provider = FixtureTranscriber()
    with TestClient(
        create_app(settings(tmp_path), transcription_provider=provider)
    ) as client:
        empty = client.post("/transcription", headers=MEDIA_HEADERS, content=b"")
        assert empty.status_code == 400
        oversized = client.post(
            "/transcription",
            headers={**MEDIA_HEADERS, "Content-Length": str(2 * 1024**3 + 1)},
            content=b"oversized header",
        )
        assert oversized.status_code == 413
        assert not list((tmp_path / "transcription").iterdir())


def wait_for_job(client: TestClient, path: str, expected: str) -> dict:
    deadline = monotonic() + 4
    while monotonic() < deadline:
        status = client.get(path).json()
        if status["status"] == expected:
            return status
        sleep(0.02)
    raise AssertionError(f"Expected {expected} for {path}")


def settings(root: Path) -> Settings:
    return Settings(
        root, root, f"sqlite:///{(root / 'transcription-test.db').as_posix()}"
    )
