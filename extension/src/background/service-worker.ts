import { BackendClient } from "../api/BackendClient";
import type { SaveVocabularyRequest, SaveVocabularyResponse } from "../shared/vocabulary";
import type { LookupWordRequest, LookupWordResponse } from "../shared/wordLookup";
import type { PlaybackBackendRequest } from "../shared/learningPlayback";

const backend = new BackendClient();

chrome.runtime.onInstalled.addListener(() => {
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });
});

chrome.action.onClicked.addListener(tab => {
  if (tab.id !== undefined) void chrome.sidePanel.open({ windowId: tab.windowId });
});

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

