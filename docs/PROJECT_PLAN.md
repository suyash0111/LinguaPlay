# LinguaPlay project plan

## Mission

Build a free, locally operated language-learning assistant for YouTube, Netflix, local video, Prime Video, Disney+, and generic HTML5 video. Core learning features include dual subtitles, interactive words, contextual language information, playback controls, vocabulary persistence, Anki support, and optional local transcription/AI.

## Frozen architectural decisions

- **Extension first:** the primary product is a Chrome/Edge extension plus a local Python backend.
- **Captions first:** use available native captions before considering transcription. Use faster-whisper only for local/unprotected media without captions.
- **Adapter isolation:** platform-specific code belongs exclusively in the adapter layer.
- **Separate contracts:** `VideoAdapter` controls playback; `SubtitleProvider` acquires subtitle tracks.
- **Universal subtitles:** every source becomes `SubtitleTrack` containing `SubtitleCue[]`.
- **Provider-based services:** translation, NLP, transcription, grammar AI, and Anki integrations remain replaceable.
- **Local by default:** local settings, SQLite vocabulary, caches, translation, and optional models; no mandatory account, cloud service, telemetry, subscription, or paid API.
- **No DRM circumvention:** work only with legitimate controls, browser-visible captions, user subtitle files, and local/unprotected media.
- **Graceful degradation:** optional component failure must not disable unrelated core functions.

## MVP sequence

| Phase | Deliverable | Exit condition |
| --- | --- | --- |
| 0 | Engineering foundation | Extension connects to FastAPI; SQLite reports ready |
| 1 | Video control | YouTube detected; play, pause, seek, time, duration, and rate work |
| 2 | Universal subtitle engine | SRT/VTT fixtures synchronize through indexed cue lookup |
| 3 | YouTube subtitles | Import an open YouTube transcript as synchronized timed cues. Verify Live CC, SRT/VTT import, and overlay suppression during ads. |
| 4 | Translation | Provider-based batch translation and SQLite cache work |
| 5 | Dual-subtitle UI | Original, translation, dual, and hidden modes work |
| 6 | Interactive words | Token, lemma, POS, morphology, and lookup popup work |
| 7 | Vocabulary | Saved words and context persist across restarts |
| 8 | Learning controls | Previous/replay/next, looping, auto-pause, speed, and shortcuts work |

Phase 8 is the official MVP boundary. For timed YouTube learning, import the video's open transcript when one is available, or import a matching SRT or WebVTT file. Transcript timing is approximate. Automatic full-track caption loading is a follow-up. Stabilize and use the Phase 0–8 workflow before adding platforms or heavyweight features.

## Post-MVP sequence

9. Local media and SRT/VTT import
10. Local speech recognition and background transcription jobs with faster-whisper and PyAV
11. Netflix adapter/provider
12. AnkiConnect and `.apkg` export
13. Optional Ollama grammar assistant
14. Prime Video adapter/provider
15. Disney+ adapter/provider
16. Generic HTML5 expansion
17. Language-specific NLP
18. Vocabulary intelligence
19. Learning analytics
20. Optional internal spaced repetition

## Version 1.0 definition

Version 1.0 includes Chrome/Edge, YouTube, Netflix, local media, native/imported subtitles, Whisper fallback, dual subtitles, word interaction, vocabulary context/history, learning playback controls, offline translation/cache, Anki integration, optional local grammar explanations, diagnostics, backups, and settings. Prime Video and Disney+ do not block Version 1.0.

## Current implementation status

- Phase 0 automated acceptance: complete.
- Phase 1 play, pause, and five-second seeks verified on two YouTube videos in the same Chrome tab. See the [Phase 0–1 acceptance record](PHASE_0_1_ACCEPTANCE.md).
- Phase 2 universal subtitle engine and automated acceptance: complete.
- Phase 3 MVP acceptance passed in Chrome. The TED transcript imported 141 timed cues and supported keyboard cue navigation. Live CC, exact SRT/VTT import, and ad suppression with an active timed cue also passed. Automatic full-track acquisition remains open after empty caption responses on multiple public watch pages. See the [Phase 3 acceptance record](PHASE_3_ACCEPTANCE.md).
- Phase 4 local German-to-English translation, batch API, and SQLite cache verified. The [Phase 4 acceptance record](PHASE_4_ACCEPTANCE.md) includes the Chrome overlay check with an imported German SRT.

- Phase 5 subtitle display modes and all six appearance controls verified in Chrome with an imported German track. See the [Phase 5 acceptance record](PHASE_5_ACCEPTANCE.md).
- Phase 6 clickable German subtitle words and local lookup verified in Chrome with an imported track. The [Phase 6 acceptance record](PHASE_6_ACCEPTANCE.md) documents a grammar-model error on a short cue.
- Phase 7 local vocabulary saving verified in Chrome with the original and translated context. The saved entry survived a backend restart. See the [Phase 7 acceptance record](PHASE_7_ACCEPTANCE.md).
- Phase 8 cue navigation, looping, auto-pause, speed, configurable shortcuts, and the Space shortcut fix verified in Chrome. See the [Phase 8 acceptance record](PHASE_8_ACCEPTANCE.md).
- Phase 9 local video, SRT/VTT import, transcript seeking, looping, translation, lookup, and vocabulary saving verified with the production player page in Chrome. See the [Phase 9 acceptance record](PHASE_9_ACCEPTANCE.md).
- Phase 10 local speech recognition, generated timed subtitles, automatic German–English subtitles, and cue replay verified with the production player page in Chrome. See the [Phase 10 acceptance record](PHASE_10_ACCEPTANCE.md).

On 2026-11-21, the final MVP check passed backend lint, all 18 backend tests, extension type-checking, all 59 extension tests, and the production build. The running backend reported SQLite ready on `127.0.0.1:8765`. Browser acceptance is based on the recorded Live CC, timed transcript, and subtitle-file checks in Chrome on Windows.

