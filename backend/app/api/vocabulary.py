from datetime import UTC, datetime
from hashlib import sha256
from json import dumps
from typing import Annotated, Literal, Self
from unicodedata import normalize

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    HttpUrl,
    StringConstraints,
    field_validator,
    model_validator,
)
from sqlalchemy import func, select
from sqlalchemy.dialects.sqlite import insert

from ..database.models import VocabularyOccurrence
from .request import require_json

router = APIRouter(prefix="/vocabulary", tags=["vocabulary"])

Meaning = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2048)
]


class SaveVocabulary(BaseModel):
    surface: str = Field(min_length=1, max_length=128)
    lemma: str | None = Field(default=None, min_length=1, max_length=128)
    meanings: list[Meaning] = Field(default_factory=list, max_length=6)
    meaning_source: Literal["freedict", "machine"] | None = None
    sentence: str = Field(min_length=1, max_length=2048)
    translation: str | None = Field(default=None, max_length=8192)
    platform: str = Field(min_length=1, max_length=50)
    media_id: str | None = Field(default=None, min_length=1, max_length=255)
    video_title: str = Field(max_length=500)
    video_url: HttpUrl | None
    timestamp_ms: int = Field(ge=0, le=2**53 - 1, strict=True)
    word_start: int = Field(ge=0, strict=True)

    @model_validator(mode="after")
    def validate_context(self) -> Self:
        if (
            self.sentence[self.word_start : self.word_start + len(self.surface)]
            != self.surface
        ):
            raise ValueError(
                "The selected word must match its position in the subtitle."
            )
        if self.video_url is None and self.media_id is None:
            raise ValueError("Provide a video URL or a media identifier.")
        if self.video_url and (self.video_url.username or self.video_url.password):
            raise ValueError("Use a video URL without credentials.")
        return self


class SavedVocabulary(SaveVocabulary):
    model_config = ConfigDict(from_attributes=True)

    id: int
    saved_at: datetime

    @field_validator("video_url", mode="before")
    @classmethod
    def read_stored_url(cls, value: object) -> object:
        return None if value == "" else value


class VocabularyItem(SavedVocabulary):
    seen_count: int


class VocabularyPage(BaseModel):
    entries: list[VocabularyItem]
    next_before_id: int | None


@router.post("", response_model=SavedVocabulary, dependencies=[Depends(require_json)])
def save_vocabulary(payload: SaveVocabulary, request: Request) -> SavedVocabulary:
    platform_key = payload.platform.lower()
    key_parts = (
        platform_key,
        payload.media_id or str(payload.video_url),
        payload.timestamp_ms,
        payload.sentence,
        payload.word_start,
        payload.surface,
    )
    occurrence_key = sha256(dumps(key_parts).encode()).hexdigest()
    word_key = normalize("NFC", payload.lemma or payload.surface).lower()
    values = payload.model_dump(mode="json")
    # Use the existing non-null SQLite column for entries without a link.
    values["video_url"] = values["video_url"] or ""
    with request.app.state.database.session_factory.begin() as db:
        add = insert(VocabularyOccurrence).values(
            **values,
            occurrence_key=occurrence_key,
            word_key=word_key,
            saved_at=datetime.now(UTC).isoformat(timespec="seconds"),
        )
        db.execute(
            add.on_conflict_do_update(
                index_elements=[VocabularyOccurrence.occurrence_key],
                set_={
                    "translation": func.coalesce(
                        VocabularyOccurrence.translation, add.excluded.translation
                    )
                },
            )
        )
        entry = db.scalar(
            select(VocabularyOccurrence).where(
                VocabularyOccurrence.occurrence_key == occurrence_key
            )
        )
        return SavedVocabulary.model_validate(entry)


@router.get("", response_model=VocabularyPage)
def list_vocabulary(
    request: Request,
    before_id: Annotated[int | None, Query(ge=1)] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 25,
) -> VocabularyPage:
    grouped = (
        select(
            func.max(VocabularyOccurrence.id).label("latest_id"),
            func.count().label("seen_count"),
        )
        .group_by(VocabularyOccurrence.word_key)
        .subquery()
    )
    page = (
        select(VocabularyOccurrence, grouped.c.seen_count)
        .join(grouped, VocabularyOccurrence.id == grouped.c.latest_id)
        .order_by(VocabularyOccurrence.id.desc())
        .limit(limit + 1)
    )
    if before_id is not None:
        page = page.where(VocabularyOccurrence.id < before_id)
    with request.app.state.database.session_factory() as db:
        rows = db.execute(page).all()
        items = [
            VocabularyItem(
                **SavedVocabulary.model_validate(entry).model_dump(), seen_count=count
            )
            for entry, count in rows[:limit]
        ]
    return VocabularyPage(
        entries=items,
        next_before_id=items[-1].id if len(rows) > limit else None,
    )


@router.get("/{entry_id}/contexts", response_model=list[SavedVocabulary])
def list_contexts(
    entry_id: int,
    request: Request,
    before_id: Annotated[int | None, Query(ge=1)] = None,
) -> list[SavedVocabulary]:
    with request.app.state.database.session_factory() as db:
        entry = db.get(VocabularyOccurrence, entry_id)
        if entry is None:
            raise HTTPException(status_code=404, detail="Saved word not found.")
        query = (
            select(VocabularyOccurrence)
            .where(VocabularyOccurrence.word_key == entry.word_key)
            .order_by(VocabularyOccurrence.id.desc())
            .limit(25)
        )
        if before_id is not None:
            query = query.where(VocabularyOccurrence.id < before_id)
        return [SavedVocabulary.model_validate(item) for item in db.scalars(query)]
