# Phase 9 local video and subtitles

**Open local player** in the extension side panel opens the local player in a browser tab. The player opens videos supported by the browser and reads SRT or WebVTT files using the shared subtitle engine. Transcript rows seek to their cue starts. The current row stays highlighted, and cue playback, subtitle appearance, translation, lookup, and vocabulary use the same engine and local backend as the YouTube workflow.

Video and subtitle file selection stays in the browser. Video files use a browser object URL, which is released on replacement. The local vocabulary entry stores the filename, a stable ID derived from file metadata, and the cue context. It exposes no original path or video link. Existing SQLite databases and linked YouTube vocabulary remain readable.

## Verification on 2026-11-21

All 19 backend tests and 61 extension tests passed. Backend lint, TypeScript checking, and the production builds passed. The YouTube content script and page bridge still parse as classic scripts. The running backend was restarted with the existing database and reported SQLite ready.

Chrome tested the production player page over a temporary loopback server with a synthetic WebM clip. The test did not rely on the installed side panel to open the page.

| Check | Observed result |
| --- | --- |
| Local video and SRT | The video loaded through a blob URL. The second transcript row jumped to 4.250 seconds, highlighted the active row, and rendered the matching subtitle while playback stayed paused. |
| Loop | While playing, the first cue rewound from 3.43 to 1.05 seconds and playback continued. |
| German translation and lookup | The running backend translated the cue to “What are you doing here?” and returned **machen** and **make** for **machst**. |
| Save vocabulary | The Chrome save action used a separate test database. It stored the filename, 4.250-second timestamp, and local media ID with a null video URL. The API tests verified deduplication and persistence after restart. |
| VTT and switching video | The VTT row sought to 2.200 seconds and rendered its cue. Selecting another video cleared the transcript and loaded a new object URL. |
| Request destinations | The browser recorded requests only to loopback origins. The video used its in-browser object URL. |

Reload the unpacked extension in Chrome to expose the new side panel link. See [local player usage](../README.md#study-with-a-local-video).
