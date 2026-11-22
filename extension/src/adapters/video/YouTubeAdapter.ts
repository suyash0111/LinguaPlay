import { GenericHTML5Adapter } from "./GenericHTML5Adapter";
import type { MediaInfo } from "./VideoAdapter";


export class YouTubeAdapter extends GenericHTML5Adapter {
  readonly name: string = "YouTubeAdapter";

  constructor(
    documentRef: Document = document,
    private readonly locationRef: Location = window.location,
  ) {
    super(documentRef);
  }

  matchesSite(): boolean { return this.locationRef.hostname === "www.youtube.com"; }

  detect(): boolean { return this.matchesSite() && this.getVideo() !== null; }

  getVideo(): HTMLVideoElement | null {
    return (
      this.documentRef.querySelector<HTMLVideoElement>("video.html5-main-video") ??
      super.getVideo()
    );
  }

  getOverlayHost(): HTMLElement | null {
    return (
      this.documentRef.querySelector<HTMLElement>(".html5-video-player") ??
      super.getOverlayHost()
    );
  }

  getMediaInfo(): MediaInfo {
    const query = new URLSearchParams(this.locationRef.search);
    return {
      platform: "YouTube",
      mediaId: query.get("v") ?? undefined,
      title: this.documentRef.title.replace(/\s+-\s+YouTube$/, "") || "YouTube video",
      url: this.locationRef.href,
    };
  }

  isAdPlaying(): boolean {
    return this.getOverlayHost()?.matches(".ad-showing, .ad-interrupting") ?? false;
  }
}
