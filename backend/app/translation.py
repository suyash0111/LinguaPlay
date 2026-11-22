from __future__ import annotations

import logging
from collections.abc import Callable
from dataclasses import dataclass
from hashlib import sha256
from json import dumps
from pathlib import Path
from threading import Lock
from typing import Protocol

from sqlalchemy import select
from sqlalchemy.dialects.sqlite import insert

from .database import Database
from .database.models import TranslationCache

logger = logging.getLogger(__name__)


class TranslationUnavailable(Exception):
    pass


@dataclass(frozen=True)
class TranslationModel:
    version: str
    translate: Callable[[list[str]], list[str]]


class TranslationProvider(Protocol):
    @property
    def name(self) -> str: ...

    def prepare(self, source: str, target: str) -> TranslationModel: ...


class ArgosTranslationProvider:
    name = "argos"

    def __init__(self, model_dir: Path) -> None:
        self.model_dirs = {
            ("de", "en"): model_dir,
            ("en", "de"): model_dir.parent / "translate-en_de-1_3",
        }
        self.inference: dict[tuple[str, str], Callable[[list[str]], list[str]]] = {}

    def prepare(self, source: str, target: str) -> TranslationModel:
        direction = (source, target)
        if direction not in self.model_dirs:
            raise TranslationUnavailable(
                "Local translation supports German and English in both directions."
            )
        return TranslationModel(
            f"{source}-{target}-1.3/1", lambda texts: self._translate(direction, texts)
        )

    def _translate(self, direction: tuple[str, str], texts: list[str]) -> list[str]:
        if direction not in self.inference:
            self.inference[direction] = self._load(self.model_dirs[direction])
        return self.inference[direction](texts)

    def _load(self, model_dir: Path) -> Callable[[list[str]], list[str]]:
        try:
            import ctranslate2
            import sentencepiece

            tokenizer = sentencepiece.SentencePieceProcessor(
                model_file=str(model_dir / "sentencepiece.model")
            )
            translator = ctranslate2.Translator(
                str(model_dir / "model"), device="cpu", intra_threads=2
            )
        except (ImportError, OSError, RuntimeError, ValueError) as error:
            logger.warning("Could not load the local Argos model: %s", error)
            raise TranslationUnavailable(
                "Run scripts/setup-translation.ps1 in LinguaPlay "
                "to install local translation."
            ) from error

        def translate(texts: list[str]) -> list[str]:
            try:
                tokens = tokenizer.encode(texts, out_type=str)
                spans = [
                    [cue[start : start + 150] for start in range(0, len(cue), 150)]
                    for cue in tokens
                ]
                results = iter(
                    translator.translate_batch(
                        [span for cue in spans for span in cue],
                        max_batch_size=32,
                        max_input_length=0,
                        max_decoding_length=256,
                    )
                )
                return [
                    " ".join(tokenizer.decode(next(results).hypotheses[0]) for _ in cue)
                    for cue in spans
                ]
            except (RuntimeError, ValueError) as error:
                logger.warning("The local Argos model failed during inference.")
                raise TranslationUnavailable("Local translation failed.") from error

        return translate


@dataclass(frozen=True)
class BatchTranslation:
    translations: list[str]
    provider: str
    model_version: str
    cache_hits: int


class TranslationService:
    def __init__(self, database: Database, provider: TranslationProvider) -> None:
        self.database = database
        self.provider = provider
        self.lock = Lock()

    def translate(self, source: str, target: str, texts: list[str]) -> BatchTranslation:
        with self.lock:
            model = self.provider.prepare(source, target)
            names = (self.provider.name, model.version, source, target)
            keys = [
                sha256(dumps((*names, text)).encode("utf-8")).hexdigest()
                for text in texts
            ]
            with self.database.session_factory() as session:
                lookup = select(
                    TranslationCache.key, TranslationCache.translation
                ).where(TranslationCache.key.in_(keys))
                cached = dict(session.execute(lookup).all())
            cache_hits = sum(key in cached for key in keys)
            missing = {
                key: text
                for key, text in zip(keys, texts, strict=True)
                if key not in cached
            }
            if missing:
                translated = model.translate(list(missing.values()))
                if len(translated) != len(missing) or any(
                    not translation.strip() for translation in translated
                ):
                    raise TranslationUnavailable(
                        "The model returned an incomplete translation."
                    )
                additions = dict(zip(missing, translated, strict=True))
                rows = [
                    {"key": key, "translation": value}
                    for key, value in additions.items()
                ]
                upsert = insert(TranslationCache).on_conflict_do_nothing(
                    index_elements=["key"]
                )
                with self.database.session_factory.begin() as session:
                    session.execute(upsert, rows)
                cached.update(additions)
            return BatchTranslation(
                [cached[key] for key in keys],
                self.provider.name,
                model.version,
                cache_hits,
            )
