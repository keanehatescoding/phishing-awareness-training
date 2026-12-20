import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { connect } = vi.hoisted(() => ({ connect: vi.fn() }));

vi.mock("@/db", () => ({ pool: { connect } }));

import { GET } from "@/app/api/health/route";

type FakeClient = {
  query: ReturnType<typeof vi.fn>;
  release: ReturnType<typeof vi.fn>;
};

function fakeClient(): FakeClient {
  return {
    query: vi.fn().mockResolvedValue({ rows: [] }),
    release: vi.fn(),
  };
}

describe("GET /api/health", () => {
  beforeEach(() => {
    connect.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("reports ok and returns a healthy connection to the pool", async () => {
    const client = fakeClient();
    connect.mockResolvedValue(client);

    const response = await GET();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ok: true });
    expect(client.release).toHaveBeenCalledWith();
  });

  it("reports 503 and discards the connection when a probe query fails", async () => {
    const client = fakeClient();
    client.query.mockRejectedValueOnce(new Error("connection reset"));
    connect.mockResolvedValue(client);

    const response = await GET();

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({ ok: false });
    expect(client.release).toHaveBeenCalledWith(true);
  });

  it("reports 503 when the pool cannot hand out a connection", async () => {
    connect.mockRejectedValue(new Error("timeout exceeded when trying to connect"));

    const response = await GET();

    expect(response.status).toBe(503);
  });

  it("reports 503 and discards the connection when the database stalls", async () => {
    vi.useFakeTimers();
    const client = fakeClient();
    client.query
      .mockResolvedValueOnce({ rows: [] }) // BEGIN
      .mockResolvedValueOnce({ rows: [] }) // SET LOCAL
      .mockReturnValueOnce(new Promise(() => {})); // select 1 never answers
    connect.mockResolvedValue(client);

    const pending = GET();
    await vi.advanceTimersByTimeAsync(5_000);
    const response = await pending;

    expect(response.status).toBe(503);
    expect(client.release).toHaveBeenCalledWith(true);
  });

  it("ignores a late query rejection after the deadline", async () => {
    vi.useFakeTimers();
    const client = fakeClient();
    let rejectQuery!: (err: Error) => void;
    client.query
      .mockResolvedValueOnce({ rows: [] }) // BEGIN
      .mockResolvedValueOnce({ rows: [] }) // SET LOCAL
      .mockReturnValueOnce(
        new Promise((_, reject) => {
          rejectQuery = reject;
        }),
      ); // select 1 stalls then rejects late
    connect.mockResolvedValue(client);

    const pending = GET();
    await vi.advanceTimersByTimeAsync(5_000);
    const response = await pending;

    expect(response.status).toBe(503);
    // Late rejection after the probe already timed out must not be unhandled.
    rejectQuery(new Error("connection terminated"));
    await Promise.resolve();
    await Promise.resolve();
  });

  it("reports 503 when the pool stalls handing out a connection", async () => {
    vi.useFakeTimers();
    connect.mockReturnValue(new Promise(() => {})); // connect never answers

    const pending = GET();
    await vi.advanceTimersByTimeAsync(5_000);
    const response = await pending;

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({ ok: false });
  });

  it("discards a client that arrives after the connect deadline", async () => {
    vi.useFakeTimers();
    const client = fakeClient();
    let resolveConnect!: (client: FakeClient) => void;
    connect.mockReturnValue(
      new Promise<FakeClient>((resolve) => {
        resolveConnect = resolve;
      }),
    );

    const pending = GET();
    await vi.advanceTimersByTimeAsync(5_000);
    const response = await pending;
    expect(response.status).toBe(503);

    // The pool eventually hands out the client the probe gave up on; it must
    // be destroyed rather than leaked as a checked-out slot nobody releases.
    vi.useRealTimers();
    resolveConnect(client);
    await vi.waitFor(() => {
      expect(client.release).toHaveBeenCalledWith(true);
    });
  });
});
