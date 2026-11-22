from importlib.util import find_spec
from io import BytesIO
from pathlib import Path
from socket import socket

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.index_freedict import entries
from app.main import create_app
from app.translation import TranslationModel
from app.words import WordAnalysis, WordLookup, dictionary_key


class TestProcessor:
    __test__ = False

    def analyze(self, text: str, start: int, end: int) -> WordAnalysis:
        assert text[start:end] == "ging"
        return WordAnalysis("gehen", "VERB", {"Tense": "Past"})


class EmptyDictionary:
    def meanings(self, word: str, part_of_speech: str | None) -> list[str]:
        return []


class TestTranslation:
    __test__ = False
    name = "test"

    def prepare(self, source: str, target: str) -> TranslationModel:
        return TranslationModel("1", lambda texts: ["go" for _ in texts])


def make_settings(root: Path, data: Path) -> Settings:
    db = (data / "dictionary-test.db").as_posix()
    return Settings(root, data, f"sqlite:///{db}")


def test_dictionary_labels_machine_fallback_and_validates_ranges(
    tmp_path: Path,
) -> None:
    app = create_app(make_settings(tmp_path, tmp_path), TestTranslation())
    app.state.words = WordLookup(
        TestProcessor(), EmptyDictionary(), app.state.translation
    )
    with TestClient(app) as client:
        response = client.post(
            "/dictionary/lookup", json={"text": "Er ging.", "start": 3, "end": 7}
        )
        assert response.json() == {
            "surface": "ging",
            "lemma": "gehen",
            "part_of_speech": "VERB",
            "morphology": {"Tense": "Past"},
            "meanings": ["go"],
            "meaning_source": "machine",
        }
        for start, end in [(7, 8), (5, 4), (0, 10), (0, 5)]:
            assert (
                client.post(
                    "/dictionary/lookup",
                    json={
                        "text": "Er ging.",
                        "start": start,
                        "end": end,
                    },
                ).status_code
                == 422
            )


def test_index_reads_single_word_senses_and_preserves_german_sharp_s() -> None:
    xml = BytesIO(b"""<TEI xmlns="http://www.tei-c.org/ns/1.0"><text><body>
      <entry><form><orth>Ma&#223;e</orth></form><sense>
        <cit type="trans"><quote>dimensions</quote></cit>
        <cit type="example"><cit type="trans"><quote>exclude</quote></cit></cit>
      </sense></entry>
      <entry><form><orth>mehr als</orth></form><sense>
        <cit type="trans"><quote>more than</quote></cit>
      </sense></entry>
    </body></text></TEI>""")
    assert list(entries(xml)) == [("maße", "Maße", "", "dimensions")]
    assert dictionary_key("Masse") != dictionary_key("Maße")


def test_installed_german_dictionary_and_grammar_work_offline(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = Path(__file__).resolve().parents[2]
    if not (root / "models" / "dictionary-de-en.sqlite3").is_file() or not find_spec(
        "de_core_news_sm"
    ):
        pytest.skip("Install the optional resources with scripts/setup-dictionary.ps1.")

    def forbid_connection(*args, **kwargs):
        pytest.fail("Offline word lookup attempted to open a network connection.")

    text = "🐘 Was machst du hier?"
    start = text.index("machst")
    with TestClient(create_app(make_settings(root, tmp_path))) as client:
        with monkeypatch.context() as guard:
            guard.setattr(socket, "connect", forbid_connection)
            guard.setattr(socket, "connect_ex", forbid_connection)
            response = client.post(
                "/dictionary/lookup",
                json={
                    "text": text,
                    "start": start,
                    "end": start + len("machst"),
                },
            )
        assert response.status_code == 200, response.text
        data = response.json()
        assert data["surface"] == "machst"
        assert data["lemma"] == "machen"
        assert data["part_of_speech"] == "VERB"
        assert data["morphology"]["Person"] == "2"
        assert "make" in data["meanings"]
        assert data["meaning_source"] == "freedict"
        past = client.post(
            "/dictionary/lookup",
            json={"text": "Er ging nach Hause.", "start": 3, "end": 7},
        ).json()
        assert past["morphology"]["Tense"] == "Past"
        assert "go" in past["meanings"] and "racewalking" not in past["meanings"]
