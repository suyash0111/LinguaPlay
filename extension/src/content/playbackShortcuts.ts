import type { PlaybackShortcutKeys, ShortcutAction } from "../shared/learningPlayback";

export const defaultShortcuts: PlaybackShortcutKeys = {
  previous: "a", replay: "s", next: "d", togglePlay: "Space",
  slow: "1", normal: "2", fast: "3",
};

export function validateShortcuts(keys: PlaybackShortcutKeys): PlaybackShortcutKeys {
  const values = Object.keys(defaultShortcuts).map((action) => keys[action as ShortcutAction]);
  if (values.some((key) => key !== null && (typeof key !== "string" || !/^(?:[a-z0-9]|Space)$/.test(key)))) {
    throw new Error("Use one letter, one number, or Space for each shortcut.");
  }
  const assigned = values.filter((key) => key !== null);
  if (new Set(assigned).size !== assigned.length) throw new Error("Use a different key for each shortcut.");
  return { ...keys };
}

export function shortcutFor(event: KeyboardEvent, keys: PlaybackShortcutKeys): ShortcutAction | undefined {
  if (event.defaultPrevented || event.isComposing || event.repeat ||
      event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const interactive = "input, textarea, select, button, a[href], [contenteditable], [role='textbox'], [role='slider'], [role='button'], [role='listbox'], [role='menuitem']";
  if (event.composedPath().some((target) => target instanceof Element && target.closest(interactive))) return;
  const key = event.key === " " ? "Space" : event.key.toLowerCase();
  return (Object.keys(keys) as ShortcutAction[]).find((action) => keys[action] === key);
}

export function registerPlaybackShortcuts(
  windowRef: Window,
  keys: () => PlaybackShortcutKeys,
  handle: (action: ShortcutAction) => boolean,
): () => void {
  const pressed = new Set<string>();
  const keyId = (event: KeyboardEvent) => event.code || event.key;
  const consume = (event: KeyboardEvent) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  const onDown = (event: KeyboardEvent) => {
    const key = keyId(event);
    if (pressed.has(key)) {
      consume(event);
      return;
    }
    const action = shortcutFor(event, keys());
    if (!action || !handle(action)) return;
    pressed.add(key);
    consume(event);
  };
  const onPress = (event: KeyboardEvent) => {
    if (pressed.has(keyId(event))) consume(event);
  };
  const onRelease = (event: KeyboardEvent) => {
    if (pressed.delete(keyId(event))) consume(event);
  };
  const onBlur = () => pressed.clear();

  windowRef.addEventListener("keydown", onDown, true);
  windowRef.addEventListener("keypress", onPress, true);
  windowRef.addEventListener("keyup", onRelease, true);
  windowRef.addEventListener("blur", onBlur);
  return () => {
    windowRef.removeEventListener("keydown", onDown, true);
    windowRef.removeEventListener("keypress", onPress, true);
    windowRef.removeEventListener("keyup", onRelease, true);
    windowRef.removeEventListener("blur", onBlur);
  };
}
