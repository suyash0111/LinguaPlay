import { YOUTUBE_CAPTION_BRIDGE_CHANNEL, type YouTubeBridgeResponse } from "./bridge-types";
import "./page-bridge";

const previousUrl = window.location.href;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.replaceChildren();
  window.history.replaceState(null, "", previousUrl);
});

describe("YouTube caption metadata after navigation", () => {
  it("uses the active player's tracks when the initial response belongs to another video", () => {
    window.history.replaceState(null, "", "/watch?v=second");
    vi.stubGlobal("ytInitialPlayerResponse", playerResponse("first", "en"));

    const player = document.createElement("div");
    player.id = "movie_player";
    Object.assign(player, { getPlayerResponse: () => playerResponse("second", "de") });
    document.body.append(player);

    expect(requestTracks()).toEqual([
      expect.objectContaining({
        language: "de",
        baseUrl: "https://www.youtube.com/api/timedtext?v=second&lang=de",
      }),
    ]);
  });

  it("ignores the previous video's metadata when there is no response for the active video", () => {
    window.history.replaceState(null, "", "/watch?v=second");
    vi.stubGlobal("ytInitialPlayerResponse", playerResponse("first", "en"));

    expect(requestTracks()).toEqual([]);
  });

  it("still reads matching inline metadata on an initial page load", () => {
    window.history.replaceState(null, "", "/watch?v=second");
    const script = document.createElement("script");
    script.textContent = `var ytInitialPlayerResponse = ${JSON.stringify(playerResponse("second", "de"))};`;
    document.body.append(script);

    expect(requestTracks()).toEqual([expect.objectContaining({ language: "de" })]);
  });
});

function requestTracks() {
  const postMessage = vi.spyOn(window, "postMessage").mockImplementation(() => undefined);
  window.dispatchEvent(new MessageEvent("message", {
    source: window,
    origin: window.location.origin,
    data: {
      channel: YOUTUBE_CAPTION_BRIDGE_CHANNEL,
      type: "request-tracks",
      requestId: "test-request",
    },
  }));
  return (postMessage.mock.calls[0][0] as YouTubeBridgeResponse).tracks;
}

function playerResponse(videoId: string, language: string) {
  return {
    videoDetails: { videoId },
    captions: {
      playerCaptionsTracklistRenderer: {
        captionTracks: [{
          languageCode: language,
          baseUrl: `https://www.youtube.com/api/timedtext?v=${videoId}&lang=${language}`,
        }],
      },
    },
  };
}
