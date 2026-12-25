import type { BackendClient } from "../api/BackendClient";

export function createBackendStarter(backend: Pick<BackendClient, "health">) {
  let pending: Promise<void> | undefined;
  return () => {
    pending ??= start().finally(() => { pending = undefined; });
    return pending;
  };

  async function start(): Promise<void> {
    try {
      const health = await backend.health(AbortSignal.timeout(1000));
      if (health.status === "ok" || health.status === "degraded") return;
    } catch {
      // The launcher can start the backend when the loopback endpoint is offline.
    }
    const result = await chrome.runtime.sendNativeMessage("com.linguaplay.backend", { action: "startBackend" });
    if (result?.status !== "running" && result?.status !== "starting") {
      throw new Error("LinguaPlay could not start. Check cache/backend-autostart.log.");
    }
  }
}
