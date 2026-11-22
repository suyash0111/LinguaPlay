import { findPlayerFrame } from "./playerFrame";

afterEach(() => vi.unstubAllGlobals());

it("targets the largest detected video across documents, ignoring unreachable frames", async () => {
  const frames = ["main", "embed", "restricted"].map((documentId, frameId) => ({ documentId, frameId }));
  const sendMessage = vi.fn(async (_tab, _message, { documentId }) => {
    if (documentId === "restricted") throw new Error("Unavailable");
    return { detected: true, area: documentId === "embed" ? 96000 : 320, playing: documentId === "main" };
  });
  vi.stubGlobal("chrome", { webNavigation: { getAllFrames: async () => frames }, tabs: { sendMessage } });
  expect(await findPlayerFrame(7)).toEqual({ tabId: 7, documentId: "embed" });
  expect(sendMessage).toHaveBeenCalledTimes(3);
});
