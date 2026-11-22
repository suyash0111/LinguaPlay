from pathlib import Path

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


def test_health_reports_backend_and_database_ready(tmp_path: Path) -> None:
    database_path = tmp_path / "linguaplay-test.db"
    settings = Settings(
        project_root=tmp_path,
        data_dir=tmp_path,
        database_url=f"sqlite:///{database_path.as_posix()}",
    )

    with TestClient(create_app(settings)) as client:
        response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "version": "0.1.0",
        "database": {"status": "ready"},
    }
    assert database_path.exists()

