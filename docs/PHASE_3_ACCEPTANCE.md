# Phase 3 acceptance record

Date: 2026-09-01

## Delivered

- `YouTubeSubtitleProvider` behind the platform-independent provider contract
- browser-visible YouTube caption metadata bridge
- caption-track discovery with label, language, default, and auto-generated metadata
- HTTPS/YouTube-host validation before any caption resource request
- credential-free JSON3 caption fetch
- JSON3 timing and segment normalization into `SubtitleTrack` and `SubtitleCue[]`
- missing-duration fallback based on the next timed event
- default-track selection
- automatic reload after YouTube SPA navigation
- generic subtitle session connecting video adapter, provider, synchronizer, and renderer
- LinguaPlay page overlay stylesheet
- side-panel provider, language, cue-count, state, and error diagnostics
- live overlay fallback from YouTube's rendered CC when a complete track is unavailable
- explicit import of timestamped rows from YouTube's open transcript panel
- local SRT/WebVTT import with exact file-defined cue boundaries
- overlay suppression during ads in both live and timed modes
- subsystem-level graceful error handling

## Automated verification

| Check | Result |
| --- | --- |
| TypeScript type-check | Pass |
| Production Manifest V3 build | Pass |
| Content script has no unsupported module imports | Pass |
| Page bridge has no unsupported module imports | Pass |
| Phase 1–2 tests | Pass: 18 |
| YouTube provider/JSON3 tests | Pass: 5 |
| Subtitle session tests | Pass: 6 |
| Live player-caption adapter test | Pass: 1 |
| Open-transcript parser tests | Pass: 2 |
| Subtitle file parser tests | Pass: 3 |
| Total extension tests | Pass: 35 |

## Live metadata validation

A public YouTube watch page was inspected read-only to verify the currently browser-visible structure used by the provider. It exposed:

- `captionTracks[].baseUrl`
- `captionTracks[].vssId`
- `captionTracks[].languageCode`
- `captionTracks[].name`
- `captionTracks[].isTranslatable`
- `audioTracks[].defaultCaptionTrackIndex`

The implementation does not decrypt media, access DRM keys, or download protected video/audio.

## Chrome acceptance evidence

On 2026-11-21, Chrome ran the caption bridge and the side panel reported `YouTubeSubtitleProvider`. Track loading failed with `Failed to execute 'fetch' on 'Window': Illegal invocation`. The provider now calls `window.fetch` with its correct receiver. The provider test reproduced the browser error before the fix and passed afterward. All 24 extension tests passed and the production build succeeded.

After the fetch fix was loaded, the full-track request failed at JSON parsing with `Unexpected end of JSON input`. YouTube's own CC button displayed caption text on the same video.

The rebuilt extension shows **Live CC** when it uses the player's visible captions. Turn on YouTube's **CC** to see the LinguaPlay overlay. This mode samples current caption text and does not supply a full track or a cue count.

Live CC passed in Chrome on “Me at the zoo.” The overlay rendered German captions during playback and after seeking, hid the duplicate native caption, and cleared when CC was turned off. After clicking a second video in the same tab, the side panel updated its title and the overlay showed captions from the new video. The fallback also mirrored captions during that video's pre-roll ad. The local backend was connected and SQLite was ready. Full-track acceptance remains open.

The follow-up build suppresses LinguaPlay captions during ads and can import an open transcript as an approximate timeline. In Chrome, **Use open transcript** imported all three displayed rows from “Me at the zoo.” The overlay changed cues on backward and forward seeks. It continued rendering after the transcript panel was closed and player CC was turned off. Same-tab navigation cleared the imported track and returned to **Live CC** on the next video. That navigation served no pre-roll. The native panel groups lines and exposes start times, so the imported cue boundaries are approximate.

**Import SRT or VTT** passed in Chrome. The file picker loaded `sample.srt` and `sample_de.vtt` on “Me at the zoo.” The side panel showed **Imported file** and three cues for each. Both overlays showed the second cue after seeking to about five seconds and cleared after seeking to about ten seconds. During WebVTT playback, the first cue was visible at 1.157 s and gone by 3.626 s, consistent with its 1.000–3.500 s interval. Automated checks cover exact millisecond boundaries, invalid-file handling, and clearing imported tracks on navigation.

During the Phase 1 playback check on “Riemann Hypothesis - Numberphile,” YouTube served a pre-roll before a subtitle track was loaded. On the main video, the side panel reported **Live CC**, language **Unavailable**, and **Live only** as the cue count.

After same-tab navigation to the Numberphile video, Chrome still exposed inline caption metadata for the previous video. The bridge now prefers the active player's caption metadata and checks the video ID before using any response. Regression tests reproduced the stale lookup and passed with the fix. After reloading the rebuilt extension and the watch page, the panel showed **Live CC** and “YouTube returned an empty caption track.” This confirms the caption request returned an empty body even with a fresh watch page. All 59 extension tests and the production build passed.

Ad suppression passed in Chrome on the Numberphile video. While a pre-roll was paused at 53.782 seconds, the panel loaded `tests/fixtures/ad_suppression.srt` and reported one cue spanning 0 through 120 seconds. The overlay stayed empty while paused and after ad playback resumed. It stayed empty during the next ad at 11.331 seconds. Once the main video began, the same imported cue appeared without a new import and remained visible when playback paused at 8.299 seconds.

The same Chrome build also received an empty caption response on TED’s [“The Danger of a Single Story”](https://www.youtube.com/watch?v=D9Ihs241zeg), which exposed a timestamped YouTube transcript. **Use open transcript** imported 141 cues. The panel reported the language as **Unknown**. The next-cue shortcut moved from 50.260 to 55.000 seconds while paused and changed the displayed cue. Automatic full-track acquisition remains open. The [official caption download endpoint](https://developers.google.com/youtube/data/reference/rest/v3/captions/download) requires permission to edit the video.

## MVP acceptance procedure

Phase 3 passed in Chrome. For timed YouTube learning, use the open transcript or a matching SRT/WebVTT file. Use Live CC for the caption currently visible in the player.

1. Start the local backend.
2. Load `extension/dist` as an unpacked extension, or reload the existing LinguaPlay card on Chrome's Extensions page.
3. Open a public YouTube video with native captions and refresh the page.
4. Confirm that the side panel reports `YouTubeSubtitleProvider`. In **Live CC** mode, enable YouTube's **CC** and verify the LinguaPlay overlay displays the current caption without duplicate native caption text. Turning CC off should clear the overlay.
5. Open YouTube's transcript and click **Use open transcript**. Confirm **Transcript** status and a nonzero cue count. Seek or jump between cues and verify that the overlay changes with playback. Close the native transcript panel and confirm the imported track remains available.
6. Navigate to a second watch page in the same tab. Confirm that the prior imported track clears and the play, pause, and ±5-second controls work on the new video.
7. Click **Import SRT or VTT** and select `tests/fixtures/sample.srt`. On a video longer than eight seconds, verify the panel reports **Imported file** with three cues. Seek across the first cue's `1.000`–`3.500` interval. Repeat with `tests/fixtures/sample_de.vtt`.
8. During a real ad within its first two minutes, import `tests/fixtures/ad_suppression.srt`. Confirm that the panel reports one cue, the overlay stays hidden during the ad, and the cue appears when the main video starts.

## Follow-up for automatic full-track captions

Full-track acceptance remains open. A public YouTube watch page should automatically load a synchronized native track with a language and a nonzero cue count.

