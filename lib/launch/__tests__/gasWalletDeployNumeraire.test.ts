import { describe, it, expect, vi, beforeEach } from "vitest";
import { WETH_BASE, NVDA_ROBINHOOD } from "../numeraires";

/**
 * The sponsored (gasless) launch path must pair against the numeraire the creator
 * actually chose.
 *
 * Before this, `deployClankerWithGasWallet` accepted no numeraire at all, so a
 * gasless launch ALWAYS minted a WETH pool. A creator who picked MINI and
 * qualified for sponsorship would have been shown MINI copy and handed a WETH
 * coin — the create form's promise and the on-chain reality diverging silently.
 */

const buildClankerConfig = vi.fn((_input: Record<string, unknown>) => ({ stub: "config" }));
const deployClankerToken = vi.fn(async () => ({ tokenAddress: "0xtoken", txHash: "0xhash" }));

vi.mock("@/lib/launch/clankerConfig", () => ({ buildClankerConfig }));
vi.mock("@/lib/launch/clankerDeploy", () => ({ deployClankerToken }));
vi.mock("@/lib/launch/clankerRewards", () => ({
  buildClankerRewardRecipients: () => [{ recipient: "0xr", admin: "0xa", bps: 10000 }],
}));

const BASE_PARAMS = {
  chainId: 8453,
  name: "Test",
  symbol: "TEST",
  tokenURI: "ipfs://x",
  creatorWallet: "0x1111111111111111111111111111111111111111",
  platformWallet: "0x2222222222222222222222222222222222222222",
  miniWallet: "0x3333333333333333333333333333333333333333",
} as const;

async function deploy(extra: Record<string, unknown> = {}) {
  const { deployClankerWithGasWallet } = await import("../gasWalletDeploy");
  // The real function builds viem clients from env; we only assert what reaches
  // buildClankerConfig, so a failure after that point is irrelevant here.
  try {
    await deployClankerWithGasWallet({ ...BASE_PARAMS, ...extra } as never);
  } catch {
    /* client construction may fail without env — the config call already happened */
  }
}

beforeEach(() => {
  // Throwaway, unfunded, made-up key: `deployClankerWithGasWallet` refuses to run
  // without one, and it must get past that guard to reach buildClankerConfig.
  process.env.TOKENS_GAS_WALLET_PRIVATE_KEY = `0x${"1".repeat(64)}`;
  buildClankerConfig.mockClear();
  deployClankerToken.mockClear();
});

describe("deployClankerWithGasWallet — numeraire pass-through", () => {
  it("forwards the chosen numeraire to buildClankerConfig", async () => {
    await deploy({ numeraire: NVDA_ROBINHOOD });
    expect(buildClankerConfig).toHaveBeenCalled();
    expect(buildClankerConfig.mock.calls[0][0]).toMatchObject({ numeraire: NVDA_ROBINHOOD });
  });

  it("forwards WETH when WETH is chosen", async () => {
    await deploy({ numeraire: WETH_BASE });
    expect(buildClankerConfig.mock.calls[0][0]).toMatchObject({ numeraire: WETH_BASE });
  });

  it("passes no numeraire when none is chosen, so buildClankerConfig applies its own default", async () => {
    // Regression guard: the existing sponsored fleet must keep minting WETH pools
    // through exactly the same code path as before.
    await deploy();
    const arg = buildClankerConfig.mock.calls[0][0];
    expect(arg.numeraire).toBeUndefined();
  });

  it("treats an empty string as 'not chosen' (the picker's initial state)", async () => {
    await deploy({ numeraire: "" });
    const arg = buildClankerConfig.mock.calls[0][0];
    expect(arg.numeraire).toBeUndefined();
  });
});
