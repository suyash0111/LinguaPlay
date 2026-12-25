import { findActiveVideoAdapter, hasDedicatedPlayer } from "../adapters/video/AdapterRegistry";
import { visibleArea } from "../adapters/video/WebVideoAdapter";
import { attachAudioCaptions } from "./audioCaptionPort";
import type { VideoAdapter } from "../adapters/video/VideoAdapter";
import { findActiveSubtitleProvider } from "../adapters/subtitles/SubtitleProviderRegistry";
import type {
  ContentDiagnostics,
  ContentRequest,
  ContentResponse,
  VideoCommand,
} from "../shared/messages";
import type { LookupWordRequest, LookupWordResponse, WordSelection } from "../shared/wordLookup";
import type { SaveVocabularyRequest, SaveVocabularyResponse, VocabularyDraft } from "../shared/vocabulary";
import type { PlaybackBackendRequest, PlaybackShortcutKeys } from "../shared/learningPlayback";
import { SubtitleSession, type SubtitleSessionStatus } from "../subtitles/SubtitleSession";
import { defaultShortcuts, registerPlaybackShortcuts, validateShortcuts } from "./playbackShortcuts";
import type { TabStateResponse, TabStateUpdate } from "../shared/tabState";


let subtitleSession: SubtitleSession | null = null;
let subtitleStatus: SubtitleSessionStatus = {
  state: "idle",
  provider: "None",
  displayMode: "both",
  appearance: {},
  learning: { loop: false, canLoop: false, autoPause: "off", vocabularyUnavailable: false },
};
let shortcuts = defaultShortcuts;
let updatedShortcuts = false;

let currentAdapter: VideoAdapter | null = null;
let sessionTimer: number | undefined;
let requestedShortcuts = false;
let tabEnabled: boolean | undefined;
const audioConnections = new Set<() => void>();

function diagnostics(adapter: VideoAdapter | null): ContentDiagnostics {
  if (!adapter) {
    return {
      platform: "Unsupported or unavailable",
      adapter: "None",
      media: null,
      video: {
        detected: false,
        currentTime: 0,
        duration: 0,
        paused: true,
        playbackRate: 1,
      },
      subtitles: subtitleSession?.getStatus() ?? subtitleStatus,
      shortcuts,
    };
  }

  const media = adapter.getMediaInfo();
  return {
    platform: media.platform,
    adapter: adapter.name,
    media,
    video: adapter.getSnapshot(),
    subtitles: subtitleSession?.getStatus() ?? subtitleStatus,
    shortcuts,
  };
}

async function executeCommand(
  adapter: VideoAdapter,
  command: VideoCommand,
): Promise<void> {
  switch (command.command) {
    case "play":
      await adapter.play();
      break;
    case "pause":
      adapter.pause();
      break;
    case "seek":
      adapter.seek(command.seconds);
      break;
    case "setPlaybackRate":
      adapter.setPlaybackRate(command.rate);
      break;
  }
}

async function handleRequest(request: ContentRequest): Promise<ContentResponse> {
  const adapter = synchronizePlayer();

  if (request.type === "LINGUAPLAY_SET_PLAYBACK_SHORTCUTS") {
    shortcuts = validateShortcuts(request.keys);
    updatedShortcuts = true;
  }
  if (request.type === "LINGUAPLAY_LEARNING_COMMAND" &&
      !subtitleSession?.controlLearning(request.payload)) {
    return { ok: false, error: request.payload.command === "toggleLoop"
      ? "Move to an active subtitle cue to start a loop."
      : "No matching subtitle cue is available at this position." };
  }
  if (request.type === "LINGUAPLAY_VIDEO_COMMAND") {
    if (!adapter) {
      return { ok: false, error: "No supported video is currently detected." };
    }
    await executeCommand(adapter, request.payload);
  }
  if (request.type === "LINGUAPLAY_IMPORT_OPEN_TRACK") {
    if (!adapter || !subtitleSession) {
      return { ok: false, error: "No supported video is currently detected." };
    }
    subtitleSession.importOpenTrack();
    await subtitleSession.inferSourceLanguage();
  }
  if (request.type === "LINGUAPLAY_IMPORT_SUBTITLE_FILE") {
    if (!adapter || !subtitleSession) {
      return { ok: false, error: "No supported video is currently detected." };
    }
    const media = adapter.getMediaInfo();
    if ((media.mediaId ?? media.url) !== request.mediaKey) {
      return { ok: false, error: "The video changed. Select the subtitle file again." };
    }
    subtitleSession.importFile(request.filename, request.text);
    await subtitleSession.inferSourceLanguage();
  }
  if (request.type === "LINGUAPLAY_SET_SUBTITLE_DISPLAY" ||
      request.type === "LINGUAPLAY_UPDATE_SUBTITLE_APPEARANCE") {
    if (!adapter || !subtitleSession) {
      return { ok: false, error: "Open a supported video to change the subtitle display." };
    }
    if (request.type === "LINGUAPLAY_SET_SUBTITLE_DISPLAY") {
      subtitleSession.setDisplayMode(request.mode);
    } else {
      subtitleSession.updateAppearance(request.changes);
    }
  }
  if (request.type === "LINGUAPLAY_SET_SOURCE_LANGUAGE") {
    if (!adapter || !subtitleSession) throw new Error("Open a timed subtitle track first.");
    subtitleSession.setSourceLanguage(request.id, request.language);
  }
  if (request.type === "LINGUAPLAY_SELECT_ENGLISH_TRACK" || request.type === "LINGUAPLAY_SHOW_PREPARED_ENGLISH") {
    if (!adapter || !subtitleSession) throw new Error("Open a video to prepare its English subtitles.");
    if (request.type === "LINGUAPLAY_SELECT_ENGLISH_TRACK") {
      const media = adapter.getMediaInfo();
      if (request.mediaKey !== (media.mediaId ?? media.url)) throw new Error("The video changed. Prepare the current video.");
      await subtitleSession.selectTrackForEnglish();
    } else {
      subtitleSession.showPreparedEnglish(request.id);
    }
  }
  if (request.type === "LINGUAPLAY_GET_TRANSLATION_TRACK" ||
      request.type === "LINGUAPLAY_APPLY_TRANSLATIONS") {
    if (!adapter || !subtitleSession) {
      return { ok: false, error: "No supported video is currently detected." };
    }
    if (request.type === "LINGUAPLAY_GET_TRANSLATION_TRACK") {
      const translationTrack = subtitleSession.getTranslationTrack();
      return { ok: true, diagnostics: diagnostics(adapter), translationTrack };
    }
    subtitleSession.applyTranslations(request.id, request.translations);
  }

  return { ok: true, diagnostics: diagnostics(adapter) };
}

chrome.runtime.onMessage.addListener(
  (request: ContentRequest | TabStateUpdate | {type: "LINGUAPLAY_PROBE"} | {type: "LINGUAPLAY_RELEASE"}, _sender, sendResponse) => {
    if (request.type === "LINGUAPLAY_TAB_STATE_CHANGED") {
      applyTabState(request.enabled);
      sendResponse({ ok: true });
      return;
    }
    if (request.type === "LINGUAPLAY_PROBE") {
      const video = tabEnabled ? findActiveVideoAdapter()?.getVideo() : undefined;
      sendResponse({ detected: !!video, area: video ? visibleArea(video) : 0, playing: video && !video.paused });
      return;
    }
    if (request.type === "LINGUAPLAY_RELEASE") {
      releasePlayer();
      sendResponse({ ok: true });
      return;
    }
    if (!tabEnabled) {
      sendResponse({ ok: false, error: "LinguaPlay is turned off in this tab." });
      return;
    }
    void handleRequest(request)
      .then(sendResponse)
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : "Unknown content error";
        sendResponse({ ok: false, error: message });
      });
    return true;
  },
);

chrome.runtime.onConnect.addListener(port => {
  if (port.name !== "linguaplay-audio-captions") return;
  const adapter = synchronizePlayer();
  if (!adapter || !subtitleSession) { port.disconnect(); return; }
  const close = attachAudioCaptions(port, adapter, subtitleSession);
  if (close) {
    audioConnections.add(close);
    port.onDisconnect.addListener(() => { audioConnections.delete(close); });
  }
});

async function lookupWord(selection: WordSelection) {
  const message: LookupWordRequest = { type: "LINGUAPLAY_LOOKUP_WORD", selection };
  const response: LookupWordResponse = await chrome.runtime.sendMessage(message);
  if (!response.ok) throw new Error(response.error);
  return response.result;
}

async function saveVocabulary(draft: VocabularyDraft): Promise<void> {
  const message: SaveVocabularyRequest = { type: "LINGUAPLAY_SAVE_VOCABULARY", draft };
  const response: SaveVocabularyResponse = await chrome.runtime.sendMessage(message);
  if (!response.ok) throw new Error(response.error);
}

async function containsUnknown(text: string): Promise<boolean> {
  const message: PlaybackBackendRequest = { type: "LINGUAPLAY_CHECK_CUE_VOCABULARY", text };
  const response = await chrome.runtime.sendMessage(message);
  if (!response?.ok || typeof response.value !== "boolean") throw new Error("Vocabulary check unavailable.");
  return response.value;
}

registerPlaybackShortcuts(window, () => shortcuts, (action) => {
  const adapter = currentAdapter;
  const video = adapter?.getVideo();
  if (!adapter || !video || !visibleArea(video) || adapter.isAdPlaying?.()) return false;
  if (action === "previous" || action === "replay" || action === "next") {
    return subtitleSession?.controlLearning({ command: "jumpToCue", direction: action }) ?? false;
  } else if (action === "togglePlay") {
    if (adapter.getSnapshot().paused) void adapter.play().catch(() => undefined);
    else adapter.pause();
  } else {
    adapter.setPlaybackRate({ slow: 0.75, normal: 1, fast: 1.25 }[action]);
  }
  return true;
});

function synchronizePlayer(): VideoAdapter | null {
  if (!tabEnabled) return null;
  const videoAdapter = findActiveVideoAdapter();
  if (sessionTimer === undefined) sessionTimer = window.setInterval(synchronizePlayer, 1000);
  if (currentAdapter === videoAdapter) return currentAdapter;
  subtitleSession?.stop();
  subtitleSession = null;
  currentAdapter = videoAdapter;
  const video = videoAdapter?.getVideo();
  if (!video || !videoAdapter) return null;
  if (!requestedShortcuts) {
    requestedShortcuts = true;
    const request: PlaybackBackendRequest = { type: "LINGUAPLAY_GET_PLAYBACK_SHORTCUTS" };
    void chrome.runtime.sendMessage(request).then((result) => {
      if (!updatedShortcuts && result?.ok && result.value) shortcuts = validateShortcuts(result.value);
    }).catch(() => undefined);
  }
  subtitleSession = new SubtitleSession(
    videoAdapter,
    findActiveSubtitleProvider(video),
    (status) => {
      subtitleStatus = status;
    },
    document,
    window,
    lookupWord,
    saveVocabulary,
    containsUnknown,
  );
  void subtitleSession.start();
  return videoAdapter;
}

function releasePlayer() {
  window.clearInterval(sessionTimer);
  sessionTimer = undefined;
  subtitleSession?.stop();
  subtitleSession = null;
  currentAdapter = null;
  audioConnections.forEach(close => close());
  audioConnections.clear();
}

function applyTabState(enabled: boolean) {
  if (tabEnabled === enabled) return;
  tabEnabled = enabled;
  if (!enabled) releasePlayer();
  else if (window === window.top && hasDedicatedPlayer()) synchronizePlayer();
}

void chrome.runtime.sendMessage({ type: "LINGUAPLAY_GET_TAB_STATE" }).then((response: TabStateResponse) => {
  if (tabEnabled === undefined && response?.ok) applyTabState(response.enabled);
}).catch(() => undefined);
