# Phase 6 interactive German subtitle words

## Delivered

- Clickable words in the original line of timed tracks marked German or with unknown language metadata. Word segmentation preserves punctuation, line breaks, and the location of repeated words.
- Keyboard activation and an in-player lookup popup. Opening it pauses the video. Close or Escape returns focus to the selected word. A cue change closes the popup and discards a late result.
- `POST /dictionary/lookup` analyzes the selected word in the subtitle text and returns its surface form, lemma, part of speech, morphology, and English meanings when available. Offsets refer to Unicode code points, with an exclusive end.
- An optional local German grammar model, FreeDict meanings from a local SQLite index, and a labeled Argos machine translation fallback. Subtitle display and playback remain available when lookup resources are absent.

The setup script installs spaCy and its [German model](https://github.com/explosion/spacy-models/releases/tag/de_core_news_sm-3.8.0) in `.venv`. It checks the [FreeDict German–English](https://freedict.org/downloads/) source archive against the published checksum and indexes single-word entries in `models`. FreeDict's upstream archive includes its source and license notices. Lookup runs on loopback and reads the installed resources.

## Automated verification

The setup script completed, and all 13 backend tests and 45 extension tests passed. The extension also passed TypeScript checking and the production build. With Python socket connections blocked during a lookup, the installed model identified `machst` as the second-person singular form of `machen` and FreeDict returned `make`. The regression check for `ging` verified past tense and the dictionary meaning `go`. Dictionary meanings prefer the detected part of speech and headword spelling when matching entries are available.

## Chrome interaction check passed

The test used the reloaded unpacked extension on “Me at the zoo” with `tests/fixtures/sample.srt` on 2026-11-21.

| Check | Observed result |
| --- | --- |
| Mouse lookup | Clicking **machst** opened the popup and returned **machen**, verb, second-person singular present, and FreeDict meanings including **make**. |
| Keyboard access | Escape closed the popup and returned focus to **machst**. Tab moved to **du** and Enter opened its lookup. The popup showed **pronoun** and **you**. |
| Seek while popup is open | Seeking from the second cue to the first dismissed the popup and replaced the word buttons. |
| Pause on click | Clicking **Welt** while the video was playing moved it to paused at about 1.53 seconds. |
| Close button | Closing the **Welt** popup returned focus to **Welt**. |

The grammar model mislabeled **Welt** as a masculine proper noun in the short cue “Hallo Welt!” **Welt** is a feminine common noun in that greeting. FreeDict returned the meaning **world**. The test verifies the lookup workflow, and grammatical predictions can be wrong on short cues.
