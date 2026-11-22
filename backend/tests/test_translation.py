from pathlib import Path
from socket import socket

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.translation import ArgosTranslationProvider, TranslationModel


class FakeProvider:
    name = "test"

    def __init__(self, version: str = "1") -> None:
        self.version = version
        self.calls: list[list[str]] = []

    def prepare(self, source: str, target: str) -> TranslationModel:
        assert (source, target) == ("de", "en")
        return TranslationModel(self.version, self.translate)

    def translate(self, texts: list[str]) -> list[str]:
        self.calls.append(texts)
        return [f"English {text}" for text in texts]


def test_batches_deduplicate_and_cache_across_restarts(tmp_path: Path) -> None:
    settings = make_settings(tmp_path)
    provider = FakeProvider()
    with TestClient(create_app(settings, provider)) as client:
        response = client.post("/translate/batch", json={"texts": ["A", "B", " A "]})
        assert response.status_code == 200
        assert response.json() == {
            "translations": ["English A", "English B", "English A"],
            "provider": "test",
            "model_version": "1",
            "cache_hits": 0,
        }
        assert provider.calls == [["A", "B"]]

    with TestClient(create_app(settings, FakeProvider())) as client:
        assert client.post("/translate", json={"text": "A"}).json() == {
            "translation": "English A",
            "provider": "test",
            "model_version": "1",
            "cached": True,
        }
        cached = client.post("/translate/batch", json={"texts": ["B", "A", "B"]})
        assert cached.json()["cache_hits"] == 3

    updated = FakeProvider("2")
    with TestClient(create_app(settings, updated)) as client:
        assert not client.post("/translate", json={"text": "A"}).json()["cached"]
        assert updated.calls == [["A"]]


@pytest.mark.parametrize(
    "payload",
    [
        {"texts": []},
        {"texts": ["A"] * 33},
        {"texts": [" "]},
        {"texts": ["A" * 2049]},
        {"texts": ["A"], "source": "fr"},
        {"texts": ["A"], "source": "en", "target": "en"},
    ],
)
def test_rejects_invalid_batches(tmp_path: Path, payload: dict) -> None:
    provider = FakeProvider()
    with TestClient(create_app(make_settings(tmp_path), provider)) as client:
        assert client.post("/translate/batch", json=payload).status_code == 422
    assert not provider.calls


def test_missing_model_preserves_backend_health(tmp_path: Path) -> None:
    with TestClient(create_app(make_settings(tmp_path))) as client:
        response = client.post("/translate", json={"text": "Guten Abend!"})
        assert response.status_code == 503
        assert "setup-translation.ps1" in response.json()["detail"]
        assert client.get("/health").json()["status"] == "ok"


def test_translation_requires_json_content_type(tmp_path: Path) -> None:
    provider = FakeProvider()
    with TestClient(create_app(make_settings(tmp_path), provider)) as client:
        response = client.post("/translate", content='{"text":"Hallo!"}')
        assert response.status_code == 415
    assert not provider.calls


def test_installed_argos_translates_and_serves_cache_without_network(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    model_dir = Path(__file__).resolve().parents[2] / "models" / "translate-de_en-1_3"
    if not (model_dir / "model" / "model.bin").is_file():
        pytest.skip("Install the optional model with scripts/setup-translation.ps1.")

    def forbid_connection(*args, **kwargs):
        pytest.fail("Offline translation attempted to open a network connection.")

    settings = make_settings(tmp_path)
    provider = ArgosTranslationProvider(model_dir)
    with TestClient(create_app(settings, provider)) as client:
        with monkeypatch.context() as guard:
            guard.setattr(socket, "connect", forbid_connection)
            guard.setattr(socket, "connect_ex", forbid_connection)
            response = client.post(
                "/translate/batch",
                json={"texts": ["Hallo Welt!", "Was machst du\nhier?"]},
            )
        assert response.status_code == 200, response.text
        data = response.json()
        assert data["provider"] == "argos"
        assert "world" in data["translations"][0].lower()
        assert "here" in data["translations"][1].lower()
        assert data["cache_hits"] == 0

    with TestClient(create_app(settings)) as client:
        cached = client.post("/translate", json={"text": "Hallo Welt!"})
        assert cached.json()["translation"] == data["translations"][0]
        assert cached.json()["cached"] is True


def test_reverse_argos_model_translates_without_network(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    models = Path(__file__).resolve().parents[2] / "models"
    if not (models / "translate-en_de-1_3" / "model" / "model.bin").is_file():
        pytest.skip("Install the optional English-to-German model first.")

    def forbid_connection(*args, **kwargs):
        pytest.fail("Offline translation attempted to open a network connection.")

    provider = ArgosTranslationProvider(models / "translate-de_en-1_3")
    payload = {
        "source": "en",
        "target": "de",
        "texts": ["Good morning!", "Hello world!"],
    }
    with TestClient(create_app(make_settings(tmp_path), provider)) as client:
        with monkeypatch.context() as guard:
            guard.setattr(socket, "connect", forbid_connection)
            guard.setattr(socket, "connect_ex", forbid_connection)
            response = client.post("/translate/batch", json=payload)
        assert response.status_code == 200, response.text
        data = response.json()
        assert data["model_version"] == "en-de-1.3/1"
        assert "morgen" in data["translations"][0].lower()
        assert "welt" in data["translations"][1].lower()
        assert client.post("/translate/batch", json=payload).json()["cache_hits"] == 2


def make_settings(root: Path) -> Settings:
    return Settings(root, root, f"sqlite:///{(root / 'linguaplay-test.db').as_posix()}")
