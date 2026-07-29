import { describe, it, expect, vi } from "vitest";
import { fetchWithTimeout } from "../fetchWithTimeout";

describe("fetchWithTimeout", () => {
  it("returns the response when the fetch resolves in time", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response("ok", { status: 200 }));
    const res = await fetchWithTimeout("http://x", { timeoutMs: 1000, fetchImpl });
    expect(res.status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("passes an AbortSignal to the underlying fetch", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    await fetchWithTimeout("http://x", { timeoutMs: 1000, fetchImpl });
    const init = fetchImpl.mock.calls[0][1];
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("aborts (rejects) when the fetch hangs past the timeout", async () => {
    // A fetch that never resolves on its own — only the abort ends it.
    const hangingFetch = ((_url: string, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(new DOMException("Aborted", "AbortError")),
        );
      })) as unknown as typeof fetch;

    await expect(
      fetchWithTimeout("http://x", { timeoutMs: 10, fetchImpl: hangingFetch }),
    ).rejects.toThrow(/abort/i);
  });
});
