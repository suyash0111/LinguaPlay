import { BackendClient } from "../api/BackendClient";
import type { SaveVocabularyRequest, SaveVocabularyResponse } from "../shared/vocabulary";
import type { LookupWordRequest, LookupWordResponse } from "../shared/wordLookup";
import type { PlaybackBackendRequest } from "../shared/learningPlayback";
import { createBackendStarter } from "./backendStartup";
import { isTabEnabled, tabStateKey, type TabStateRequest, type TabStateResponse, type TabStateUpdate } from "../shared/tabState";

const backend = new BackendClient();
const startBackend = createBackendStarter(backend);

chrome.runtime.onInstalled.addListener(() => {
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });
});

chrome.action.onClicked.addListener(tab => {
  if (tab.id === undefined) return;
  void chrome.sidePanel.open({ windowId: tab.windowId });
  void isTabEnabled(tab.id).then(enabled => {
    if (enabled) return startBackend();
  }).catch(error => console.warn("LinguaPlay backend startup:", error));
});

chrome.tabs.onRemoved.addListener(tabId => {
  void chrome.storage.session.remove(tabStateKey(tabId));
});

chrome.runtime.onMessage.addListener((message: TabStateRequest, sender, respond: (response: TabStateResponse) => void) => {
  if (message.type === "LINGUAPLAY_GET_TAB_STATE" && sender.tab?.id !== undefined) {
    void isTabEnabled(sender.tab.id).then(enabled => respond({ ok: true, enabled }),
      () => respond({ ok: false, error: "Could not read the tab’s LinguaPlay setting." }));
    return true;
  }
  if (message.type !== "LINGUAPLAY_SET_TAB_STATE" ||
      sender.url !== chrome.runtime.getURL("sidepanel.html") ||
      !Number.isInteger(message.tabId) || typeof message.enabled !== "boolean") return;
  void setTabEnabled(message.tabId, message.enabled).then(() => respond({ ok: true, enabled: message.enabled }),
    () => respond({ ok: false, error: "Could not change LinguaPlay’s setting for this tab." }));
  return true;
});

async function setTabEnabled(tabId: number, enabled: boolean) {
  const key = tabStateKey(tabId);
  if (enabled) await chrome.storage.session.remove(key);
  else await chrome.storage.session.set({ [key]: true });
  const update: TabStateUpdate = { type: "LINGUAPLAY_TAB_STATE_CHANGED", enabled };
  // Broadcast to all frames. Future frames read the setting before initializing.
  await chrome.tabs.sendMessage(tabId, update).catch(() => undefined);
  if (enabled) void startBackend().catch(error => console.warn("LinguaPlay backend startup:", error));
}

chrome.runtime.onMessage.addListener((message: PlaybackBackendRequest, sender, respond) => {
  if (!sender.tab) return;
  const request = message.type === "LINGUAPLAY_CHECK_CUE_VOCABULARY"
    ? backend.checkCueVocabulary(message.text)
    : message.type === "LINGUAPLAY_GET_PLAYBACK_SHORTCUTS" ? backend.loadPlaybackShortcuts() : null;
  if (!request) return;
  void request.then((value) => respond({ ok: true, value }), () => respond({ ok: false }));
  return true;
});

chrome.runtime.onMessage.addListener((message: LookupWordRequest, sender, respond: (response: LookupWordResponse) => void) => {
  if (message.type !== "LINGUAPLAY_LOOKUP_WORD" || !sender.tab) return;
  void backend.lookupGerman(message.selection).then(
    (result) => respond({ ok: true, result }),
    (error: unknown) => respond({
      ok: false, error: error instanceof Error ? error.message : "Local word lookup failed.",
    }),
  );
  return true;
});

chrome.runtime.onMessage.addListener((message: SaveVocabularyRequest, sender, respond: (response: SaveVocabularyResponse) => void) => {
  if (message.type !== "LINGUAPLAY_SAVE_VOCABULARY" || !sender.tab) return;
  void backend.saveVocabulary(message.draft).then(() => {
    respond({ ok: true });
    void chrome.runtime.sendMessage({ type: "LINGUAPLAY_VOCABULARY_SAVED" }).catch(() => undefined);
  }, (error: unknown) => respond({
    ok: false, error: error instanceof Error ? error.message : "Could not save the word.",
  }));
  return true;
});

