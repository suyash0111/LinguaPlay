import type { SubtitleProvider } from "./SubtitleProvider";
import { YouTubeSubtitleProvider } from "./youtube/YouTubeSubtitleProvider";
import { WebSubtitleProvider } from "./WebSubtitleProvider";


export function findActiveSubtitleProvider(video: HTMLVideoElement): SubtitleProvider {
  const dedicated = new YouTubeSubtitleProvider();
  return dedicated.isAvailable() ? dedicated : new WebSubtitleProvider(video);
}

