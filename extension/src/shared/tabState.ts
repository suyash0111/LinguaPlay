export type TabStateRequest =
  | { type: "LINGUAPLAY_GET_TAB_STATE" }
  | { type: "LINGUAPLAY_SET_TAB_STATE"; tabId: number; enabled: boolean };

export type TabStateUpdate = { type: "LINGUAPLAY_TAB_STATE_CHANGED"; enabled: boolean };
export type TabStateResponse = { ok: true; enabled: boolean } | { ok: false; error: string };

export function tabStateKey(tabId: number) {
  return `linguaplay.disabled-tab.${tabId}`;
}

export async function isTabEnabled(tabId: number): Promise<boolean> {
  const key = tabStateKey(tabId);
  return (await chrome.storage.session.get(key))[key] !== true;
}
