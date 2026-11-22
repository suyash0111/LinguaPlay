from pathlib import Path

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


def settings(root: Path) -> Settings:
    return Settings(root, root, f"sqlite:///{(root / 'vocabulary-test.db').as_posix()}")


def draft() -> dict:
    return {
        "surface": "machst",
        "lemma": "machen",
        "meanings": ["make"],
        "meaning_source": "freedict",
        "sentence": "Was machst du\nhier?",
        "translation": None,
        "platform": "YouTube",
        "media_id": "test-video",
        "video_url": "https://www.youtube.com/watch?v=test-video",
        "video_title": "Vocabulary acceptance clip",
        "timestamp_ms": 4250,
        "word_start": 4,
    }


def test_saves_context_once_and_reads_it_after_backend_restart(tmp_path: Path) -> None:
    config = settings(tmp_path)
    first = draft()
    second = {**first, "timestamp_ms": 7000}
    translated = {**first, "translation": "What are you doing here?"}
    with TestClient(create_app(config)) as client:
        saved = client.post("/vocabulary", json=first)
        assert saved.status_code == 200, saved.text
        saved_id = saved.json()["id"]
        enriched = client.post("/vocabulary", json=translated).json()
        assert enriched["id"] == saved_id
        assert enriched["translation"] == translated["translation"]
        newest = client.post("/vocabulary", json=second).json()

    with TestClient(create_app(config)) as restarted:
        page = restarted.get("/vocabulary").json()
        assert page == {
            "entries": [{**newest, "seen_count": 2}],
            "next_before_id": None,
        }
        contexts = restarted.get(
            f"/vocabulary/{newest['id']}/contexts",
            params={"before_id": newest["id"]},
        ).json()
        assert contexts == [enriched]
        assert contexts[0]["sentence"] == first["sentence"]
        assert contexts[0]["timestamp_ms"] == 4250
        assert contexts[0]["saved_at"]


def test_counts_repeated_words_by_their_selected_position_and_pages_words(
    tmp_path: Path,
) -> None:
    repeated = {
        **draft(),
        "sentence": "machst du, machst du?",
        "word_start": 0,
    }
    other = {**draft(), "surface": "hier", "lemma": None, "word_start": 14}
    with TestClient(create_app(settings(tmp_path))) as client:
        assert client.post("/vocabulary", json=repeated).status_code == 200
        assert (
            client.post("/vocabulary", json={**repeated, "word_start": 11}).status_code
            == 200
        )
        response = client.post("/vocabulary", json=other)
        assert response.status_code == 200, response.text
        page = client.get("/vocabulary", params={"limit": 1}).json()
        assert [item["surface"] for item in page["entries"]] == ["hier"]
        next_page = client.get(
            "/vocabulary",
            params={"limit": 1, "before_id": page["next_before_id"]},
        ).json()
        assert [
            (item["lemma"], item["seen_count"]) for item in next_page["entries"]
        ] == [
            ("machen", 2),
        ]
        assert next_page["next_before_id"] is None


def test_local_media_saves_context_without_a_url(tmp_path: Path) -> None:
    config = settings(tmp_path)
    local = {
        **draft(),
        "platform": "Local file",
        "media_id": "local-clip",
        "video_title": "lesson.webm",
        "video_url": None,
    }
    with TestClient(create_app(config)) as client:
        response = client.post("/vocabulary", json={**local, "media_id": None})
        assert response.status_code == 422
        response = client.post("/vocabulary", json=local)
        assert response.status_code == 200, response.text
        saved = response.json()
        assert saved["video_url"] is None
        assert client.post("/vocabulary", json=local).json()["id"] == saved["id"]

    with TestClient(create_app(config)) as restarted:
        assert restarted.get("/vocabulary").json()["entries"] == [
            {**saved, "seen_count": 1},
        ]
        assert restarted.get(f"/vocabulary/{saved['id']}/contexts").json() == [saved]


def test_rejects_invalid_context_and_unsafe_video_urls(tmp_path: Path) -> None:
    with TestClient(create_app(settings(tmp_path))) as client:
        for change in (
            {"word_start": 5},
            {"timestamp_ms": -1},
            {"video_url": "javascript:alert(1)"},
            {"video_url": "https://user:pass@example.com/video"},
        ):
            assert (
                client.post("/vocabulary", json={**draft(), **change}).status_code
                == 422
            )
        assert client.get("/vocabulary").json()["entries"] == []
