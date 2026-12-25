import json
import struct
from io import BytesIO
from unittest.mock import Mock

import pytest

import native_host


def send(payload: bytes) -> dict[str, str]:
    output = BytesIO()
    request = BytesIO(struct.pack("<I", len(payload)) + payload)
    native_host.handle_message(request, output)
    header = output.getvalue()[:4]
    body = output.getvalue()[4:]
    assert struct.unpack("<I", header) == (len(body),)
    return json.loads(body)


def test_starts_the_local_backend(monkeypatch: pytest.MonkeyPatch) -> None:
    start = Mock(return_value="running")
    monkeypatch.setattr(native_host, "start_backend", start)
    assert send(b'{"action":"startBackend"}') == {"status": "running"}
    start.assert_called_once_with()


@pytest.mark.parametrize(
    "payload",
    [b'{"action":"run"}', b'{"action":"startBackend","port":8888}', b"{}", b" " * 2048],
)
def test_rejects_other_requests(
    monkeypatch: pytest.MonkeyPatch, payload: bytes
) -> None:
    start = Mock()
    monkeypatch.setattr(native_host, "start_backend", start)
    assert send(payload) == {"status": "invalid_request"}
    start.assert_not_called()
