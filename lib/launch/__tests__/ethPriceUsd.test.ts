/**
 * ETH/USD now gates launches.
 *
 * Before the peg bound this was a reporting input: a bad value made a revenue
 * number wrong. It is now on the launch path for any numeraire declaring a peg,
 * so its failure modes decide whether a coin gets minted. Every branch here is
 * a branch that can stop or allow a deploy.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { getEthPriceUsd } from "../ethPriceUsd";

const ok = (body: unknown) => ({ ok: true, json: async () => body }) as unknown as Response;
const notOk = () => ({ ok: false, json: async () => ({}) }) as unknown as Response;

afterEach(() => vi.unstubAllGlobals());

describe("getEthPriceUsd", () => {
  it("returns the CoinGecko price when the primary source answers", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ok({ ethereum: { usd: 1910.44 } })));
    expect(await getEthPriceUsd()).toBe(1910.44);
  });

  it("does not call Coinbase when CoinGecko already answered", async () => {
    const fetchMock = vi.fn(async () => ok({ ethereum: { usd: 1910.44 } }));
    vi.stubGlobal("fetch", fetchMock);
    await getEthPriceUsd();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("falls back to Coinbase on a non-OK CoinGecko response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        String(url).includes("coingecko") ? notOk() : ok({ data: { amount: "1888.5" } }),
      ),
    );
    expect(await getEthPriceUsd()).toBe(1888.5);
  });

  it("falls back to Coinbase when CoinGecko throws", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("coingecko")) throw new Error("network");
        return ok({ data: { amount: "1888.5" } });
      }),
    );
    expect(await getEthPriceUsd()).toBe(1888.5);
  });

  /** A zero or negative quote is not a price. Treat it as absent, not as $0. */
  it("treats a non-positive CoinGecko price as absent and falls through", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        String(url).includes("coingecko")
          ? ok({ ethereum: { usd: 0 } })
          : ok({ data: { amount: "1888.5" } }),
      ),
    );
    expect(await getEthPriceUsd()).toBe(1888.5);
  });

  it("returns 0 when BOTH sources fail — the caller must fail closed on this", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down"); }));
    expect(await getEthPriceUsd()).toBe(0);
  });

  it("returns 0 when both sources answer with unusable bodies", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ok({})));
    expect(await getEthPriceUsd()).toBe(0);
  });

  /**
   * The cost claim in this module's header depends on it. Without the data-cache
   * hint every launch and every /api/numeraire-price call is an upstream request.
   */
  it("asks Next to cache the response for 300s", async () => {
    const inits: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: unknown) => {
        inits.push(init);
        expect(url).toContain("coingecko");
        return ok({ ethereum: { usd: 1910.44 } });
      }),
    );
    await getEthPriceUsd();
    expect(inits[0]).toMatchObject({ next: { revalidate: 300 } });
  });
});
