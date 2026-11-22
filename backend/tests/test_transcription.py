from pathlib import Path
from threading import Event
from time import monotonic, sleep
from typing import BinaryIO

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.transcription import (
    SpeechSegment,
    SpeechTrack,
    TranscriptionCancelled,
)

MEDIA_HEADERS = {"Content-Type": "application/octet-stream"}


class FixtureTranscriber:
    def __init__(self) -> None:
        self.started = Event()
        self.finish = Event()

    def check_available(self) -> None:
        pass

    def transcribe(self, media: BinaryIO, cancelled: Event) -> SpeechTrack:
        assert media.read() == b"local video fixture"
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
