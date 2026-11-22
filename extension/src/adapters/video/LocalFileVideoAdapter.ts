import { GenericHTML5Adapter } from "./GenericHTML5Adapter";
import type { MediaInfo, VideoSnapshot } from "./VideoAdapter";

export class LocalFileVideoAdapter extends GenericHTML5Adapter {
  override readonly name = "LocalFileVideoAdapter";

  constructor(
    private readonly video: HTMLVideoElement,
    private readonly title: string,
    private readonly mediaId: string,
  ) {
    super(video.ownerDocument);
  }

  override detect(): boolean {
    return this.video.readyState >= HTMLMediaElement.HAVE_METADATA && !this.video.error;
  }

  override getVideo(): HTMLVideoElement {
    return this.video;
  }

  override getMediaInfo(): MediaInfo {
    return { platform: "Local file", title: this.title, mediaId: this.mediaId, url: null };
  }

  override getSnapshot(): VideoSnapshot {
    return { ...super.getSnapshot(), detected: this.detect() };
  }
}
