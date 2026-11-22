# Phase 7 persistent vocabulary

**Save word** in the lookup popup stores the surface form, dictionary form, English meanings and source, original subtitle, optional translated subtitle, platform, video identity and title, cue start time, word position within the cue, and UTC save date. The Vocabulary section in the side panel shows one entry per dictionary form, counts distinct saved occurrences, and includes earlier contexts for a word.

The backend creates the `vocabulary_occurrences` table in the existing local SQLite database on startup. A unique occurrence key prevents duplicate records if a save is retried. Saving again can fill a missing subtitle translation without incrementing **Seen**. The read endpoints page through the vocabulary list and earlier contexts.

## Automated verification

All 16 backend tests and 46 extension tests passed, along with backend lint, TypeScript checking, and the production build. Backend tests reopened the same test database with a new app instance and retrieved the original sentence, translation, timestamp, and save date. They also verified group counts, earlier contexts, duplicate retries, repeated words within one cue, paging, and rejection of invalid context. The extension test verified that the word popup sends the selected word's exact cue and video details when saving. The running loopback backend initialized the new table and returned an empty vocabulary list before the browser check.

## Chrome save and backend restart passed

On 2026-11-21, the Chrome extension imported and translated `tests/fixtures/sample.srt` on “Me at the zoo.” Saving **machst** populated the open Vocabulary section with **machen**, FreeDict meanings, both subtitle lines, the video title and platform, and the cue start at **0:04.250**. Reopening the popup and saving the same word from the same cue again kept **Seen 1×**.

The running backend was stopped and started as a new process on the same SQLite database. The API returned an identical record before and after restart, including the same entry ID, save date, and subtitle context. Reopening Vocabulary in Chrome showed the saved entry again. Full Chrome and Windows restarts were outside this live test.
