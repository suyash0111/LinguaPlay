# Phase 4 acceptance record

## Delivered

- Local German-to-English translation with the Argos 1.3 model running on CPU through CTranslate2 and SentencePiece.
- `POST /translate` for one cue and `POST /translate/batch` for up to 32 cues. Each cue accepts up to 2,048 characters.
- A provider interface with lazy model loading and helpful errors when the optional runtime or model is unavailable.
- SQLite cache keyed by provider, model version, language pair, and cue text hash. Repeat requests preserve cue order and reuse cached results across backend restarts.
- A side panel action that adds an English line to imported or native timed German subtitles. The original text and cue boundaries are preserved. Translation results are checked against the track and video before they reach the overlay.

Setup downloads the [Argos model](https://data.argosopentech.com/argospm/v1/) into `models` and installs the runtime into `.venv`. Inference reads local files. Live CC supplies only the current caption, so the translation action requires a timed track.

## Verified on Windows

- The installed model translated German fixture cues with Python network connects blocked in the test. A second app instance served a result from the same SQLite cache, even when its model path was absent.
- A batch request to the running backend at `127.0.0.1:8765` returned “Hello world!” and “What are you doing here?” The identical repeat reported two cache hits.
- Automated subtitle tests verified that original text and timing survive translation and that changing tracks rejects stale results. Backend tests also cover invalid input and check that the health endpoint stays available when the translation model is missing.

## Chrome acceptance passed

On 2026-11-21, the reloaded unpacked extension connected to the local backend on “Me at the zoo.” The side panel imported `tests/fixtures/sample.srt` and reported **3 cues translated locally** after selecting **Translate German → English**. The overlay showed each German cue above its English translation.

| Player time | German | English |
| --- | --- | --- |
| About 2 s | Hallo Welt! | Hello world! |
| About 5 s | Was machst du hier? | What are you doing here? |
| About 7 s | Tom & Anna | Tom and Anna |
| About 9 s | Overlay hidden | Overlay hidden |

The test verified forward and backward seeking. After seeking outside the subtitle intervals, seeking back into a cue restored both lines.

Automatic full-track acquisition from YouTube is tracked in the [Phase 3 acceptance record](PHASE_3_ACCEPTANCE.md).

## German and English in both directions

The side panel now uses the source language of the timed track to request the other language. If a transcript or subtitle file has no language metadata, Chrome checks a sample of the cue text. **Original caption language** lets the user confirm or correct the result. **Both** starts the missing translation when the local backend is ready and leaves the original visible until the translated track arrives. A source change discards previous translations and rejects results still in flight for that track.

On 2026-11-21 the running local backend translated the English caption from the screenshot to “Wenn Sie die richtigen Worte kennen, fühlen Sie sich sicherer.” The reverse check returned “Good morning!” for a German cue. Chrome verified the built side panel with simulated transcript messages and the real local backend. With **Both** selected, it waited for the source language on an unknown track, then added German after selecting English. A subsequent German track automatically received English. An automated transcript test verified that both languages render together at the same cue times and that late results are ignored after a language correction.

The production local player also rendered the screenshot sentence and its German translation together on a paused cue in Chrome, with English and German language attributes on the two lines. These browser checks used loopback pages. Reload the unpacked extension and refresh the YouTube tab to use the new build there.

All 21 backend tests, 63 extension tests, and both production builds passed. The tests exercised both installed Argos models with network connections blocked.
