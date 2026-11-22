from __future__ import annotations

import logging
import sqlite3
from contextlib import closing
from dataclasses import dataclass
from pathlib import Path
from threading import Lock
from typing import TYPE_CHECKING, Literal, Protocol
from unicodedata import normalize

from .translation import TranslationService, TranslationUnavailable

if TYPE_CHECKING:
    from spacy.tokens import Doc

logger = logging.getLogger(__name__)
FREEDICT_PARTS_OF_SPEECH = {
    "ADJ": "adj",
    "ADV": "adv",
    "AUX": "v",
    "NOUN": "n",
    "PRON": "pron",
    "VERB": "v",
}


def dictionary_key(word: str) -> str:
    return normalize("NFC", word).lower()


@dataclass(frozen=True)
class WordAnalysis:
    lemma: str
    part_of_speech: str | None
    morphology: dict[str, str]


class LanguageProcessor(Protocol):
    def analyze(self, text: str, start: int, end: int) -> WordAnalysis | None: ...


class DictionaryProvider(Protocol):
    def meanings(self, word: str, part_of_speech: str | None) -> list[str]: ...


class GermanProcessor:
    def __init__(self) -> None:
        self.pipeline = None
        self.load_attempted = False
        self.lock = Lock()

    def analyze(self, text: str, start: int, end: int) -> WordAnalysis | None:
        with self.lock:
            document = self._parse(text)
            if document is None:
                return None

            for token in document:
                if token.idx == start and token.idx + len(token.text) == end:
                    return WordAnalysis(
                        token.lemma_ or token.text,
                        token.pos_ or None,
                        token.morph.to_dict(),
                    )
        return None

    def word_forms(self, text: str) -> list[tuple[str, str]] | None:
        with self.lock:
            document = self._parse(text)
            if document is None:
                return None
            return [
                (dictionary_key(token.text), dictionary_key(token.lemma_ or token.text))
                for token in document
                if any(character.isalpha() for character in token.text)
            ]

    def _parse(self, text: str) -> Doc | None:
        if not self.load_attempted:
            self.load_attempted = True
            try:
                import spacy

                self.pipeline = spacy.load("de_core_news_sm", exclude=["ner"])
            except (ImportError, OSError, RuntimeError, ValueError):
                logger.warning("The optional German grammar model is unavailable.")
        return self.pipeline(text) if self.pipeline is not None else None


class FreeDictProvider:
    def __init__(self, path: Path) -> None:
        self.path = path

    def meanings(self, word: str, part_of_speech: str | None) -> list[str]:
        if not self.path.is_file():
            return []
        try:
            with closing(
                sqlite3.connect(f"{self.path.as_uri()}?mode=ro", uri=True)
            ) as db:
                dictionary_pos = FREEDICT_PARTS_OF_SPEECH.get(part_of_speech or "")
                return [
                    meaning
                    for (meaning,) in db.execute(
                        """
                        WITH matches AS (
                          SELECT meaning,
                            CASE WHEN part_of_speech = ? THEN 0 ELSE 2 END +
                            CASE WHEN headword = ? THEN 0 ELSE 1 END AS rank,
                            rowid AS entry_id
                          FROM entries WHERE word = ?
                        )
                        SELECT meaning FROM matches
                        WHERE rank = (SELECT MIN(rank) FROM matches)
                        GROUP BY meaning ORDER BY length(meaning), MIN(entry_id) LIMIT 6
                        """,
                        (dictionary_pos, normalize("NFC", word), dictionary_key(word)),
                    )
                ]
        except sqlite3.DatabaseError:
            logger.warning("The local FreeDict index could not be opened.")
            return []


@dataclass(frozen=True)
class WordLookupResult:
    surface: str
    lemma: str | None
    part_of_speech: str | None
    morphology: dict[str, str]
    meanings: list[str]
    meaning_source: Literal["freedict", "machine"] | None


class WordLookup:
    def __init__(
        self,
        processor: LanguageProcessor,
        dictionary: DictionaryProvider,
        translation: TranslationService,
    ) -> None:
        self.processor = processor
        self.dictionary = dictionary
        self.translation = translation

    def lookup(self, text: str, start: int, end: int) -> WordLookupResult:
        surface = text[start:end]
        analysis = self.processor.analyze(text, start, end)
        lemma = analysis.lemma if analysis else None
        part_of_speech = analysis.part_of_speech if analysis else None
        meanings = self.dictionary.meanings(lemma or surface, part_of_speech)
        if not meanings and lemma and lemma != surface:
            meanings = self.dictionary.meanings(surface, part_of_speech)
        source: Literal["freedict", "machine"] | None = "freedict" if meanings else None
        if not meanings:
            try:
                meanings = self.translation.translate(
                    "de", "en", [lemma or surface]
                ).translations
                source = "machine"
            except TranslationUnavailable:
                pass
        return WordLookupResult(
            surface,
            lemma,
            part_of_speech,
            analysis.morphology if analysis else {},
            meanings,
            source,
        )
