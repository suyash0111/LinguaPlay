import type { LookupWord } from "../shared/wordLookup";
import type { SaveWord } from "../shared/vocabulary";
import { WordLookupPopup } from "./WordLookupPopup";
import type { SubtitleAppearance, SubtitleCue, SubtitleDisplayMode } from "./models";


export interface SubtitleRenderTarget {
  render(cue: SubtitleCue | null): void;
}


export class SubtitleRenderer implements SubtitleRenderTarget {
  private readonly root: HTMLDivElement;
  private readonly originalLine: HTMLDivElement;
  private readonly translationLine: HTMLDivElement;
  private readonly wordPopup: WordLookupPopup | null;
  private cue: SubtitleCue | null = null;
  private originalLanguage = "";
  private translationLanguage = "";

  constructor(
    private readonly container: HTMLElement,
    private mode: SubtitleDisplayMode = "both",
    lookup?: LookupWord,
    saveWord?: SaveWord,
  ) {
    const documentRef = container.ownerDocument;
    this.root = documentRef.createElement("div");
    this.root.className = "linguaplay-subtitle";
    this.root.setAttribute("role", "region");
    this.root.setAttribute("aria-label", "LinguaPlay subtitles");
    this.root.setAttribute("aria-live", "polite");
    this.root.hidden = true;

    this.originalLine = documentRef.createElement("div");
    this.originalLine.className = "linguaplay-subtitle__original";
    this.originalLine.dir = "auto";

    this.translationLine = documentRef.createElement("div");
    this.translationLine.className = "linguaplay-subtitle__translation";
    this.translationLine.dir = "auto";
    this.translationLine.hidden = true;

    this.root.append(this.originalLine, this.translationLine);
    this.container.append(this.root);
    this.wordPopup = lookup ? new WordLookupPopup(this.root, lookup, saveWord) : null;
  }

  setDisplayMode(mode: SubtitleDisplayMode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.render(this.cue);
  }

  setLineLanguages(original: string, translation: string): void {
    this.originalLanguage = original;
    this.translationLanguage = translation;
    this.originalLine.lang = original;
    this.translationLine.lang = translation;
  }

  setAppearance(appearance: SubtitleAppearance): void {
    this.container.dataset.position = appearance.position ?? "bottom";
    this.root.dataset.fontSize = appearance.fontSize ?? "auto";
    this.root.dataset.fontWeight = appearance.fontWeight ?? "default";
    this.root.dataset.background = appearance.background ?? "dark";
    this.root.dataset.lineSpacing = appearance.lineSpacing ?? "standard";

    const firstLine = appearance.lineOrder === "translation-first"
      ? this.translationLine : this.originalLine;
    if (this.root.firstElementChild !== firstLine) this.root.prepend(firstLine);
  }

  render(cue: SubtitleCue | null): void {
    this.wordPopup?.close();
    this.cue = cue;
    const visibleCue = this.mode === "hidden" ? null : cue;
    const translation = this.mode === "original" ? "" : captionText(visibleCue?.translation);
    const original = this.mode === "translation" && translation ? "" : captionText(visibleCue?.original);
    const language = visibleCue?.language;
    this.originalLine.lang = language ?? this.originalLanguage;
    this.translationLine.lang = language === "de" ? "en" : language === "en" ? "de" : this.translationLanguage;

    if (visibleCue) this.root.dataset.cueId = visibleCue.id;
    else delete this.root.dataset.cueId;
    this.renderOriginal(original, visibleCue);
    this.originalLine.hidden = !original;
    this.translationLine.textContent = translation;
    this.translationLine.hidden = !translation;
    this.root.hidden = !original && !translation;
  }

  clear(): void {
    this.render(null);
  }

  destroy(): void {
    this.wordPopup?.close();
    this.root.remove();
  }

  getElement(): HTMLDivElement {
    return this.root;
  }

  private renderOriginal(text: string, cue: SubtitleCue | null): void {
    const popup = this.wordPopup;
    if (!text || !popup || !cue || (cue.language && cue.language !== "de")) {
      this.originalLine.textContent = text;
      return;
    }
    const documentRef = this.container.ownerDocument;
    const fragment = documentRef.createDocumentFragment();
    for (const { segment, index, isWordLike } of germanWords.segment(text)) {
      if (!isWordLike || !/\p{L}/u.test(segment)) {
        fragment.append(segment);
        continue;
      }
      const button = documentRef.createElement("button");
      button.type = "button";
      button.className = "linguaplay-subtitle__word";
      button.textContent = segment;
      button.title = `Look up ${segment}`;
      button.setAttribute("aria-haspopup", "dialog");
      button.setAttribute("aria-expanded", "false");
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        const start = Array.from(text.slice(0, index)).length;
        popup.open(button, { text, start, end: start + Array.from(segment).length }, cue);
      });
      button.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") event.stopPropagation();
      });
      fragment.append(button);
    }
    this.originalLine.replaceChildren(fragment);
  }
}

const germanWords = new Intl.Segmenter("de", { granularity: "word" });

function captionText(text?: string): string {
  return (text ?? "").replace(/[\u200B\uFEFF]/gu, "").split(/\r\n?|\n/u)
    .map(line => line.replace(/\s+/gu, " ").trim()).filter(Boolean).join("\n");
}

