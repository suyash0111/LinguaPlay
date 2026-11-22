from typing import Annotated, Self

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field, StringConstraints, model_validator
from sqlalchemy import select
from sqlalchemy.dialects.sqlite import insert

from ..database.models import Setting, VocabularyOccurrence
from .request import require_json

router = APIRouter(tags=["learning playback"])
SHORTCUTS_KEY = "playback.shortcuts"
Key = Annotated[str, StringConstraints(pattern=r"^(?:[a-z0-9]|Space)$")] | None


class ShortcutSettings(BaseModel):
    previous: Key
    replay: Key
    next: Key
    togglePlay: Key
    slow: Key
    normal: Key
    fast: Key

    @model_validator(mode="after")
    def unique_keys(self) -> Self:
        assigned = [key for key in self.model_dump().values() if key is not None]
        if len(assigned) != len(set(assigned)):
            raise ValueError("Assign a different key to each shortcut.")
        return self


class CueCheck(BaseModel):
    text: str = Field(min_length=1, max_length=2048)


class CueVocabularyStatus(BaseModel):
    unknown: bool | None


@router.post(
    "/vocabulary/check-cue",
    response_model=CueVocabularyStatus,
    dependencies=[Depends(require_json)],
)
def check_cue(payload: CueCheck, request: Request) -> CueVocabularyStatus:
    forms = request.app.state.german.word_forms(payload.text)
    if forms is None:
        return CueVocabularyStatus(unknown=None)
    keys = {form for pair in forms for form in pair}
    with request.app.state.database.session_factory() as db:
        known = set(
            db.scalars(
                select(VocabularyOccurrence.word_key).where(
                    VocabularyOccurrence.word_key.in_(keys)
                )
            )
        )
    return CueVocabularyStatus(
        unknown=any(
            surface not in known and lemma not in known for surface, lemma in forms
        )
    )


@router.get("/settings/playback-shortcuts", response_model=ShortcutSettings | None)
def get_shortcuts(request: Request) -> ShortcutSettings | None:
    with request.app.state.database.session_factory() as db:
        settings = db.get(Setting, SHORTCUTS_KEY)
        return (
            ShortcutSettings.model_validate_json(settings.value) if settings else None
        )


@router.put(
    "/settings/playback-shortcuts",
    response_model=ShortcutSettings,
    dependencies=[Depends(require_json)],
)
def save_shortcuts(payload: ShortcutSettings, request: Request) -> ShortcutSettings:
    value = payload.model_dump_json()
    with request.app.state.database.session_factory.begin() as db:
        add = insert(Setting).values(key=SHORTCUTS_KEY, value=value)
        db.execute(
            add.on_conflict_do_update(
                index_elements=[Setting.key], set_={"value": value}
            )
        )
    return payload
