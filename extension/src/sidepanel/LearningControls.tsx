import { useState } from "react";
import type { FormEvent } from "react";

import type { AutoPauseMode, LearningCommand, PlaybackShortcutKeys, ShortcutAction } from "../shared/learningPlayback";
import type { ContentDiagnostics } from "../shared/messages";

const rates = [0.5, 0.75, 1, 1.25, 1.5, 2];
const shortcutLabels: Record<ShortcutAction, string> = {
  previous: "Previous cue", replay: "Replay cue", next: "Next cue", togglePlay: "Play or pause",
  slow: "Set 0.75×", normal: "Set 1×", fast: "Set 1.25×",
};

interface Props {
  diagnostics: ContentDiagnostics;
  onCommand: (command: LearningCommand) => Promise<void>;
  onRate: (rate: number) => void;
  onSaveShortcuts: (keys: PlaybackShortcutKeys) => Promise<void>;
}

export function LearningControls({ diagnostics, onCommand, onRate, onSaveShortcuts }: Props) {
  const { video, subtitles, shortcuts } = diagnostics;
  const learning = subtitles.learning;
  const timed = Boolean(video.detected && subtitles.cueCount);
  const [commandError, setCommandError] = useState<string | null>(null);
  const [shortcutStatus, setShortcutStatus] = useState("");
  const [saving, setSaving] = useState(false);

  const run = async (command: LearningCommand) => {
    setCommandError(null);
    try {
      await onCommand(command);
    } catch (error) {
      setCommandError(error instanceof Error ? error.message : "Playback control failed.");
    }
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const keys = {} as PlaybackShortcutKeys;
    for (const action of Object.keys(shortcutLabels) as ShortcutAction[]) {
      const key = String(form.get(action) ?? "").trim().toLowerCase();
      keys[action] = key === "space" ? "Space" : key || null;
    }
    setSaving(true);
    setShortcutStatus("");
    try {
      await onSaveShortcuts(keys);
      setShortcutStatus("Shortcuts saved.");
    } catch (error) {
      setShortcutStatus(error instanceof Error ? error.message : "Could not save shortcuts.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="card" aria-labelledby="learning-playback-title">
      <h2 id="learning-playback-title">Learning playback</h2>
      <div className="controls" aria-label="Subtitle cue controls">
        <button disabled={!timed} onClick={() => void run({ command: "jumpToCue", direction: "previous" })}>Previous cue</button>
        <button disabled={!timed} onClick={() => void run({ command: "jumpToCue", direction: "replay" })}>Replay cue</button>
        <button disabled={!timed} onClick={() => void run({ command: "jumpToCue", direction: "next" })}>Next cue</button>
      </div>
      <div className="controls controls--single">
        <button disabled={!timed || (!learning?.loop && !learning?.canLoop)}
          aria-pressed={learning?.loop ?? false} onClick={() => void run({ command: "toggleLoop" })}>
          {learning?.loop ? "Stop cue loop" : "Loop current cue"}
        </button>
      </div>
      {!timed && <p className="notice">Load a timed subtitle track to use cue controls.</p>}
      <label className="subtitle-display">
        <span>Auto-pause</span>
        <select disabled={!timed} value={learning?.autoPause ?? "off"}
          onChange={(event) => void run({ command: "setAutoPause", mode: event.currentTarget.value as AutoPauseMode })}>
          <option value="off">Off</option>
          <option value="every">After every cue</option>
          <option value="unknown">After cues with unsaved German words</option>
          <option value="long">After cues with 12 or more words</option>
        </select>
      </label>
      {learning?.vocabularyUnavailable && (
        <p className="notice" role="status">The German vocabulary check is unavailable. Other auto-pause modes are available.</p>
      )}
      {learning?.vocabularyChecking && <p className="notice" role="status">Checking German vocabulary…</p>}
      <label className="subtitle-display">
        <span>Playback speed</span>
        <select value={video.playbackRate} disabled={!video.detected}
          onChange={(event) => onRate(Number(event.currentTarget.value))}>
          {!rates.includes(video.playbackRate) && <option value={video.playbackRate}>{video.playbackRate}×</option>}
          {rates.map((rate) => <option key={rate} value={rate}>{rate}×</option>)}
        </select>
      </label>
      {commandError && <p className="notice" role="status">{commandError}</p>}
      {shortcuts && (
        <details className="subtitle-appearance">
          <summary>Keyboard shortcuts</summary>
          <p className="notice" id="shortcut-help">Use a letter, a number, or Space. Leave a field blank to disable its shortcut.</p>
          <form key={JSON.stringify(shortcuts)} onSubmit={(event) => void save(event)}>
            <div className="subtitle-appearance__fields shortcut-fields">
              {(Object.keys(shortcutLabels) as ShortcutAction[]).map((action) => (
                <label className="subtitle-display" key={action}>
                  <span>{shortcutLabels[action]}</span>
                  <input type="text" name={action} maxLength={5} autoComplete="off" spellCheck={false}
                    aria-describedby="shortcut-help" defaultValue={shortcuts[action] ?? ""} />
                </label>
              ))}
            </div>
            <div className="controls controls--single"><button disabled={saving}>Save shortcuts</button></div>
          </form>
          {shortcutStatus && <p className="notice" role="status">{shortcutStatus}</p>}
        </details>
      )}
    </section>
  );
}
