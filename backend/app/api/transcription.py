from pathlib import Path
from tempfile import TemporaryFile
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request

from ..transcription import TranscriptionOptions, TranscriptionUnavailable
from ..transcription_jobs import TranscriptionBusy, TranscriptionJob, TranscriptionJobs
from .request import require_json

router = APIRouter(prefix="/transcription", tags=["transcription"])
MAX_LOCAL_FILE_BYTES = 2 * 1024**3


@router.post("/warm-up", status_code=202, dependencies=[Depends(require_json)])
def warm_up_transcription(request: Request) -> None:
    try:
        request.app.state.transcription.warm_up()
    except TranscriptionUnavailable as error:
        raise HTTPException(status_code=503, detail=str(error)) from error


@router.post("", response_model=TranscriptionJob, status_code=202)
async def start_transcription(
    request: Request, language: Literal["de", "en"] | None = None, live: bool = False
) -> TranscriptionJob:
    content_type = request.headers.get("content-type", "").lower().strip()
    if content_type != "application/octet-stream":
        raise HTTPException(
            status_code=415, detail="Send the bytes of a local media file."
        )
    length = request.headers.get("content-length", "")
    if length.isdigit() and int(length) > MAX_LOCAL_FILE_BYTES:
        raise HTTPException(
            status_code=413, detail="Choose a file no larger than 2 GiB."
        )

    jobs: TranscriptionJobs = request.app.state.transcription
    try:
        job_id = jobs.reserve()
    except TranscriptionUnavailable as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    except TranscriptionBusy as error:
        raise HTTPException(status_code=409, detail=str(error)) from error

    media = None
    started = False
    try:
        directory: Path = request.app.state.settings.data_dir / "transcription"
        directory.mkdir(exist_ok=True)
        media = TemporaryFile(mode="w+b", dir=directory)
        received = 0
        async for chunk in request.stream():
            received += len(chunk)
            if received > MAX_LOCAL_FILE_BYTES:
                raise HTTPException(
                    status_code=413, detail="Choose a file no larger than 2 GiB."
                )
            media.write(chunk)
        if not received:
            raise HTTPException(
                status_code=400, detail="The selected media file is empty."
            )
        media.seek(0)
        job = jobs.start(
            job_id, media, TranscriptionOptions(language=language, live=live)
        )
        started = True
        return job
    finally:
        if not started:
            try:
                if media:
                    media.close()
            finally:
                jobs.discard_upload(job_id)


@router.get("/{job_id}", response_model=TranscriptionJob)
def get_transcription(job_id: str, request: Request) -> TranscriptionJob:
    job = request.app.state.transcription.read(job_id)
    if job is None:
        raise HTTPException(
            status_code=404, detail="This transcription job is no longer available."
        )
    return job


@router.delete("/{job_id}", response_model=TranscriptionJob)
def cancel_transcription(job_id: str, request: Request) -> TranscriptionJob:
    job = request.app.state.transcription.cancel(job_id)
    if job is None:
        raise HTTPException(
            status_code=404, detail="This transcription job is no longer available."
        )
    return job
