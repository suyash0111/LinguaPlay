import { attachAudioCaptions } from "./audioCaptionPort";
import type { VideoAdapter } from "../adapters/video/VideoAdapter";
import type { SubtitleSession } from "../subtitles/SubtitleSession";

it("observes user seeks and rate changes without driving playback or disconnecting", () => {
  const video = document.createElement("video");
  document.body.append(video);
  Object.defineProperties(video, { readyState: { value: 4 }, paused: { value: false } });
  const play = vi.spyOn(video, "play");
  const pause = vi.spyOn(video, "pause");
  const output = { add: vi.fn(), refresh: vi.fn(), close: vi.fn() };
  const adapter = { getMediaInfo: () => ({ mediaId: "movie" }), getVideo: () => video } as VideoAdapter;
  const session = { beginAudioCaptions: () => output, getStatus: () => ({ state: "listening" }) } as unknown as SubtitleSession;
  const message = vi.fn(), disconnect = vi.fn(), close = vi.fn(), postMessage = vi.fn();
  const port = { onMessage: { addListener: message }, onDisconnect: { addListener: close },
    disconnect, postMessage } as unknown as chrome.runtime.Port;
  const stop = attachAudioCaptions(port, adapter, session);
  const receive = message.mock.calls[0][0];
  try {
    receive({ type: "start", key: "movie" });
    const firstEpoch = postMessage.mock.lastCall![0].epoch;
    for (const [time, rate] of [[25, 2], [2, 0.5], [50, 1.5]]) {
      video.currentTime = time;
      video.dispatchEvent(new Event("seeking"));
      video.dispatchEvent(new Event("seeked"));
      video.playbackRate = rate;
      video.dispatchEvent(new Event("ratechange"));
      expect(postMessage.mock.lastCall![0]).toMatchObject({ playing: true, position: time, rate });
    }
    const track = { id: "old", cues: [] };
    receive({ type: "caption", epoch: firstEpoch, track });
    expect(output.add).toHaveBeenLastCalledWith(track, false);
    expect(video.currentTime).toBe(50);
    expect(disconnect).not.toHaveBeenCalled();
    stop?.();
    stop?.();
    expect(disconnect).toHaveBeenCalledOnce();
    expect(output.close).toHaveBeenCalledOnce();
    receive({ type: "caption", epoch: firstEpoch, track });
    expect(output.add).toHaveBeenCalledTimes(1);
  } finally { close.mock.calls[0][0](); video.remove(); }
  expect(play).not.toHaveBeenCalled();
  expect(pause).not.toHaveBeenCalled();
});
