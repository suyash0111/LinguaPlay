# Phase 8 learning playback

Previous, replay, and next jump to timed cue starts. A cue loop rewinds to its start during continuous playback. Auto-pause pauses just inside the end of the completed cue so the text stays visible. Resuming allows playback to cross that cue's end once. Cue loops take priority and release when the user seeks outside them or changes tracks.

Auto-pause supports **Off**, **After every cue**, **After cues with unsaved German words**, and **After cues with 12 or more words**. The vocabulary mode checks the original German text against saved surface and dictionary forms through the local backend. Cues play through while a check is pending or unavailable. Seeking, ad playback, and discontinuities in playback suppress automatic boundary actions.

The side panel offers speed presets and configurable shortcuts. Shortcut changes apply to the active tab and persist through the local SQLite settings table when saved to the backend. Use a letter, number, or Space for each shortcut. A blank disables that shortcut. Page shortcuts leave text inputs, focused controls, and modified key combinations available.

## Automated verification

All 18 backend tests and 54 extension tests passed, along with backend lint, TypeScript checking, and the production build. Tests covered cue navigation within cues and gaps, loop priority, pause and resume at a cue boundary, seek discontinuities, long-cue and vocabulary checks, key validation, and restoring saved shortcuts after a backend restart. The running backend reported unsaved German words in “Was machst du hier?” and still returned the Phase 7 vocabulary entry for **machen**.

## Chrome checks

On 2026-11-21, Chrome ran the unpacked extension on “Me at the zoo” with `tests/fixtures/learning_playback_de.srt`.

| Check | Observed result |
| --- | --- |
| Cue navigation | Previous, replay, and next reached the expected cue starts. Next from the gap at about 3.93 seconds moved to 4.250 seconds and playback stayed paused. |
| Cue loop | The first cue rewound from about 3.49 seconds to 1.01 seconds with playback still running. |
| Every-cue auto-pause | The first cue held at 3.475 seconds. Resuming crossed the boundary and paused at 5.975 seconds on the second cue. |
| Long-cue auto-pause | Playback passed the short cue and held the long cue at 8.975 seconds. |
| Unsaved-word auto-pause | The local vocabulary check identified an unsaved word in the first cue, and playback held at 3.475 seconds. |
| Playback speed and keyboard navigation | The speed selector and keys 1, 2, and 3 set 0.75×, 1×, and 1.25×. A, S, and D jumped to the expected cue starts. |
| Custom shortcut | A temporary **B** binding still set 1.25× after refreshing YouTube. The default **3** binding was restored. |
| Space shortcut | After reloading the follow-up build, one press resumed the paused “Hallo Welt!” cue at 2.28 seconds. Playback advanced to 2.64 seconds and the next press paused it at 2.69 seconds. |
| Typing in YouTube search | Pressing Space appended a space to the search text while the video stayed paused at the same position. |

Space sometimes toggled playback twice in the first Chrome build. The follow-up build captures the full handled key sequence and registers the shortcut handler as the page starts. The regression test covers key press, repeat, release, and typing in a text field.

The project's MVP stability check also includes automatic full-track YouTube captions and the earlier real-video acceptance checks.
