import logging
from concurrent.futures import Future, ThreadPoolExecutor
from contextlib import suppress
from dataclasses import dataclass, field
from threading import Event, Lock
from typing import BinaryIO, Literal
from uuid import uuid4

from pydantic import BaseModel

from .transcription import (
    SpeechTrack,
    TranscriptionCancelled,
    TranscriptionFailed,
    TranscriptionOptions,
    TranscriptionProvider,
    TranscriptionUnavailable,
)

logger = logging.getLogger(__name__)
JobState = Literal[
    "queued", "transcribing", "cancelling", "complete", "failed", "cancelled"
]


class TranscriptionBusy(Exception):
    pass


class TranscriptionJob(BaseModel, frozen=True):
    id: str
    status: JobState = "queued"
    track: SpeechTrack | None = None
    error: str | None = None


@dataclass
class Job:
    result: TranscriptionJob
    cancel: Event = field(default_factory=Event)


class TranscriptionJobs:
    def __init__(self, provider: TranscriptionProvider) -> None:
        self.provider = provider
        self.executor = ThreadPoolExecutor(
            max_workers=1, thread_name_prefix="linguaplay-speech"
        )
        self.lock = Lock()
        self.jobs: dict[str, Job] = {}
        self.active: str | None = None
        self.preparation: Future[None] | None = None

    def warm_up(self) -> None:
        self.provider.check_available()
        with self.lock:
            previous = self.preparation
            if previous is None or (previous.done() and previous.exception()):
                self.preparation = self.executor.submit(self.provider.prepare)

    def reserve(self) -> str:
        self.provider.check_available()
        with self.lock:
            if self.active is not None:
                raise TranscriptionBusy("A local transcription is still running.")
            if len(self.jobs) >= 8:
                del self.jobs[next(iter(self.jobs))]
            job_id = uuid4().hex
            self.jobs[job_id] = Job(TranscriptionJob(id=job_id))
            self.active = job_id
            return job_id

    def discard_upload(self, job_id: str) -> None:
        with self.lock:
            if self.active == job_id:
                del self.jobs[job_id]
                self.active = None

    def start(
        self, job_id: str, media: BinaryIO, options: TranscriptionOptions
    ) -> TranscriptionJob:
        with self.lock:
            job = self.jobs[job_id]
            self.executor.submit(self._generate, job, media, options)
            return job.result

    def read(self, job_id: str) -> TranscriptionJob | None:
        with self.lock:
            job = self.jobs.get(job_id)
            return job.result if job else None

    def cancel(self, job_id: str) -> TranscriptionJob | None:
        with self.lock:
            job = self.jobs.get(job_id)
            if not job:
                return None
            if self.active == job_id:
                job.cancel.set()
                job.result = job.result.model_copy(update={"status": "cancelling"})
            return job.result

    def close(self) -> None:
        with self.lock:
            if self.active:
                self.jobs[self.active].cancel.set()
        self.executor.shutdown(wait=True)

    def _generate(
        self, job: Job, media: BinaryIO, options: TranscriptionOptions
    ) -> None:
        track = None
        error = None
        try:
            with self.lock:
                if job.cancel.is_set():
                    raise TranscriptionCancelled
                job.result = job.result.model_copy(update={"status": "transcribing"})
            track = self.provider.transcribe(media, job.cancel, options)
        except TranscriptionCancelled:
            job.cancel.set()
        except (TranscriptionFailed, TranscriptionUnavailable) as failure:
            error = str(failure)
        except Exception:
            logger.warning("Local transcription failed unexpectedly.", exc_info=True)
            error = "Speech recognition failed. Try a different local file."
        finally:
            with suppress(OSError):
                media.close()
            with self.lock:
                if job.cancel.is_set():
                    job.result = TranscriptionJob(id=job.result.id, status="cancelled")
                elif error:
                    job.result = TranscriptionJob(
                        id=job.result.id, status="failed", error=error
                    )
                else:
                    job.result = TranscriptionJob(
                        id=job.result.id, status="complete", track=track
                    )
                self.active = None
