# LinguaPlay

LinguaPlay is a Chrome and Edge extension for learning German and English with video. It adds bilingual subtitles, cue-based playback controls, and a vocabulary notebook to web videos and local files. Speech recognition, translation, and vocabulary storage run on your Windows PC.

## Features

- **Bilingual subtitles** with local German–English translation for timed tracks, adjustable subtitle styling, and SRT/VTT import.
- **Audio captions** for supported web players and local video files using faster-whisper. Web caption generation keeps playback running and retains generated cues for replay. Newly heard speech takes time to recognize and translate.
- **Playback practice** with repeat, cue navigation, speed controls, and auto-pause for timed subtitles.
- **Vocabulary notebook** with German word lookup and saved sentence context.

The extension uses React and TypeScript. Its FastAPI backend listens on `127.0.0.1:8765` and uses SQLite for vocabulary, shortcuts, and cached translations. See the [project plan and acceptance records](docs/PROJECT_PLAN.md) for tested workflows and platform limits.

## Repository layout

```text
LinguaPlay/
├── extension/       Manifest V3 extension and side panel
├── backend/         FastAPI application and tests
├── data/            Local SQLite database
├── cache/           Local setup and test files
├── models/          Optional local translation model
├── docs/            Architecture, roadmap, and acceptance records
└── scripts/         Setup, build, run, and verification commands
```

## Prerequisites

- Windows 10 or 11
- Chrome or Edge 116+
- Node.js 20+
- npm 10+
- Python 3.11+

No paid API, cloud account, Whisper model, Ollama model, or Anki installation is required for Phase 0–1.

## One-time setup

From PowerShell in the repository root:

```powershell
.\scripts\setup.ps1
```

If Python is installed but is not available as `python`, pass its executable explicitly:

```powershell
.\scripts\setup.ps1 -PythonExecutable "C:\Path\To\python.exe"
```

## Run the backend

```powershell
.\scripts\start-backend.ps1
```

Confirm it is healthy at `http://127.0.0.1:8765/health`. API documentation is available at `http://127.0.0.1:8765/docs` while the backend is running.

## Build and load the extension

```powershell
.\scripts\build-extension.ps1
```

Then:

1. Open `chrome://extensions` or `edge://extensions`.
2. Enable **Developer mode**.
3. Choose **Load unpacked**.
4. Select the `extension/dist` directory inside this repository.
5. Open a web video and refresh that tab once. Give LinguaPlay site access when Chrome or Edge prompts.
6. Click the LinguaPlay toolbar action to open its side panel.

The panel shows the detected player, current time, backend connection, and database readiness. Its play, pause, `-5 sec`, and `+5 sec` controls act on the detected video.

### Start the backend from the toolbar on Windows

After building the extension, register the local launcher once from PowerShell in the repository root.

```powershell
.\scripts\setup-auto-start.ps1
```

Reload LinguaPlay on the browser's Extensions page. Clicking the LinguaPlay toolbar icon opens the side panel and starts the backend if needed, including after a Windows restart. Wait for **Local system** to show **Connected**. For an unpacked installation with a different extension ID, pass `-ExtensionId` with the ID shown on the Extensions page.

The launcher is registered for the current Windows user and runs only on demand. Startup errors are recorded in `cache/backend-autostart.log`. To remove the launcher registration, run `.\scripts\setup-auto-start.ps1 -Unregister`.

## Study on a streaming website

Open the movie or episode, start playback, and open LinguaPlay. On ordinary HTTP and HTTPS pages the panel looks for a visible HTML video, including videos in embedded frames and open shadow trees. The largest visible player takes priority. Browser site access must cover the embedded player's site as well.

LinguaPlay loads timed cues from readable native subtitle files. **Both** can translate German or English timed cues using the local backend. For live caption streams, enable subtitles in the site's player. Netflix and Prime Video also have support for reading recognizable on-screen caption elements. Live CC mirrors the currently displayed line. For bilingual captions, cue replay, and looping on a player offering only live or unreadable captions, select **Import SRT or VTT** and choose a file matching the edition you are watching.

Compatibility depends on the player. Custom players can hide the video or caption text, and browser-managed video-only fullscreen can hide page overlays. Return to the embedded player view if the overlay disappears in fullscreen. The unpacked extension has been exercised on a cross-origin embedded video and a captionless video in Edge. Netflix and Prime Video caption selectors have fixture coverage; signed-in playback on those services still needs verification.

## Use YouTube subtitles

For timed learning, expand the video description, choose **Show transcript**, wait for timestamped rows, and select **Use open transcript** in LinguaPlay. Clear any transcript search first. Transcript timing is approximate because the visible rows only show start times. You can close the transcript panel after importing. Turn off YouTube's CC if its text overlaps the imported overlay.

For exact timing, choose **Import SRT or VTT** in the side panel and select a matching UTF-8 subtitle file up to 2 MiB. The extension reads the file locally and uses its start and end times. The imported track clears when you switch videos or refresh the page.

When the side panel shows **Live CC**, enable YouTube's **CC** to mirror the current caption in the LinguaPlay overlay. Automatic full-track loading is a [follow-up](docs/PHASE_3_ACCEPTANCE.md#follow-up-for-automatic-full-track-captions).

## Study with a local video

Build and reload LinguaPlay, then select **Open local player** in its side panel. In the new tab, select **Open video** and choose a file your browser can play. Select **Import SRT or VTT** to add a matching subtitle file. Click a timestamped transcript row to seek to that cue. Opening another video clears the imported subtitles.

Local playback, subtitle import, cue jumps, and loops work with the video and subtitle files selected in the browser. The local backend supplies German translation, lookup, saved vocabulary, and persistent shortcuts. Use the updated backend for vocabulary saves from local files. Saved local entries include the filename and cue timestamp.

## Generate subtitles from a local video's audio

For a fresh install of local speech recognition, run this once from the repository root and restart the backend.

```powershell
.\scripts\setup-transcription.ps1
```

In **Open local player**, open a video file and click **Generate subtitles**. The browser sends the selected file to the LinguaPlay backend on `127.0.0.1`. The backend transcribes its first audio track locally and discards the temporary media when processing ends. Files can be up to 2 GiB and two hours. The transcript lists timed cues that you can click to seek. With **Both** selected, speech detected as German or English automatically gets the other language locally.

## Prepare English subtitles before playback

With the video paused, select **Prepare English before playback** in the side panel. LinguaPlay uses the loaded timed track or looks for a readable German or English track. It translates German cues locally and preserves each cue’s start and end times. If a timed English track is already available, LinguaPlay displays it directly. Wait for **English subtitles ready**, then press **Play**.

On YouTube, open the German transcript if the player’s timed track is unavailable. Transcript timing is approximate. Where the site only provides live captions, import a matching German or English SRT/VTT file before preparing. For a video file on your computer, use **Open local player** and generate subtitles before playing the file.

## Generate captions while a web video plays

Reload the unpacked extension, refresh the video page, and click the **LinguaPlay toolbar icon on that tab**. Under **Subtitles**, select **Both**, choose **German** or **English** for the spoken audio if you know it, and select **Generate captions from tab audio**. Use **Detect from speech** if the spoken language varies. Keep the side panel open. The original speech appears first, followed by its English or German translation when the corresponding model is installed.

The video plays continuously while LinguaPlay listens. Audio mode displays the speech it recognizes and restores any previously loaded timed subtitle track when you stop. If the site draws its own captions too, turn off its CC to display just the extension’s audio captions. Each audio window carries its position and playback rate. Newly heard speech needs processing time on the first pass. On replay, the available lines follow their original video timestamps. If you jump ahead, listening continues from the new position.

Short pauses help LinguaPlay process speech sooner. It also brings up quiet clips and uses speech detection to focus on dialogue. Voices under a soundtrack or competing with each other can still be missed. For labels such as music, sound effects, and off-screen speakers, use an available closed-caption track that includes those details.

**Stop listening to tab audio** ends capture and leaves the generated cues available for replay. To stop capture and remove LinguaPlay’s subtitles and shortcuts, choose **Turn off LinguaPlay in this tab**. Use **Turn on LinguaPlay in this tab** to resume using the extension. The setting lasts while the tab is open. Playback is controlled by the original video player.

For precise first-pass timing or timestamps you have specified yourself, use **Import SRT or VTT** with a matching timed file. Browser or player restrictions can result in silent audio.

The local speech model comes from `scripts/setup-transcription.ps1` and both translation directions come from `scripts/setup-translation.ps1`. Start or restart the local backend before using audio captions.

## Show German and English subtitles together

For a fresh installation, run the optional one-time setup from the repository root. It installs the translation runtime into `.venv` and downloads both Argos translation models into `models`.

```powershell
.\scripts\setup-translation.ps1
```

Start or restart the backend with `.\scripts\start-backend.ps1`. Reload LinguaPlay on Chrome's Extensions page after building it, then refresh the YouTube tab. Open the video's transcript and click **Use open transcript**, or import a matching SRT or VTT file. In the side panel, **Both** automatically adds the missing language once the source has been identified. Check **Original caption language** and select German or English if it is blank or incorrect. You can also start translation with **Add German subtitles** or **Add English subtitles**. In the local video player, use that button after importing the file.

The backend translates each cue locally and stores results in `data/linguaplay.db` for reuse. The original line stays visible while translation runs. With English-only captions, the German line is a machine translation of those captions. Choose the German transcript in YouTube when it is available for wording that follows the original German. Use a timed transcript or subtitle file for bilingual playback.

## Choose which subtitle lines to show

Under **Subtitles** in the side panel, set **Subtitle display** to **Original**, **Translation only**, **Both**, or **Hidden**. The change takes effect even while the video is paused. **Translation only** shows the original until the translation is ready. **Hidden** hides LinguaPlay's overlay while the track stays in sync. Use the player's CC button to control its own captions when using an imported track.

Expand **Subtitle appearance** to change the font size, font weight, vertical position, background, line spacing, or which line comes first. Changes apply to the current cue while the video is paused or playing.

Display and appearance choices stay in effect as you switch videos or subtitle tracks in the same tab. Reloading the page starts a new session with the default appearance and **Both** mode. See the [Phase 5 acceptance record](docs/PHASE_5_ACCEPTANCE.md).

## Look up German subtitle words

Run the one-time setup from the repository root, then restart the backend.

```powershell
.\scripts\setup-dictionary.ps1
```

On a timed German track, show the original line and click an underlined word. LinguaPlay pauses the video and shows the dictionary form, part of speech, grammar, and English meanings when available. Use **Close** or **Esc** to return focus to the word. You can also use **Tab** and **Enter** to look up words by keyboard. Choose a German source when importing subtitles with unknown language metadata.

Lookup uses the installed spaCy German model and a local FreeDict index. When FreeDict has no entry, the popup can show a machine translation from the optional German-to-English model. See the [Phase 6 acceptance record](docs/PHASE_6_ACCEPTANCE.md).

## Save vocabulary with subtitle context

Click a subtitle word, then select **Save word** in its lookup. **Vocabulary** in the side panel shows the dictionary form, saved spelling and meanings, original subtitle, translated subtitle when available, and the video, cue start time, and save date.

**Seen** counts distinct saved occurrences of a word. Saving the same occurrence again keeps the count steady and can fill in a missing subtitle translation. Open **Earlier contexts** to review prior saves of the same word. The backend stores vocabulary in `data/linguaplay.db`. See the [Phase 7 acceptance record](docs/PHASE_7_ACCEPTANCE.md).

## Practice with subtitle cues

Open **Learning playback** in the side panel after loading timed subtitles. **Previous cue**, **Replay cue**, and **Next cue** jump to cue starts and keep the current play or pause state. **Loop current cue** repeats the active cue until you stop the loop or seek outside it.

Auto-pause can hold the completed cue after every cue, after cues with at least 12 words, or after a cue for which the local German vocabulary check finds an unsaved word. Vocabulary mode compares surface forms and dictionary forms against saved words. A cue plays through if its check is still pending or the model is unavailable. Looping takes priority when enabled. Auto-pause starts off on a fresh page.

With the video page focused, use **A**, **S**, and **D** for previous, replay, and next, **Space** for play or pause, and **1**, **2**, and **3** for **0.75×**, **1×**, and **1.25×** speed. You can change these under **Keyboard shortcuts**. Saved shortcuts use the local database and reload with the page when the backend is available. The defaults work when the backend is offline. See the [Phase 8 acceptance record](docs/PHASE_8_ACCEPTANCE.md).

## Run all automated checks

```powershell
.\scripts\check.ps1
```

The script runs backend lint/tests plus extension type-checking, unit tests, and the production build.

## Product boundaries

LinguaPlay only interacts with legitimate browser playback controls, browser-visible captions, user-provided subtitle files, and local/unprotected media. It does not decrypt DRM, extract protected keys, rip protected streams, or bypass platform access controls.

See [Project plan](docs/PROJECT_PLAN.md) for the implementation sequence and architectural constraints.
