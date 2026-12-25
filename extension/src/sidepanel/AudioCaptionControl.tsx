import { useEffect, useRef, useState } from "react";
import type { BackendClient } from "../api/BackendClient";
import type { SpokenLanguage } from "../shared/transcription";
import { listenToTab } from "./audioCaptions";
import type { PlayerFrame } from "./playerFrame";

export function AudioCaptionControl({ target, mediaKey, backend, connected }: {
  target: PlayerFrame | null; mediaKey?: string | null; backend: BackendClient; connected: boolean;
}) {
  const session = useRef<AbortController | null>(null);
  const [listening, setListening] = useState(false);
  const [message, setMessage] = useState("");
  const [language, setLanguage] = useState<SpokenLanguage>("auto");
  useEffect(() => {
    const stop = () => session.current?.abort();
    setMessage("");
    window.addEventListener("pagehide", stop);
    return () => { stop(); window.removeEventListener("pagehide", stop); };
  }, [target?.tabId, target?.documentId, mediaKey]);

  const toggle = async () => {
    if (session.current) {
      setMessage("Stopping audio capture…");
      session.current.abort();
      return;
    }
    if (!target || !mediaKey) return;
    const controller = new AbortController();
    session.current = controller;
    setListening(true);
    setMessage("Connecting to tab audio…");
    try {
      await listenToTab(target, mediaKey, backend, language, controller.signal, text => {
        if (!controller.signal.aborted) setMessage(text);
      });
    } catch (error) {
      if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : "Could not share tab audio.");
    } finally {
      if (controller.signal.aborted && session.current === controller) setMessage("Audio capture stopped.");
      session.current = null;
      setListening(false);
    }
  };
  return <>
    <label className="subtitle-display">
      Spoken language for tab audio
      <select value={language} disabled={listening} onChange={event => setLanguage(event.target.value as SpokenLanguage)}>
        <option value="auto">Detect from speech</option>
        <option value="de">German</option>
        <option value="en">English</option>
      </select>
    </label>
    <div className="controls controls--single">
      <button disabled={!listening && (!connected || !mediaKey || !target)} onClick={() => void toggle()}>
        {listening ? "Stop listening to tab audio" : "Generate captions from tab audio"}
      </button>
    </div>
    <p className="notice" role="status">{message || (connected
      ? "Audio mode uses the spoken dialogue. Keep this panel open while listening."
      : "Connect the local backend to generate audio captions.")}</p>
  </>;
}
