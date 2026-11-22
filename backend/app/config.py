from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


def _project_root() -> Path:
    configured_root = os.getenv("LINGUAPLAY_PROJECT_ROOT")
    if configured_root:
        return Path(configured_root).expanduser().resolve()
    return Path(__file__).resolve().parents[2]


def _sqlite_url(database_path: Path) -> str:
    return f"sqlite:///{database_path.resolve().as_posix()}"


@dataclass(frozen=True, slots=True)
class Settings:
    project_root: Path
    data_dir: Path
    database_url: str
    host: str = "127.0.0.1"
    port: int = 8765
    app_name: str = "LinguaPlay Local Backend"
    app_version: str = "0.1.0"


def load_settings() -> Settings:
    project_root = _project_root()
    data_dir = Path(
        os.getenv("LINGUAPLAY_DATA_DIR", str(project_root / "data"))
    ).expanduser().resolve()
    database_url = os.getenv(
        "LINGUAPLAY_DATABASE_URL",
        _sqlite_url(data_dir / "linguaplay.db"),
    )

    return Settings(
        project_root=project_root,
        data_dir=data_dir,
        database_url=database_url,
        host=os.getenv("LINGUAPLAY_HOST", "127.0.0.1"),
        port=int(os.getenv("LINGUAPLAY_PORT", "8765")),
    )

