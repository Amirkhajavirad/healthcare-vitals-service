import { ApiError, acknowledgeAlert, getScore, getScoreHistory, getScoringConfig, listObservations, listPatients } from "./client";

function respond(status: number, body: unknown) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return new Response(text, { status, headers: { "Content-Type": "application/json" } });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("API client: error path", () => {
  it("throws an ApiError carrying the server's detail message and status", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respond(404, { detail: "Patient 'x' not found" })));
    await expect(getScore("x")).rejects.toMatchObject({
      name: "ApiError",
      status: 404,
      message: "Patient 'x' not found",
    });
  });

  it("turns a 422 validation list into one readable message", async () => {
    const detail = [{ loc: ["query", "limit"], msg: "Input should be greater than or equal to 1" }];
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respond(422, { detail })));
    await expect(listPatients()).rejects.toThrow("query.limit: Input should be greater than or equal to 1");
  });

  it("falls back to a generic message when the error body is not JSON", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>Bad gateway</html>", { status: 502 })));
    const error = await listPatients().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 502, message: "Request failed with status 502" });
  });

  it("reports an unreachable server as status 0", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(listPatients()).rejects.toMatchObject({
      name: "ApiError",
      status: 0,
      message: expect.stringMatching(/cannot reach the server/i),
    });
  });

  it("lets a cancelled request pass through as an AbortError, not an ApiError", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new DOMException("aborted", "AbortError")));
    const error = await listPatients().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DOMException);
    expect((error as DOMException).name).toBe("AbortError");
  });
});

describe("API client: requests", () => {
  it("returns the parsed JSON on success", async () => {
    const page = { items: [], total: 0, limit: 500, offset: 0 };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respond(200, page)));
    await expect(listPatients()).resolves.toEqual(page);
  });

  it("encodes the patient id and asks for up to 500 observations", async () => {
    const fetchMock = vi.fn().mockResolvedValue(respond(200, { items: [], total: 0, limit: 500, offset: 0 }));
    vi.stubGlobal("fetch", fetchMock);
    await listObservations("syn 001");
    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toBe("/api/v1/patients/syn%20001/observations?limit=500");
  });

  it("asks for the score history of the encoded patient id, up to 500 points", async () => {
    const fetchMock = vi.fn().mockResolvedValue(respond(200, { points: [] }));
    vi.stubGlobal("fetch", fetchMock);
    await getScoreHistory("syn 001");
    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toBe("/api/v1/patients/syn%20001/score-history?limit=500");
  });

  it("asks for the scoring configuration", async () => {
    const fetchMock = vi.fn().mockResolvedValue(respond(200, { vitals: [] }));
    vi.stubGlobal("fetch", fetchMock);
    await getScoringConfig();
    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toBe("/api/v1/scoring/config");
  });

  it("acknowledges with a POST", async () => {
    const fetchMock = vi.fn().mockResolvedValue(respond(200, { id: 14, status: "acknowledged" }));
    vi.stubGlobal("fetch", fetchMock);
    await acknowledgeAlert(14);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/v1/alerts/14/acknowledge");
    expect(init.method).toBe("POST");
  });
});
