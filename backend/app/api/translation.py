from typing import Annotated, Literal, Self

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, StringConstraints, model_validator

from ..translation import BatchTranslation, TranslationUnavailable
from .request import require_json

router = APIRouter(tags=["translation"], dependencies=[Depends(require_json)])

SubtitleText = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2048)
]


class LanguagePair(BaseModel):
    source: Literal["de", "en"] = "de"
    target: Literal["de", "en"] = "en"

    @model_validator(mode="after")
    def validate_direction(self) -> Self:
        if self.source == self.target:
            raise ValueError("Choose different source and target languages.")
        return self


class TranslateRequest(LanguagePair):
    text: SubtitleText


class BatchRequest(LanguagePair):
    texts: list[SubtitleText] = Field(min_length=1, max_length=32)


class TranslateResponse(BaseModel):
    translation: str
    provider: str
    model_version: str
    cached: bool


def translate_texts(
    request: Request, pair: LanguagePair, texts: list[str]
) -> BatchTranslation:
    try:
        return request.app.state.translation.translate(pair.source, pair.target, texts)
    except TranslationUnavailable as error:
        raise HTTPException(status_code=503, detail=str(error)) from error


@router.post("/translate", response_model=TranslateResponse)
def translate(payload: TranslateRequest, request: Request) -> TranslateResponse:
    result = translate_texts(request, payload, [payload.text])
    return TranslateResponse(
        translation=result.translations[0],
        provider=result.provider,
        model_version=result.model_version,
        cached=bool(result.cache_hits),
    )


@router.post("/translate/batch", response_model=BatchTranslation)
def translate_batch(payload: BatchRequest, request: Request) -> BatchTranslation:
    return translate_texts(request, payload, payload.texts)
