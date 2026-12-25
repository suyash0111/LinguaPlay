import { SubtitleRenderer } from "./SubtitleRenderer";
import type { WordLookupResult } from "../shared/wordLookup";


describe("SubtitleRenderer", () => {
  it("cleans uneven spacing while preserving speaker line breaks", () => {
    const renderer = new SubtitleRenderer(document.createElement("div"));
    renderer.render({
      id: "mixed", start: 1, end: 2, language: "en",
      original: "  – Listen.\r\n\r\n\t – I hear you.  ",
      translation: " \uFEFF– Hör\tzu.\n\n– Ich höre dich. ",
    });
    const [original, translation] = Array.from(renderer.getElement().children);
    expect(original.textContent).toBe("– Listen.\n– I hear you.");
    expect(translation.textContent).toBe("– Hör zu.\n– Ich höre dich.");
    expect(translation.getAttribute("lang")).toBe("de");
  });
  it("renders original and translated text using safe text content", () => {
    const container = document.createElement("div");
    const renderer = new SubtitleRenderer(container);

    renderer.render({
      id: "cue-1",
      start: 1,
      end: 2,
      original: "<script>not markup</script>",
      translation: "Safe translation",
    });

    const element = renderer.getElement();
    expect(element.hidden).toBe(false);
    expect(element.dataset.cueId).toBe("cue-1");
    expect(element.querySelector("script")).toBeNull();
    expect(element.textContent).toContain("<script>not markup</script>");
    expect(element.textContent).toContain("Safe translation");
  });

  it("clears and destroys its own rendering root", () => {
    const container = document.createElement("div");
    const renderer = new SubtitleRenderer(container);
    renderer.render({ id: "cue", start: 0, end: 1, original: "Visible" });

    renderer.clear();
    expect(renderer.getElement().hidden).toBe(true);
    renderer.destroy();
    expect(container.children).toHaveLength(0);
  });

  it("switches the current cue between all four display modes immediately", () => {
    const renderer = new SubtitleRenderer(document.createElement("div"));
    const root = renderer.getElement();
    renderer.render({ id: "cue", start: 1, end: 2, original: "Hallo", translation: "Hello" });
    expect(root.textContent).toBe("HalloHello");
    renderer.setDisplayMode("translation");
    expect(root.textContent).toBe("Hello");
    renderer.setDisplayMode("original");
    expect(root.textContent).toBe("Hallo");
    renderer.setDisplayMode("hidden");
    expect(root.hidden).toBe(true);
    expect(root.textContent).toBe("");
    renderer.setDisplayMode("both");
    expect(root.hidden).toBe(false);
    expect(root.textContent).toBe("HalloHello");
  });

  it("shows original text until translation is available and clears cues normally", () => {
    const renderer = new SubtitleRenderer(document.createElement("div"), "translation");
    const root = renderer.getElement();
    const cue = { id: "cue", start: 1, end: 2, original: "Hallo" };
    renderer.render(cue);
    expect(root.textContent).toBe("Hallo");
    renderer.render({ ...cue, translation: "Hello" });
    expect(root.textContent).toBe("Hello");
    renderer.clear();
    renderer.setDisplayMode("both");
    expect(root.hidden).toBe(true);
    expect(root.textContent).toBe("");
  });

  it("updates a visible cue's appearance and places the translation first in reading order", () => {
    const container = document.createElement("div");
    const renderer = new SubtitleRenderer(container);
    renderer.render({ id: "cue", start: 1, end: 2, original: "Hallo", translation: "Hello" });
    renderer.setAppearance({
      fontSize: "large",
      fontWeight: "bold",
      position: "top",
      background: "none",
      lineSpacing: "wide",
      lineOrder: "translation-first",
    });

    const root = renderer.getElement();
    expect(container.dataset.position).toBe("top");
    expect(root.dataset).toMatchObject({
      fontSize: "large", fontWeight: "bold", background: "none", lineSpacing: "wide",
      cueId: "cue",
    });
    expect(Array.from(root.children, (line) => line.textContent)).toEqual(["Hello", "Hallo"]);

    renderer.setDisplayMode("translation");
    expect(root.textContent).toBe("Hello");
    renderer.setAppearance({});
    expect(root.firstElementChild?.className).toBe("linguaplay-subtitle__original");
    expect(root.dataset.fontSize).toBe("auto");
    expect(container.dataset.position).toBe("bottom");
  });

  it("looks up the clicked word by Unicode position and restores focus on Escape", async () => {
    const lookup = vi.fn().mockResolvedValue({
      surface: "ging", lemma: "gehen", part_of_speech: "VERB",
      morphology: { Tense: "Past" }, meanings: ["to go"], meaning_source: "freedict",
    });
    const container = document.createElement("div");
    document.body.append(container);
    const renderer = new SubtitleRenderer(container, "both", lookup);
    const root = renderer.getElement();
    const original = "🐘 Er ging, er ging.";
    renderer.render({ id: "cue", start: 1, end: 2, original, translation: "He went." });
    const originalLine = root.querySelector(".linguaplay-subtitle__original")!;
    expect(originalLine.textContent).toBe(original);
    const words = Array.from(originalLine.querySelectorAll("button"));
    expect(words.map((button) => button.textContent)).toEqual(["Er", "ging", "er", "ging"]);
    words[3].click();
    expect(lookup).toHaveBeenCalledWith({ text: original, start: 14, end: 18 });
    await Promise.resolve();
    const popup = root.querySelector('[role="dialog"]')!;
    expect(popup.textContent).toContain("Dictionary form gehen");
    expect(popup.textContent).toContain("Tense past");
    expect(popup.textContent).toContain("Meanings from FreeDict to go");
    popup.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(root.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(words[3]);
    container.remove();
  });

  it("drops an in-flight word result when playback changes the cue", async () => {
    let resolveLookup: (result: WordLookupResult) => void = () => undefined;
    const renderer = new SubtitleRenderer(document.createElement("div"), "both",
      () => new Promise((resolve) => { resolveLookup = resolve; }));
    const root = renderer.getElement();
    renderer.render({ id: "one", start: 1, end: 2, original: "Hallo" });
    root.querySelector("button")?.click();
    expect(root.querySelector('[role="dialog"]')?.textContent).toContain("Looking up word");
    renderer.render({ id: "two", start: 2, end: 3, original: "Danke" });
    resolveLookup({ surface: "Hallo", lemma: null, part_of_speech: null,
      morphology: {}, meanings: ["Hello"], meaning_source: "machine" });
    await Promise.resolve();
    expect(root.querySelector('[role="dialog"]')).toBeNull();
    expect(root.textContent).toBe("Danke");
  });
});

