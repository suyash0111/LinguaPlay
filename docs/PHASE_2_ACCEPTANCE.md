# Phase 2 acceptance record

Date: 2026-09-01

## Delivered

- Universal `SubtitleToken`, `SubtitleCue`, and `SubtitleTrack` models
- Platform-independent `SubtitleProvider` contract
- Typed parse errors with source line information
- SRT parser with BOM/line-ending normalization, comma timestamps, multiline cues, markup cleanup, deterministic IDs, sorting, and validation
- WebVTT parser with header metadata, cue IDs, cue settings, NOTE/STYLE/REGION handling, short timestamps, markup cleanup, entity decoding, sorting, and validation
- Indexed subtitle synchronizer using binary search and a cached active cue
- Correct handling of gaps, boundary timestamps, backward seeks, and overlapping cues
- DOM-safe original/translation renderer
- Subtitle engine that updates the renderer only when the active cue changes
- Shared SRT, WebVTT, and expected-output regression fixtures

## Automated verification

| Check | Result |
| --- | --- |
| TypeScript type-check | Pass |
| SRT parser tests | Pass: 3 |
| WebVTT parser tests | Pass: 3 |
| Synchronizer tests | Pass: 4 |
| Renderer tests | Pass: 2 |
| Engine tests | Pass: 2 |
| Existing video-adapter tests | Pass: 3 |

## Acceptance scenario

Input cue:

```text
00:15.400 --> 00:18.200
Was machst du hier?
```

Verified behavior:

- hidden at `15.399`
- visible at `15.400`
- hidden at `18.200`

Phase 2 automated acceptance is complete. Phase 3 will connect this engine to live YouTube native-caption acquisition and a page overlay.

