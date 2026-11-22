# Phase 5 subtitle display acceptance

The **Subtitle display** selector controls the LinguaPlay overlay in the active tab. **Both** is the default. Mode changes update the current cue immediately, including while paused. **English translation** uses the original line when a cue lacks an English translation. **Hidden** keeps the track in sync and restores the current cue when another mode is selected. The selection lasts for the current page session.

The project check passed all 10 backend tests, 41 extension tests, TypeScript checking, and the production build. Automated tests verify all four modes, fallback for untranslated cues, mode changes while a cue is active, seeking while hidden, mode retention across an imported track change, ad suppression, and Live CC behavior.

## Chrome display mode check passed

On 2026-11-21, the reloaded unpacked extension opened on “Me at the zoo” in Chrome for Windows. I imported `tests/fixtures/sample.srt` with YouTube's own captions off and paused within the first cue.

| Check | Observed result |
| --- | --- |
| English translation before translating | “Hallo Welt!” remained visible. |
| English translation after translating | The side panel reported three local translations. The overlay showed only “Hello world!” |
| Original | The overlay showed only “Hallo Welt!” |
| Both | The German and English lines appeared together while playback stayed paused. |
| Hidden | The overlay disappeared and stayed hidden after seeking to about 5 seconds. |
| Both after seeking | The overlay showed “Was machst du hier?” and “What are you doing here?” |
| Seek past the last cue and back | Both lines cleared at about 9 seconds. The first bilingual cue returned after seeking back. |

## Subtitle appearance

The side panel's **Subtitle appearance** section adjusts size, weight, vertical position, background, line spacing, and line order. The current cue updates immediately. Line order also changes the document reading order, so the visual order and the order exposed to assistive technology match. Choices apply to the current page session, including track changes in the same tab.

The updated build passed all 10 backend tests and 43 extension tests. Automated tests verify all six renderer settings on a visible cue, returning to defaults, and preserving settings when a timed track is replaced while hidden.

### Chrome appearance check passed

On 2026-11-21, the reloaded extension imported and translated the same three-cue SRT track in Chrome for Windows. While the video was paused in the first cue, each appearance control updated the overlay.

| Control | Observed change |
| --- | --- |
| Font size | **Large** increased the computed size from 20.67 px to 25.96 px at the test viewport. |
| Font weight | **Bold** changed the weight from 650 to 700. |
| Vertical position | **Top** aligned the overlay to the top of the player rather than the bottom. |
| Background | **None** made the cue background transparent. |
| Line spacing | **Wide** increased the gap from 4 px to 8 px and increased the line height. |
| Line order | **Translation first** placed “Hello world!” above “Hallo Welt!” in the rendered overlay. |

All six choices remained active after seeking to the second cue and switching from **Both** to **Original** and back. The controls were returned to their defaults and the clip was left paused with the first bilingual cue visible.
