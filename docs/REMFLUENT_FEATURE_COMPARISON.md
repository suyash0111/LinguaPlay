# RemFluent feature comparison for LinguaPlay

Reviewed on 2026-11-21. This proposes an independent LinguaPlay implementation with comparable learning workflows and an original interface. The target is personal use on an existing Windows PC with no paid AI API, hosted service, or LinguaPlay subscription.

## What the comparison covers

RemFluent publicly describes bilingual subtitles, word lookup with pronunciation and grammar, additional writing-system aids, processing for YouTube and local files, subtitle downloads, and Anki export. Its site also lists streaming integrations and hosted processing and storage. Its Chrome Web Store listing and website describe different surfaces, so a feature on the website does not establish that feature in the extension. [RemFluent website](https://www.remfluent.com/) · [Publisher’s Chrome Web Store listing](https://chromewebstore.google.com/detail/remfluent-netflix-disney%2B/hkjcilfgjfipofmbomibmifbjalchboo)

REA statically parsed the three selected JavaScript files in LinguaPlay’s `extension/dist` with zero parse failures. Inputs were the content script, YouTube page bridge, and service worker. The reduced semantic graph has partial coverage. LinguaPlay’s [manifest](../extension/public/manifest.json) confirms that the bundle targets YouTube and the local backend. Feature status below also uses the source and [recorded Chrome acceptance checks](PROJECT_PLAN.md#current-implementation-status).

- REA application evidence ID `ev_9a0125cd064f20d902e3def1e41c25000641a91ee15f93b73c9977d0b6211e67`
- Analyzed distribution SHA-256 `6bb1edce78f3e3d046883dc3219f9cb73b5a14bce27bc16c38f2efef55de573e`
- RemFluent findings come from its public descriptions. Its extension and paid workflows were outside this review.

## Feature mapping

| Workflow | LinguaPlay today | Local implementation path |
| --- | --- | --- |
| Bilingual captions | Verified in Chrome with German-to-English translation, display controls, and synchronized timed cues. | Use the existing overlay, translation provider, and cache. Offer one tested language pair at a time as models become available. [Argos Translate](https://github.com/argosopentech/argos-translate) |
| YouTube learning | Live CC, an open transcript, or an imported SRT/VTT. Automatic full-track requests returned empty responses on several public videos. | Keep playback on the normal watch page. Use the visible transcript workflow or a subtitle file. Continue automatic full-track loading as a separate follow-up. [Phase 3 acceptance](PHASE_3_ACCEPTANCE.md) |
| Word meanings, grammar, and pronunciation | German word lookup, morphology, and contextual vocabulary saving are built. Grammar predictions can be wrong on short cues. | Keep the current lookup provider and add a pronunciation action using a matching installed voice. If no local voice matches, keep lookup available. [Browser local voice property](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisVoice/localService) |
| Japanese and Chinese reading aids | The current language pipeline focuses on German. | Add reading providers by language. For example, test pinyin on Mandarin phrases before enabling it. Japanese needs a tokenizer and a reading dictionary with tests for ambiguous readings. [pypinyin](https://github.com/mozillazg/python-pinyin) |
| Local video and subtitle downloads | SRT/VTT import works in the YouTube tab. A local video player and subtitle export are planned work. | Add a LinguaPlay player page for user-selected, browser-supported video with a sidecar subtitle file. Reuse the generic video adapter, subtitle model, and cue controls. Serialize the same timed track back to SRT/VTT. |
| Captions for an uncaptioned file | Planned. | Run faster-whisper locally on files the user supplies. Start with CPU INT8, keep the model in `models/`, and turn output segments into timed cues. Measure processing time on this PC before making performance claims. [faster-whisper](https://github.com/SYSTRAN/faster-whisper) |
| Anki flashcards | The local vocabulary database already holds word form, meanings, sentence, translation, video, and timestamp. | First export a UTF-8 tab-separated file for Anki Desktop import. Use a stable first field so reimport can update the same note. Treat direct AnkiConnect integration and `.apkg` export as later additions. [Anki text import](https://docs.ankiweb.net/importing/text-files.html) |
| Netflix, Disney+, and Prime Video | The extension currently injects into YouTube. These platforms remain roadmap work. | Evaluate one provider at a time using ordinary playback controls and captions available to the browser. A matching user-provided subtitle file is the timed fallback where supported. Full caption availability on these services is unverified and viewing can still require a subscription. |
| Hosted processing and storage | FastAPI and SQLite run locally. | Keep processing on the user’s machine and keep jobs, results, and model files inside the repository. A hosted product would require its own budget and approval. |

## Recommended starting point

Start with **Phase 9 local video plus SRT/VTT** once the YouTube learning workflow has had stable real use. Build a LinguaPlay player page with a video area and a transcript beside it, and retain the current extension panel for YouTube. Test the same timed fixture against the new local player for seek, loop, translation, and vocabulary save. Verify that changing files clears the old track and that selecting a video or subtitle sends no file data to a remote service.

Follow the [project plan](PROJECT_PLAN.md) for local transcription, platform adapters, and Anki. Anki text export is the smallest flashcard milestone because the vocabulary fields are already stored. Test a UTF-8 import and reimport in Anki Desktop. Verify library, model, and dictionary licenses separately before redistribution.

Using the unpacked extension and existing hardware keeps the proposed workflow free of new service fees. Local transcription uses CPU time, electricity, disk space, and a model download. Publishing on the Chrome Web Store requires a developer registration fee. [Chrome Web Store registration](https://developer.chrome.com/docs/webstore/register/)
