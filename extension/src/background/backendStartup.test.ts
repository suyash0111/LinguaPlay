import { createBackendStarter } from "./backendStartup";

afterEach(() => vi.unstubAllGlobals());

it("leaves a running backend alone", async () => {
  const sendNativeMessage = vi.fn();
  vi.stubGlobal("chrome", { runtime: { sendNativeMessage } });
  const health = vi.fn().mockResolvedValue({ status: "degraded" });
  await createBackendStarter({ health })();
  expect(sendNativeMessage).not.toHaveBeenCalled();
});

it("starts the local host once for concurrent clicks and retries after a failure", async () => {
  const sendNativeMessage = vi.fn().mockRejectedValueOnce(new Error("Host unavailable"))
    .mockResolvedValueOnce({ status: "running" });
  vi.stubGlobal("chrome", { runtime: { sendNativeMessage } });
  const start = createBackendStarter({ health: vi.fn().mockRejectedValue(new Error("Offline")) });
  const first = start();
  expect(start()).toBe(first);
  await expect(first).rejects.toThrow("Host unavailable");
  await start();
  expect(sendNativeMessage).toHaveBeenCalledTimes(2);
  expect(sendNativeMessage).toHaveBeenCalledWith("com.linguaplay.backend", { action: "startBackend" });
});
