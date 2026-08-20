import { describe, it, expect, vi, beforeEach } from "vitest";

const mockPrice = vi.fn();
vi.mock("@/lib/launch/numerairePrice", () => ({
  // Route prices through priceNumeraireChecked (peg-bound aware wrapper).
  priceNumeraireChecked: (...a: any[]) => mockPrice(...a),
}));

const MINI = "0xd0601ce157db5bdc3162bbac2a2c8af5320d9eec";
const WETH = "0x4200000000000000000000000000000000000006";
const USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913"; // real, not allow-listed

function req(qs: string) {
  return new Request(`http://localhost/api/numeraire-price?${qs}`) as any;
}

/**
 * The browser cannot do the archive reads the numeraire TWAP needs, but it must
 * know the numeraire's price to compute a correct starting tick — without it a
 * client-signed launch opens at the WETH-calibrated tick and is mispriced by the
 * numeraire's price ratio (measured: ~$0.000013 instead of ~$18.6K for MINI).
 */
beforeEach(() => vi.clearAllMocks());

describe("GET /api/numeraire-price", () => {
  it("returns ethPerUnit for an allow-listed numeraire", async () => {
    mockPrice.mockResolvedValue({ ethPerUnit: 6.911e-10, method: "v4-twap", samples: 6 });
    const { GET } = await import("../route");
    const res = await GET(req(`chainId=4663&address=${MINI}`));
    expect(res.status).toBe(200);
    expect((await res.json()).ethPerUnit).toBeCloseTo(6.911e-10, 15);
  });

  it("returns 1 for WETH without consulting the pricer", async () => {
    const { GET } = await import("../route");
    const res = await GET(req(`chainId=8453&address=${WETH}`));
    expect(res.status).toBe(200);
    expect((await res.json()).ethPerUnit).toBe(1);
    // WETH is 1 by definition — spending a metered read on it would be waste.
    expect(mockPrice).not.toHaveBeenCalled();
  });

  it("400s a token that is not allow-listed", async () => {
    const { GET } = await import("../route");
    expect((await GET(req(`chainId=8453&address=${USDC}`))).status).toBe(400);
  });

  it("400s malformed input", async () => {
    const { GET } = await import("../route");
    expect((await GET(req(`chainId=8453&address=nonsense`))).status).toBe(400);
    expect((await GET(req(`chainId=8453`))).status).toBe(400);
  });

  it("400s Base MINI on the wrong chain", async () => {
    const { GET } = await import("../route");
    expect((await GET(req(`chainId=42161&address=${MINI}`))).status).toBe(400);
  });

  it("503s when the price is unavailable — never guesses", async () => {
    // Returning a fallback here would put a mispriced launch on-chain.
    mockPrice.mockResolvedValue(null);
    const { GET } = await import("../route");
    expect((await GET(req(`chainId=4663&address=${MINI}`))).status).toBe(503);
  });
});
