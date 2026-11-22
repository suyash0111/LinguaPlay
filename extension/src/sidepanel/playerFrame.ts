export interface PlayerFrame { tabId: number; documentId: string }

export async function findPlayerFrame(tabId: number, previous?: string): Promise<PlayerFrame | null> {
  const frames = await chrome.webNavigation.getAllFrames({ tabId }) ?? [];
  let reachable = false;
  const probes = await Promise.all(frames.map(async frame => {
    const { documentId, frameId } = frame;
    try {
      const probe = await chrome.tabs.sendMessage(tabId, { type: "LINGUAPLAY_PROBE" }, { documentId });
      if (typeof probe?.area !== "number") return null;
      reachable = true;
      return probe.detected && (probe.area > 0 || documentId === previous)
        ? { documentId, frameId, area: probe.area as number, playing: !!probe.playing } : null;
    } catch { return null; } // Restricted frames can coexist with a playable frame.
  }));
  const player = probes.filter(frame => frame !== null)
    .sort((a, b) => b.area - a.area || Number(b.playing) - Number(a.playing) || a.frameId - b.frameId)[0];
  if (!reachable) throw new Error("Allow LinguaPlay access to this video site and refresh the tab.");
  return player ? { tabId, documentId: player.documentId } : null;
}
