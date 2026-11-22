from __future__ import annotations

import logging
from importlib.util import find_spec
from math import isfinite
from pathlib import Path
from threading import Event
from typing import TYPE_CHECKING, BinaryIO, Protocol

from pydantic import BaseModel

if TYPE_CHECKING:
    import numpy as np
    from faster_whisper import WhisperModel

logger = logging.getLogger(__name__)
SAMPLE_RATE = 16_000
MAX_MEDIA_SECONDS = 2 * 60 * 60


class TranscriptionUnavailable(Exception):
    pass


class TranscriptionFailed(Exception):
    pass


class TranscriptionCancelled(Exception):
    pass


class SpeechSegment(BaseModel, frozen=True):
    start: float
    end: float
    text: str


class SpeechTrack(BaseModel, frozen=True):
    language: str
    segments: tuple[SpeechSegment, ...]


class TranscriptionProvider(Protocol):
    def check_available(self) -> None: ...

    def transcribe(self, media: BinaryIO, cancelled: Event) -> SpeechTrack: ...


class FasterWhisperProvider:
    def __init__(self, model_dir: Path) -> None:
        self.model_dir = model_dir
        self.model: WhisperModel | None = None

    def check_available(self) -> None:
        files = ("model.bin", "config.json", "tokenizer.json", "vocabulary.txt")
        if find_spec("faster_whisper") is None or any(
            not (self.model_dir / name).is_file() for name in files
        ):
            raise TranscriptionUnavailable(
                "Run scripts/setup-transcription.ps1 to install "
                "local speech recognition."
            )

    def transcribe(self, media: BinaryIO, cancelled: Event) -> SpeechTrack:
        from faster_whisper import WhisperModel

        waveform, offset = read_audio(media, cancelled)
        if cancelled.is_set():
            raise TranscriptionCancelled

        if self.model is None:
            try:
                self.model = WhisperModel(
                    str(self.model_dir),
                    device="cpu",
                    compute_type="int8",
                    cpu_threads=4,
                    local_files_only=True,
                )
            except (OSError, RuntimeError, ValueError) as error:
                logger.warning("The installed speech model could not be loaded.")
                raise TranscriptionUnavailable(
                    "Run scripts/setup-transcription.ps1 to repair "
                    "the local speech model."
                ) from error

        if cancelled.is_set():
            raise TranscriptionCancelled
        segments, info = self.model.transcribe(waveform, beam_size=3, vad_filter=True)
        cues: list[SpeechSegment] = []
        audio_end = len(waveform) / SAMPLE_RATE
        for segment in segments:
            if cancelled.is_set():
                raise TranscriptionCancelled
            text = segment.text.strip()
            start = max(0.0, segment.start)
            end = min(audio_end, segment.end)
            if text and isfinite(start) and isfinite(end) and start < end:
                cues.append(
                    SpeechSegment(start=start + offset, end=end + offset, text=text)
                )

        if not cues:
            raise TranscriptionFailed("No speech was detected in this file.")
        return SpeechTrack(language=info.language, segments=tuple(cues))


def read_audio(media: BinaryIO, cancelled: Event) -> tuple[np.ndarray, float]:
    import av
    import numpy as np

    pcm = bytearray()
    max_bytes = MAX_MEDIA_SECONDS * SAMPLE_RATE * 2
    resampler = av.AudioResampler(format="s16", layout="mono", rate=SAMPLE_RATE)
    offset: float | None = None

    def resample(frame: av.AudioFrame | None) -> None:
        for output in resampler.resample(frame):
            if len(pcm) + output.samples * 2 > max_bytes:
                raise TranscriptionFailed("Choose a file no longer than two hours.")
            pcm.extend(output.to_ndarray().tobytes())

    try:
        with av.open(media) as container:
            if not container.streams.audio:
                raise TranscriptionFailed("This file has no audio track.")
            if (container.duration or 0) / av.time_base > MAX_MEDIA_SECONDS:
                raise TranscriptionFailed("Choose a file no longer than two hours.")
            media_start = (container.start_time or 0) / av.time_base
            for frame in container.decode(container.streams.audio[0]):
                if cancelled.is_set():
                    raise TranscriptionCancelled
                if offset is None:
                    offset = max(0.0, frame.time - media_start) if frame.time else 0.0
                frame.pts = None
                resample(frame)
            resample(None)
    except (av.FFmpegError, OSError, ValueError) as error:
        raise TranscriptionFailed(
            "Could not read audio from this media file."
        ) from error

    if not pcm:
        raise TranscriptionFailed("This file has no decodable audio.")
    waveform = np.frombuffer(pcm, dtype=np.int16).astype(np.float32)
    waveform /= 32768.0
    return waveform, offset or 0.0
