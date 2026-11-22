import { SubtitleEngine } from "./SubtitleEngine";
import { SubtitleRenderer } from "./SubtitleRenderer";


describe("SubtitleEngine", () => {
  it("shows and hides a parsed cue at the specified timestamps", () => {
    const container = document.createElement("div");
    const renderer = new SubtitleRenderer(container);
    const engine = new SubtitleEngine(renderer);
    engine.setTrack({
      id: "acceptance",
      language: "de",
      source: "test",
      cues: [
        {
          id: "acceptance:1",
          start: 15.4,
          end: 18.2,
          original: "Was machst du hier?",
        },
      ],
    });

    expect(engine.update(15.399)).toBeNull();
    expect(renderer.getElement().hidden).toBe(true);

    expect(engine.update(15.4)?.original).toBe("Was machst du hier?");
    expect(renderer.getElement().hidden).toBe(false);
    expect(renderer.getElement().textContent).toContain("Was machst du hier?");

    expect(engine.update(18.2)).toBeNull();
    expect(renderer.getElement().hidden).toBe(true);
  });

  it("does not rerender while the active cue remains unchanged", () => {
    const target = { render: vi.fn() };
    const engine = new SubtitleEngine(target);
    engine.setTrack({
      id: "stable",
      language: "en",
      source: "test",
      cues: [{ id: "stable:1", start: 0, end: 10, original: "Stable" }],
    });

    engine.update(1);
    engine.update(2);
    engine.update(3);

    expect(target.render).toHaveBeenCalledTimes(2);
  });
});

