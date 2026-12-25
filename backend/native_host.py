"""Handle the browser's one-shot request to start LinguaPlay on loopback."""

import http.client
import json
import os
import struct
import subprocess
import sys
import time
from pathlib import Path
from typing import BinaryIO

HOST = "127.0.0.1"
PORT = 8765
CACHE = Path(__file__).resolve().parents[1] / "cache"
BACKEND = Path(__file__).resolve().parent


def is_running() -> bool:
    connection = http.client.HTTPConnection(HOST, PORT, timeout=1)
    try:
        connection.request("GET", "/health")
        response = connection.getresponse()
        if response.status != 200:
            return False
        health = json.loads(response.read(4096))
        return health.get("status") in {"ok", "degraded"} and "database" in health
    except (OSError, ValueError, AttributeError, http.client.HTTPException):
        return False
    finally:
        connection.close()


def start_backend() -> str:
    import msvcrt

    CACHE.mkdir(exist_ok=True)
    with (CACHE / "backend-start.lock").open("a+b") as lock:
        lock.seek(0)
        try:
            msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError:
            return "starting"
        # Recheck under the lock in case another browser has already started it.
        if is_running():
            return "running"
        log_path = CACHE / "backend-autostart.log"
        with log_path.open("ab") as log:
            process = subprocess.Popen(
                [sys.executable, "-u", str(BACKEND / "run.py")],
                cwd=BACKEND,
                env={
                    **os.environ,
                    "LINGUAPLAY_HOST": HOST,
                    "LINGUAPLAY_PORT": str(PORT),
                },
                stdin=subprocess.DEVNULL,
                stdout=log,
                stderr=subprocess.STDOUT,
                creationflags=subprocess.DETACHED_PROCESS
                | subprocess.CREATE_NEW_PROCESS_GROUP,
            )
        deadline = time.monotonic() + 15
        while time.monotonic() < deadline:
            if is_running():
                return "running"
            if process.poll() is not None:
                return "failed"
            time.sleep(0.25)
        return "starting"


def handle_message(source: BinaryIO, sink: BinaryIO) -> None:
    header = source.read(4)
    if len(header) != 4:
        return
    size = struct.unpack("<I", header)[0]
    status = "invalid_request"
    if 0 < size <= 1024:
        payload = source.read(size)
        if len(payload) == size:
            try:
                request = json.loads(payload)
            except (UnicodeError, ValueError):
                request = None
            if request == {"action": "startBackend"}:
                try:
                    status = start_backend()
                except OSError:
                    status = "failed"
    body = json.dumps({"status": status}).encode("utf-8")
    sink.write(struct.pack("<I", len(body)) + body)
    sink.flush()


if __name__ == "__main__":
    handle_message(sys.stdin.buffer, sys.stdout.buffer)
