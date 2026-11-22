import type { TranslationLanguage } from "../shared/translation";
import type { SubtitleCue } from "./models";

export function translationLanguage(code?: string): TranslationLanguage | undefined {
  const primary = code?.toLowerCase().split("-")[0];
  return primary === "de" || primary === "en" ? primary : undefined;
}

export async function detectSubtitleLanguage(cues: readonly SubtitleCue[]): Promise<TranslationLanguage | undefined> {
  const detector = globalThis.chrome?.i18n;
  if (!detector?.detectLanguage) return undefined;

  const sample = cues.slice(0, 40).map((cue) => cue.original.slice(0, 160)).join(" ").slice(0, 3200);
  if (!sample.trim()) return undefined;
  try {
    const result = await detector.detectLanguage(sample);
    const best = result.languages[0];
    if (result.isReliable && best && best.percentage >= 75) return translationLanguage(best.language);
  } catch {
    // The original language selector is still available.
  }
  return undefined;
}
