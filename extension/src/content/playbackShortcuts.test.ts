import { defaultShortcuts, registerPlaybackShortcuts, shortcutFor, validateShortcuts } from "./playbackShortcuts";

it("handles cue, play, and speed keys without intercepting browser modifiers or typing", () => {
  expect(shortcutFor(new KeyboardEvent("keydown", { key: "a" }), defaultShortcuts)).toBe("previous");
  expect(shortcutFor(new KeyboardEvent("keydown", { key: " " }), defaultShortcuts)).toBe("togglePlay");
  expect(shortcutFor(new KeyboardEvent("keydown", { key: "3" }), defaultShortcuts)).toBe("fast");
  expect(shortcutFor(new KeyboardEvent("keydown", { key: "a", ctrlKey: true }), defaultShortcuts)).toBeUndefined();
  const input = document.createElement("input");
  input.addEventListener("keydown", (event) => expect(shortcutFor(event, defaultShortcuts)).toBeUndefined());
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
});

it("supports custom keys, individual disabling, and duplicate validation", () => {
  const keys = validateShortcuts({ ...defaultShortcuts, next: "n", previous: null });
  expect(shortcutFor(new KeyboardEvent("keydown", { key: "n" }), keys)).toBe("next");
  expect(shortcutFor(new KeyboardEvent("keydown", { key: "a" }), keys)).toBeUndefined();
  expect(() => validateShortcuts({ ...keys, next: "s" })).toThrow("different key");
  expect(() => validateShortcuts({ ...keys, next: "Tab" })).toThrow("one letter");
});

it("consumes Space key press, repeats, and release when LinguaPlay handles it", () => {
  const handle = vi.fn().mockReturnValue(true);
  const site = vi.fn();
  const dispose = registerPlaybackShortcuts(window, () => defaultShortcuts, handle);
  const dispatch = (type: string, target: HTMLElement, repeat = false) => {
    const event = new KeyboardEvent(type, {
      key: " ", code: "Space", bubbles: true, cancelable: true, repeat,
    });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const input = document.createElement("input");
  document.body.append(input);
  document.addEventListener("keyup", site);
  try {
    expect(dispatch("keydown", document.body)).toBe(true);
    expect(dispatch("keydown", document.body, true)).toBe(true);
    expect(dispatch("keypress", document.body)).toBe(true);
    expect(dispatch("keyup", document.body)).toBe(true);
    expect(handle).toHaveBeenCalledExactlyOnceWith("togglePlay");
    expect(site).not.toHaveBeenCalled();
    expect(dispatch("keydown", input)).toBe(false);
    expect(dispatch("keyup", input)).toBe(false);
    expect(site).toHaveBeenCalledTimes(1);
  } finally {
    document.removeEventListener("keyup", site);
    input.remove();
    dispose();
  }
});
