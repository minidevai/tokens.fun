import { describe, it, expect, vi } from "vitest";
import { saveWithRetry } from "../saveWithRetry";

// A no-op sleep so tests don't actually wait on backoff.
const noSleep = async () => {};

function res(status: number): Response {
  return new Response(status === 204 ? null : JSON.stringify({ status }), { status });
}

describe("saveWithRetry", () => {
  it("returns immediately on a 200 without retrying", async () => {
    const save = vi.fn().mockResolvedValue(res(200));
    const out = await saveWithRetry(save, { retries: 3, sleep: noSleep });
    expect(out.status).toBe(200);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("does NOT retry a 4xx (real rejection) — 429 daily-limit returned as-is", async () => {
    const save = vi.fn().mockResolvedValue(res(429));
    const out = await saveWithRetry(save, { retries: 3, sleep: noSleep });
    expect(out.status).toBe(429);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("does NOT retry a 403", async () => {
    const save = vi.fn().mockResolvedValue(res(403));
    const out = await saveWithRetry(save, { retries: 3, sleep: noSleep });
    expect(out.status).toBe(403);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("retries a transient 503 then succeeds on 200", async () => {
    const save = vi
      .fn()
      .mockResolvedValueOnce(res(503))
      .mockResolvedValueOnce(res(200));
    const out = await saveWithRetry(save, { retries: 3, sleep: noSleep });
    expect(out.status).toBe(200);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("retries a thrown network error then succeeds", async () => {
    const save = vi
      .fn()
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValueOnce(res(200));
    const out = await saveWithRetry(save, { retries: 3, sleep: noSleep });
    expect(out.status).toBe(200);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("returns the last 5xx response after exhausting retries", async () => {
    const save = vi.fn().mockResolvedValue(res(500));
    const out = await saveWithRetry(save, { retries: 2, sleep: noSleep });
    expect(out.status).toBe(500);
    expect(save).toHaveBeenCalledTimes(3); // first attempt + 2 retries
  });

  it("throws when every attempt is a network error", async () => {
    const save = vi.fn().mockRejectedValue(new Error("offline"));
    await expect(saveWithRetry(save, { retries: 2, sleep: noSleep })).rejects.toThrow(
      "offline",
    );
    expect(save).toHaveBeenCalledTimes(3);
  });
});
