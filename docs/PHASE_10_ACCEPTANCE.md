# Phase 10 subtitle generation from local audio

In the local player, choose a browser-supported video and click **Generate subtitles**. Faster-whisper on CPU reads its first audio track, detects the spoken language, and returns timed text. The player uses the existing subtitle overlay and transcript. **Both** adds a local English translation to German cues or a German translation to English cues. Model output can contain recognition errors.

The backend accepts selected media bytes on loopback. It runs one job at a time, supports cancellation, and removes the temporary media when the job ends. The limits are 2 GiB and two hours. The optional setup installs the speech runtime and the pinned multilingual model inside LinguaPlay. Playback and subtitle import are available before that setup. Generated cues are available in the current player session.

For a video without captions on YouTube or another site, open an unprotected local copy you have permission to use. A matching SRT or VTT can also be imported directly on YouTube. See [local transcription usage](../README.md#generate-subtitles-from-a-local-videos-audio).

## Verification on 2026-11-21

- Backend lint, all 24 backend tests, TypeScript checking, all 65 extension tests, and the production build passed.
- The installed model recognized the local synthetic German speech sample and produced three timed cues with Python socket connections blocked.
- The production local player ran in Chrome over loopback. **Generate subtitles** processed a synthetic MP4 with no subtitle file. It detected German, displayed three cues, and added English automatically. The second cue displayed “Heute lernen wir Deutsch.” and “Today we are learning German.” Clicking its transcript row and replaying the cue both sought to 1.800 seconds while paused.
- The browser test recorded only loopback request origins. Backend tests verified cancellation, temporary-file cleanup, one active job, limits, and graceful behavior when the model is unavailable.

Reload the unpacked extension to use the production build in your Chrome profile. The running backend was restarted with the existing database and reports SQLite ready.
