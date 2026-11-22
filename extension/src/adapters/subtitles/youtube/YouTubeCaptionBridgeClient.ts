import {
  YOUTUBE_CAPTION_BRIDGE_CHANNEL,
  type YouTubeBridgeRequest,
  type YouTubeBridgeResponse,
  type YouTubeBridgeTrack,
} from "./bridge-types";


export interface YouTubeCaptionBridge {
  requestTracks(): Promise<YouTubeBridgeTrack[]>;
}


export class YouTubeCaptionBridgeClient implements YouTubeCaptionBridge {
  private injection: Promise<void> | null = null;

  constructor(
    private readonly windowRef: Window = window,
    private readonly documentRef: Document = document,
    private readonly timeoutMs = 3000,
  ) {}

  async requestTracks(): Promise<YouTubeBridgeTrack[]> {
    await this.ensureInjected();
    const requestId = crypto.randomUUID();

    return new Promise<YouTubeBridgeTrack[]>((resolve, reject) => {
      const timeout = this.windowRef.setTimeout(() => {
        cleanup();
        reject(new Error("YouTube caption metadata request timed out."));
      }, this.timeoutMs);

      const onMessage = (event: MessageEvent<unknown>) => {
        if (
          event.source !== this.windowRef ||
          event.origin !== this.windowRef.location.origin ||
          !isBridgeResponse(event.data) ||
          event.data.requestId !== requestId
        ) {
          return;
        }
        cleanup();
        resolve(event.data.tracks);
      };

      const cleanup = () => {
        this.windowRef.clearTimeout(timeout);
        this.windowRef.removeEventListener("message", onMessage);
      };

      this.windowRef.addEventListener("message", onMessage);
      const request: YouTubeBridgeRequest = {
        channel: YOUTUBE_CAPTION_BRIDGE_CHANNEL,
        type: "request-tracks",
        requestId,
      };
      this.windowRef.postMessage(request, this.windowRef.location.origin);
    });
  }

  private ensureInjected(): Promise<void> {
    if (this.injection) return this.injection;
    const existing = this.documentRef.getElementById("linguaplay-youtube-page-bridge");
    if (existing) return Promise.resolve();

    this.injection = new Promise<void>((resolve, reject) => {
      const script = this.documentRef.createElement("script");
      script.id = "linguaplay-youtube-page-bridge";
      script.src = chrome.runtime.getURL("assets/youtube-page-bridge.js");
      script.addEventListener("load", () => resolve(), { once: true });
      script.addEventListener(
        "error",
        () => reject(new Error("Unable to initialize YouTube caption discovery.")),
        { once: true },
      );
      (this.documentRef.head ?? this.documentRef.documentElement).append(script);
    });
    return this.injection;
  }
}

function isBridgeResponse(value: unknown): value is YouTubeBridgeResponse {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<YouTubeBridgeResponse>;
  return (
    candidate.channel === YOUTUBE_CAPTION_BRIDGE_CHANNEL &&
    candidate.type === "tracks" &&
    typeof candidate.requestId === "string" &&
    Array.isArray(candidate.tracks)
  );
}

