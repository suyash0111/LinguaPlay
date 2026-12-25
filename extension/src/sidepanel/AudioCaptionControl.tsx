import { useEffect, useRef, useState } from "react";
import type { BackendClient } from "../api/BackendClient";
import { listenToTab } from "./audioCaptions";
import type { PlayerFrame } from "./playerFrame";

export function AudioCaptionControl({ target, mediaKey, backend, connected }: {
  target: PlayerFrame | null; mediaKey?: string | null; backend: BackendClient; connected: boolean;
}) {
  const session = useRef<AbortController | null>(null);
  const [listening, setListening] = useState(false);
  const [message, setMessage] = useState("");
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
      await listenToTab(target, mediaKey, backend, controller.signal, text => {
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
    <div className="controls controls--single">
      <button disabled={!listening && (!connected || !mediaKey || !target)} onClick={() => void toggle()}>
        {listening ? "Stop listening to tab audio" : "Generate captions from tab audio"}
      </button>
    </div>
    <p className="notice" role="status">{message || (connected
      ? "Keep this panel open for new speech. Captions appear as recognized and follow their timestamps on replay."
      : "Connect the local backend to generate audio captions.")}</p>
  </>;
}
