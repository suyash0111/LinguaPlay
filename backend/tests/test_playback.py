from pathlib import Path

from fastapi.testclient import TestClient

from app.main import create_app
from tests.test_vocabulary import draft, settings


def test_playback_shortcuts_validate_and_survive_restart(tmp_path: Path) -> None:
    config = settings(tmp_path)
    keys = {
        "previous": "a",
        "replay": "s",
        "next": "n",
        "togglePlay": "Space",
        "slow": "1",
        "normal": None,
        "fast": "3",
    }
    path = "/settings/playback-shortcuts"
    with TestClient(create_app(config)) as client:
        assert client.get(path).json() is None
        assert client.put(path, json={**keys, "next": "a"}).status_code == 422
        assert client.put(path, json={**keys, "next": "Tab"}).status_code == 422
        assert client.put(path, json=keys).json() == keys

    with TestClient(create_app(config)) as restarted:
        assert restarted.get(path).json() == keys


def test_cue_check_matches_saved_lemma_and_reports_missing_analysis(
    tmp_path: Path,
) -> None:
    class Forms:
        def word_forms(self, text: str) -> list[tuple[str, str]] | None:
            return {
                "Machte": [("machte", "machen")],
                "Machte ich": [("machte", "machen"), ("ich", "ich")],
                "…": [],
            }.get(text)

    app = create_app(settings(tmp_path))
    app.state.german = Forms()
    with TestClient(app) as client:
        assert client.post("/vocabulary", json=draft()).status_code == 200
        for text, unknown in [
            ("Machte", False),
            ("Machte ich", True),
            ("…", False),
            ("missing", None),
        ]:
            response = client.post("/vocabulary/check-cue", json={"text": text})
            assert response.status_code == 200, response.text
            assert response.json() == {"unknown": unknown}
