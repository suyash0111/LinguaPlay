from __future__ import annotations

from datetime import datetime

from sqlalchemy import JSON, DateTime, Float, Integer, String, Text, func
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class Media(Base):
    __tablename__ = "media"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    platform: Mapped[str] = mapped_column(String(50), index=True)
    platform_media_id: Mapped[str | None] = mapped_column(String(255), index=True)
    title: Mapped[str | None] = mapped_column(String(500))
    duration: Mapped[float | None] = mapped_column(Float)
    source_language: Mapped[str | None] = mapped_column(String(50))
    last_position: Mapped[float] = mapped_column(Float, default=0.0)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    last_watched: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Setting(Base):
    __tablename__ = "settings"

    key: Mapped[str] = mapped_column(String(255), primary_key=True)
    value: Mapped[str] = mapped_column(Text)


class TranslationCache(Base):
    __tablename__ = "translation_cache"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    translation: Mapped[str] = mapped_column(Text)


class VocabularyOccurrence(Base):
    __tablename__ = "vocabulary_occurrences"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    occurrence_key: Mapped[str] = mapped_column(String(64), unique=True)
    word_key: Mapped[str] = mapped_column(String(128), index=True)
    surface: Mapped[str] = mapped_column(String(128))
    lemma: Mapped[str | None] = mapped_column(String(128))
    meanings: Mapped[list[str]] = mapped_column(JSON)
    meaning_source: Mapped[str | None] = mapped_column(String(16))
    sentence: Mapped[str] = mapped_column(Text)
    translation: Mapped[str | None] = mapped_column(Text)
    platform: Mapped[str] = mapped_column(String(50))
    media_id: Mapped[str | None] = mapped_column(String(255))
    video_title: Mapped[str] = mapped_column(String(500))
    video_url: Mapped[str] = mapped_column(Text)
    timestamp_ms: Mapped[int] = mapped_column(Integer)
    word_start: Mapped[int] = mapped_column(Integer)
    saved_at: Mapped[str] = mapped_column(String(32))

