import { BackendClient } from "./BackendClient";

describe("German subtitle translation", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sends bounded batches to loopback and preserves cue order", async () => {
    const fetch = vi.fn(async (_url: string, request: RequestInit) => {
      const { texts } = JSON.parse(String(request.body)) as { texts: string[] };
      return Response.json({ translations: texts.map((text) => `English ${text}`) });
    });
    vi.stubGlobal("fetch", fetch);
    const texts = Array.from({ length: 33 }, (_, index) => String(index));
    expect(await new BackendClient().translateSubtitles("de", texts)).toEqual(
      texts.map((text) => `English ${text}`),
    );
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[0][0]).toBe("http://127.0.0.1:8765/translate/batch");
    expect(JSON.parse(String(fetch.mock.calls[0][1].body))).toEqual({
      source: "de", target: "en", texts: texts.slice(0, 32),
    });
  });

  it("requests German when the track is English", async () => {
    const fetch = vi.fn(async (_url: string, _request: RequestInit) => Response.json({ translations: ["Hallo!"] }));
    vi.stubGlobal("fetch", fetch);
    await expect(new BackendClient().translateSubtitles("en", ["Hello!"])).resolves.toEqual(["Hallo!"]);
    expect(JSON.parse(String(fetch.mock.calls[0][1].body))).toEqual({ source: "en", target: "de", texts: ["Hello!"] });
  });

  it("reports a missing model and rejects incomplete results", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ detail: "Install the local model." }, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ translations: [] }));
    vi.stubGlobal("fetch", fetch);
    const client = new BackendClient();
    await expect(client.translateSubtitles("de", ["Hallo!"])).rejects.toThrow("Install the local model.");
    await expect(client.translateSubtitles("de", ["Hallo!"])).rejects.toThrow("incomplete translation");
  });
});
