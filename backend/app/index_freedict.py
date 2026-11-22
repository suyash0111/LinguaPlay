from __future__ import annotations

import hashlib
import sqlite3
import tarfile
from collections.abc import Iterator
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import BinaryIO
from unicodedata import normalize
from xml.etree import ElementTree

from .words import dictionary_key

RELEASE = "freedict-deu-eng-1.9-fd1.src.tar.xz"
EXPECTED_SHA512 = (
    "31c7143ae53074a5f357b80f4a6ccce8fa26f77a237476edca1353d5783293a0a8a"
    "ef3a47f087de3e0c38f5aa7064196b7347886e1049116dc2964c6532397bc"
)
TEI = "{http://www.tei-c.org/ns/1.0}"


def entries(source: BinaryIO) -> Iterator[tuple[str, str, str, str]]:
    body = None
    for event, node in ElementTree.iterparse(source, events=("start", "end")):
        if event == "start" and node.tag == f"{TEI}body":
            body = node
        if event != "end" or node.tag != f"{TEI}entry" or body is None:
            continue

        part_of_speech = node.findtext(f"{TEI}gramGrp/{TEI}pos", default="")
        for orth in node.findall(f"{TEI}form/{TEI}orth"):
            word = "".join(orth.itertext()).strip()
            if not word or any(character.isspace() for character in word):
                continue
            for quote in node.findall(f"{TEI}sense/{TEI}cit[@type='trans']/{TEI}quote"):
                meaning = " ".join("".join(quote.itertext()).split())
                if meaning:
                    yield (
                        dictionary_key(word),
                        normalize("NFC", word),
                        part_of_speech,
                        meaning,
                    )
        body.remove(node)


def build_index(models: Path) -> None:
    release_path = models / RELEASE
    with release_path.open("rb") as source:
        if hashlib.file_digest(source, "sha512").hexdigest() != EXPECTED_SHA512:
            raise ValueError(
                "The FreeDict archive did not match its published checksum."
            )

    with TemporaryDirectory(dir=models) as temp_dir:
        temp_index = Path(temp_dir) / "dictionary-de-en.sqlite3"
        with (
            tarfile.open(release_path, mode="r|xz") as archive,
            closing(sqlite3.connect(temp_index)) as db,
            db,
        ):
            db.execute(
                "CREATE TABLE entries (word TEXT, headword TEXT, part_of_speech TEXT, "
                "meaning TEXT, UNIQUE(word, headword, part_of_speech, meaning))"
            )
            for member in archive:
                if member.name == "deu-eng/deu-eng.tei" and member.isfile():
                    with archive.extractfile(member) as source:
                        db.executemany(
                            "INSERT OR IGNORE INTO entries VALUES (?, ?, ?, ?)",
                            entries(source),
                        )
                    break
            if not db.execute("SELECT 1 FROM entries LIMIT 1").fetchone():
                raise ValueError(
                    "The FreeDict archive contained no usable German entries."
                )
        temp_index.replace(models / temp_index.name)


if __name__ == "__main__":
    build_index(Path(__file__).resolve().parents[2] / "models")
