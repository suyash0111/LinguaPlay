from typing import Self

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field, model_validator

from ..words import WordLookupResult
from .request import require_json

router = APIRouter(
    prefix="/dictionary", tags=["dictionary"], dependencies=[Depends(require_json)]
)


class LookupRequest(BaseModel):
    text: str = Field(min_length=1, max_length=2048)
    start: int = Field(ge=0, strict=True)
    end: int = Field(ge=1, strict=True)

    @model_validator(mode="after")
    def validate_selection(self) -> Self:
        word = self.text[self.start : self.end]
        if not (0 < self.end - self.start <= 128 and self.end <= len(self.text)):
            raise ValueError("Select one word within the subtitle text.")
        if any(character.isspace() for character in word) or not any(
            character.isalpha() for character in word
        ):
            raise ValueError("Select a word containing letters.")
        return self


@router.post("/lookup", response_model=WordLookupResult)
def lookup(payload: LookupRequest, request: Request) -> WordLookupResult:
    return request.app.state.words.lookup(payload.text, payload.start, payload.end)
