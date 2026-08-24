/**
 * The sponsored (gasless) launch path must honour a referral.
 *
 * THE BUG THIS EXISTS TO FIX
 * --------------------------
 * `deployClankerWithGasWallet` built its reward split as
 *
 *     buildClankerRewardRecipients({ platform, creator, miniBuyback })
 *
 * with no `referrer` key, so the split always took the `noReferral` branch:
 * 50 / 40 / 10. `useSponsoredLaunch`, `/api/launch/sponsored` and
 * `buildSponsoredTokenRow` contained no referral reference at all.
 *
 * `CreateSection:1181` tries the sponsored path FIRST and only falls back to the
 * user-signed `deployToken` (which does carry the referrer) when sponsorship is
 * unavailable. So the better sponsorship worked, the more referrals were lost.
 *
 * The create form meanwhile rendered its "referral applied" banner off the
 * lookup result (CreateSection:1625), which knows nothing about which launch
 * path will run — so the referrer was promised 5% and then silently dropped.
 * Reproduced in production on an Arbitrum launch made from a ?ref= link: the
 * on-chain positions read 50/40/10 with no referrer slot.
 *
 * The on-chain split is immutable once minted, so a dropped referral cannot be
 * repaired after the fact. That is why this is tested at the deploy seam.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const buildClankerConfig = vi.fn((_input: Record<string, unknown>) => ({ stub: "config" }));
const deployClankerToken = vi.fn(async () => ({ tokenAddress: "0xtoken", txHash: "0xhash" }));
const buildClankerRewardRecipients = vi.fn(
  (_w: { platform: string; creator: string; miniBuyback: string; referrer?: string }) => [
    { recipient: "0xr", admin: "0xa", bps: 10000 },
  ],
);

vi.mock("@/lib/launch/clankerConfig", () => ({ buildClankerConfig }));
vi.mock("@/lib/launch/clankerDeploy", () => ({ deployClankerToken }));
vi.mock("@/lib/launch/clankerRewards", () => ({ buildClankerRewardRecipients }));

const CREATOR = "0x1111111111111111111111111111111111111111";
const PLATFORM = "0x2222222222222222222222222222222222222222";
const MINI = "0x3333333333333333333333333333333333333333";
const REFERRER = "0x4444444444444444444444444444444444444444";

const BASE_PARAMS = {
  chainId: 8453,
  name: "Test",
  symbol: "TEST",
  tokenURI: "ipfs://x",
  creatorWallet: CREATOR,
  platformWallet: PLATFORM,
  miniWallet: MINI,
} as const;

async function deploy(extra: Record<string, unknown> = {}) {
  const { deployClankerWithGasWallet } = await import("../gasWalletDeploy");
  try {
    await deployClankerWithGasWallet({ ...BASE_PARAMS, ...extra } as never);
  } catch {
    /* viem client construction may fail without env — the recipients call already happened */
  }
}

/** What was actually handed to buildClankerRewardRecipients. */
function recipientArgs() {
  return buildClankerRewardRecipients.mock.calls.at(-1)?.[0];
}

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  // Throwaway, unfunded, made-up key — the function refuses to run without one.
  vi.stubEnv("TOKENS_GAS_WALLET_PRIVATE_KEY", "0x" + "11".repeat(32));
});

describe("deployClankerWithGasWallet — referral", () => {
  /** The regression: a sponsored launch used to silently drop the referrer. */
  it("passes the referrer into the reward split when one is supplied", async () => {
    await deploy({ referrerWallet: REFERRER });
    expect(recipientArgs()?.referrer).toBe(REFERRER);
  });

  it("omits the referrer entirely when none is supplied", async () => {
    await deploy();
    expect(recipientArgs()).not.toHaveProperty("referrer");
  });

  /**
   * `buildClankerRewardRecipients` branches on the PRESENCE of the key, not its
   * truthiness — an explicit `referrer: undefined` would still take the
   * withReferral branch and then throw on the bps sum. Absent must mean absent.
   */
  it("omits the key rather than passing undefined for a blank referrer", async () => {
    for (const blank of [undefined, null, ""]) {
      vi.clearAllMocks();
      await deploy({ referrerWallet: blank });
      expect(recipientArgs(), `referrerWallet=${JSON.stringify(blank)}`).not.toHaveProperty(
        "referrer",
      );
    }
  });

  /** A malformed address must not reach the on-chain split. */
  it("ignores a referrer that is not a 20-byte hex address", async () => {
    for (const bad of ["0x123", "not-an-address", "0xZZZZ", CREATOR.slice(0, 20)]) {
      vi.clearAllMocks();
      await deploy({ referrerWallet: bad });
      expect(recipientArgs(), `referrerWallet=${bad}`).not.toHaveProperty("referrer");
    }
  });

  /**
   * Self-referral is blocked server-side in the route, but the deploy seam is
   * the last thing before an immutable on-chain write — so it refuses too.
   */
  it("refuses a referrer equal to the creator, whatever the casing", async () => {
    await deploy({ referrerWallet: CREATOR.toUpperCase().replace("0X", "0x") });
    expect(recipientArgs()).not.toHaveProperty("referrer");
  });

  it("leaves platform, creator and miniBuyback untouched when referring", async () => {
    await deploy({ referrerWallet: REFERRER });
    expect(recipientArgs()).toMatchObject({
      platform: PLATFORM,
      creator: CREATOR,
      miniBuyback: MINI,
    });
  });
});
