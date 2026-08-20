import { describe, it, expect, vi } from "vitest";
import {
  encodeEventTopics,
  encodeAbiParameters,
  parseAbiItem,
  decodeFunctionData,
  getAddress,
  type Address,
} from "viem";
import {
  availableClankerFees,
  availableClankerWeth,
  claimClankerFees,
  claimClankerWeth,
  claimAllClankerRecipients,
  clankerFeeTokens,
  resolveClankerFeeToken,
  planClankerClaims,
  parseHarvestedFees,
  parseHarvestedWeth,
} from "@/lib/launch/clankerFees";
import { getChain } from "@/lib/chains/registry";
import { WETH_BASE } from "@/lib/launch/numeraires";
import { WETH_ROBINHOOD, NVDA_ROBINHOOD, USDG_ROBINHOOD } from "@/lib/launch/numeraires";

/**
 * Clanker's fee-conversion locker converts a token's LP fees into the token's
 * PAIRED token, not always into WETH (proven on Base: FeesSwapped from locker
 * 0x63D2…3496 carries swappedToken = USDC for several live tokens, and the
 * FeeLocker holds 2,363 USDC next to 405 WETH). These tests pin the seam that
 * makes the fee token a parameter everywhere, and pin that the WETH path is
 * byte-for-byte unchanged.
 */

const CHAIN = 4663; // Robinhood — the only chain with non-WETH numeraires
const LOCKER = getChain(CHAIN).clankerLocker;
const FEE_LOCKER = getChain(CHAIN).feeLocker;
// The deprecated *Weth wrappers default to Base (chainId 8453). Their regression
// tests pin THAT behaviour, so they assert against Base's locker and WETH — the
// point of those tests is that the legacy WETH path did not move.
const BASE_CHAIN = 8453;
const BASE_FEE_LOCKER = getChain(BASE_CHAIN).feeLocker;
const BASE_LOCKER = getChain(BASE_CHAIN).clankerLocker;

const RECIPIENT_A = "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" as Address;
const RECIPIENT_B = "0xdddddddddddddddddddddddddddddddddddddddd" as Address;

// Address ordering matters: Uniswap v4 sorts pool currencies ascending, so which
// of (amount0, amount1) is the numeraire side depends on the two addresses.
// WETH(Robinhood) = 0x0bd7…, NVDA = 0xd060…
const TOKEN_HIGH = "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee" as Address; // > WETH and > NVDA
const TOKEN_LOW = "0x0111111111111111111111111111111111111111" as Address; // < WETH and < NVDA
// The discriminating fixture: sorts ABOVE WETH but BELOW NVDA, so the numeraire
// side is amount0 for a WETH pair and amount1 for a NVDA pair. Without an address
// in this window, a WETH-keyed ordering bug is invisible.
const TOKEN_MID = "0x5000000000000000000000000000000000000000" as Address;

const claimAbi = [
  {
    type: "function",
    name: "claim",
    stateMutability: "nonpayable",
    inputs: [
      { name: "feeOwner", type: "address" },
      { name: "token", type: "address" },
    ],
    outputs: [],
  },
] as const;

const claimedRewards = parseAbiItem(
  "event ClaimedRewards(address indexed token, uint256 amount0, uint256 amount1, uint256[] rewards0, uint256[] rewards1)",
);
const feesSwapped = parseAbiItem(
  "event FeesSwapped(address indexed token, address indexed rewardToken, uint256 amountSwapped, address indexed swappedToken, uint256 amountOut)",
);

function claimedRewardsLog(token: Address, amount0: bigint, amount1: bigint, address: string = LOCKER) {
  return {
    address,
    topics: encodeEventTopics({ abi: [claimedRewards], eventName: "ClaimedRewards", args: { token } }),
    data: encodeAbiParameters(
      [{ type: "uint256" }, { type: "uint256" }, { type: "uint256[]" }, { type: "uint256[]" }],
      [amount0, amount1, [amount0], [amount1]],
    ),
  };
}

function feesSwappedLog(token: Address, swappedToken: string, amountOut: bigint, address: string = LOCKER) {
  return {
    address,
    topics: encodeEventTopics({
      abi: [feesSwapped],
      eventName: "FeesSwapped",
      args: { token, rewardToken: token, swappedToken: getAddress(swappedToken) },
    }),
    data: encodeAbiParameters([{ type: "uint256" }, { type: "uint256" }], [BigInt(7), amountOut]),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const receiptOf = (logs: unknown[]) => ({ logs } as any);

const lc = (v: unknown) => String(v).toLowerCase();

describe("clankerFees — fee token is a parameter (non-WETH numeraires)", () => {
  describe("availableClankerFees", () => {
    const cases: Array<{ name: string; feeToken: string }> = [
      { name: "WETH", feeToken: WETH_ROBINHOOD },
      { name: "NVDA", feeToken: NVDA_ROBINHOOD },
    ];
    for (const { name, feeToken } of cases) {
      it(`reads availableFees(recipient, ${name}) from the FeeLocker`, async () => {
        const readContract = vi.fn().mockResolvedValue(BigInt(500));
        const amt = await availableClankerFees(
          { readContract },
          RECIPIENT_A,
          feeToken as Address,
          CHAIN,
        );
        expect(amt).toBe(BigInt(500));
        const call = readContract.mock.calls[0][0];
        expect(call.address).toBe(FEE_LOCKER);
        expect(call.functionName).toBe("availableFees");
        expect(lc(call.args[0])).toBe(lc(RECIPIENT_A));
        expect(lc(call.args[1])).toBe(lc(feeToken));
      });
    }

    it("REGRESSION: availableClankerWeth still reads the WETH bucket", async () => {
      const readContract = vi.fn().mockResolvedValue(BigInt(11));
      await availableClankerWeth({ readContract }, RECIPIENT_A);
      const call = readContract.mock.calls[0][0];
      expect(call.address).toBe(BASE_FEE_LOCKER);
      expect(call.functionName).toBe("availableFees");
      expect(lc(call.args[1])).toBe(lc(WETH_BASE));
    });
  });

  describe("claimClankerFees", () => {
    const cases: Array<{ name: string; feeToken: string }> = [
      { name: "WETH", feeToken: WETH_ROBINHOOD },
      { name: "NVDA", feeToken: NVDA_ROBINHOOD },
    ];
    for (const { name, feeToken } of cases) {
      it(`claims (recipient, ${name})`, async () => {
        const writeContract = vi.fn().mockResolvedValue("0xdead");
        const tx = await claimClankerFees({ writeContract }, RECIPIENT_A, feeToken as Address, CHAIN);
        expect(tx).toBe("0xdead");
        const call = writeContract.mock.calls[0][0];
        expect(call.address).toBe(FEE_LOCKER);
        expect(call.functionName).toBe("claim");
        expect(lc(call.args[0])).toBe(lc(RECIPIENT_A));
        expect(lc(call.args[1])).toBe(lc(feeToken));
      });
    }

    it("REGRESSION: claimClankerWeth still claims the WETH bucket", async () => {
      const writeContract = vi.fn().mockResolvedValue("0xdead");
      await claimClankerWeth({ writeContract }, RECIPIENT_A);
      const call = writeContract.mock.calls[0][0];
      expect(call.functionName).toBe("claim");
      expect(lc(call.args[1])).toBe(lc(WETH_BASE));
    });
  });

  describe("clankerFeeTokens", () => {
    it("lists every allow-listed numeraire on Base (WETH + NVDA)", () => {
      const tokens = clankerFeeTokens(CHAIN).map(lc);
      expect(tokens).toContain(lc(WETH_ROBINHOOD));
      expect(tokens).toContain(lc(NVDA_ROBINHOOD));
    });

    it("puts WETH first so the dominant bucket is claimed before gas runs out", () => {
      expect(lc(clankerFeeTokens(CHAIN)[0])).toBe(lc(WETH_ROBINHOOD));
    });

    it("returns just WETH on a chain with no extra numeraires", () => {
      expect(clankerFeeTokens(42161).map(lc)).toEqual(["0x82af49447d8a07e3bd95bd0d56f35241523fbab1"]);
    });
  });

  describe("claimAllClankerRecipients", () => {
    /** Decode the Multicall3 batch a call produced into [recipient, feeToken] pairs. */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    function decodeBatch(
      writeContract: any,
      // The batch targets the fee locker of the chain the call ran on; the
      // deprecated default is Base, every explicit call here is Robinhood.
      expectedLocker: string = FEE_LOCKER,
    ): Array<[string, string]> {
      const call = writeContract.mock.calls[0][0];
      expect(call.functionName).toBe("aggregate3");
      return call.args[0].map((c: { target: string; allowFailure: boolean; callData: `0x${string}` }) => {
        expect(lc(c.target)).toBe(lc(expectedLocker));
        expect(c.allowFailure).toBe(true);
        const d = decodeFunctionData({ abi: claimAbi, data: c.callData });
        expect(d.functionName).toBe("claim");
        return [lc(d.args[0]), lc(d.args[1])] as [string, string];
      });
    }

    it("REGRESSION: defaults to one WETH claim per distinct recipient", async () => {
      const writeContract = vi.fn().mockResolvedValue("0xbeef");
      await claimAllClankerRecipients({ writeContract }, [
        RECIPIENT_A,
        RECIPIENT_B,
        RECIPIENT_A.toUpperCase().replace("0X", "0x") as Address, // duplicate, different casing
      ]);
      expect(decodeBatch(writeContract, BASE_FEE_LOCKER)).toEqual([
        [lc(RECIPIENT_A), lc(WETH_BASE)],
        [lc(RECIPIENT_B), lc(WETH_BASE)],
      ]);
    });

    it("claims across MULTIPLE fee tokens — every (recipient, token) bucket", async () => {
      const writeContract = vi.fn().mockResolvedValue("0xbeef");
      await claimAllClankerRecipients({ writeContract }, [RECIPIENT_A, RECIPIENT_B], CHAIN, [
        WETH_ROBINHOOD as Address,
        NVDA_ROBINHOOD as Address,
      ]);
      expect(decodeBatch(writeContract)).toEqual([
        [lc(RECIPIENT_A), lc(WETH_ROBINHOOD)],
        [lc(RECIPIENT_A), lc(NVDA_ROBINHOOD)],
        [lc(RECIPIENT_B), lc(WETH_ROBINHOOD)],
        [lc(RECIPIENT_B), lc(NVDA_ROBINHOOD)],
      ]);
    });

    it("de-duplicates fee tokens as well as recipients", async () => {
      const writeContract = vi.fn().mockResolvedValue("0xbeef");
      await claimAllClankerRecipients({ writeContract }, [RECIPIENT_A], CHAIN, [
        NVDA_ROBINHOOD as Address,
        NVDA_ROBINHOOD.toUpperCase().replace("0X", "0x") as Address,
      ]);
      expect(decodeBatch(writeContract)).toEqual([[lc(RECIPIENT_A), lc(NVDA_ROBINHOOD)]]);
    });
  });

  describe("parseHarvestedFees", () => {
    const orderingCases = [
      {
        name: "numeraire sorts below the token → numeraire is currency0 (amount0)",
        token: TOKEN_HIGH,
        numeraire: NVDA_ROBINHOOD,
        amount0: BigInt(1000),
        amount1: BigInt(7),
        expected: BigInt(1000),
      },
      {
        name: "numeraire sorts above the token → numeraire is currency1 (amount1)",
        token: TOKEN_LOW,
        numeraire: NVDA_ROBINHOOD,
        amount0: BigInt(7),
        amount1: BigInt(1000),
        expected: BigInt(1000),
      },
      {
        name: "token between WETH and NVDA, NVDA-paired → NVDA is currency1 (amount1)",
        token: TOKEN_MID,
        numeraire: NVDA_ROBINHOOD,
        amount0: BigInt(7),
        amount1: BigInt(1000),
        expected: BigInt(1000),
      },
      {
        name: "token between WETH and NVDA, WETH-paired → WETH is currency0 (amount0)",
        token: TOKEN_MID,
        numeraire: WETH_ROBINHOOD,
        amount0: BigInt(1000),
        amount1: BigInt(7),
        expected: BigInt(1000),
      },
      {
        name: "WETH-paired, token above → amount0",
        token: TOKEN_HIGH,
        numeraire: WETH_ROBINHOOD,
        amount0: BigInt(1000),
        amount1: BigInt(7),
        expected: BigInt(1000),
      },
      {
        name: "WETH-paired, token below → amount1",
        token: TOKEN_LOW,
        numeraire: WETH_ROBINHOOD,
        amount0: BigInt(7),
        amount1: BigInt(1000),
        expected: BigInt(1000),
      },
    ];
    for (const c of orderingCases) {
      it(`currency ordering uses the numeraire: ${c.name}`, () => {
        const receipt = receiptOf([claimedRewardsLog(c.token, c.amount0, c.amount1)]);
        expect(parseHarvestedFees(receipt, c.token, c.numeraire as Address, CHAIN)).toBe(c.expected);
      });
    }

    it("counts FeesSwapped only when swappedToken is the numeraire", () => {
      const receipt = receiptOf([
        claimedRewardsLog(TOKEN_HIGH, BigInt(1000), BigInt(7)),
        feesSwappedLog(TOKEN_HIGH, NVDA_ROBINHOOD, BigInt(250)),
        // Same tx also swapped something into WETH — irrelevant to a NVDA-paired pool.
        feesSwappedLog(TOKEN_HIGH, WETH_ROBINHOOD, BigInt(999)),
      ]);
      expect(parseHarvestedFees(receipt, TOKEN_HIGH, NVDA_ROBINHOOD as Address, CHAIN)).toBe(BigInt(1250));
    });

    it("ignores ClaimedRewards/FeesSwapped for a DIFFERENT token in the same tx", () => {
      const receipt = receiptOf([
        claimedRewardsLog(TOKEN_HIGH, BigInt(1000), BigInt(7)),
        claimedRewardsLog(TOKEN_LOW, BigInt(4444), BigInt(4444)),
        feesSwappedLog(TOKEN_LOW, NVDA_ROBINHOOD, BigInt(8888)),
      ]);
      expect(parseHarvestedFees(receipt, TOKEN_HIGH, NVDA_ROBINHOOD as Address, CHAIN)).toBe(BigInt(1000));
    });

    it("ignores logs emitted by a contract other than the fee-conversion locker", () => {
      const receipt = receiptOf([
        claimedRewardsLog(TOKEN_HIGH, BigInt(1000), BigInt(7), "0x9999999999999999999999999999999999999999"),
        feesSwappedLog(TOKEN_HIGH, NVDA_ROBINHOOD, BigInt(250), "0x9999999999999999999999999999999999999999"),
      ]);
      expect(parseHarvestedFees(receipt, TOKEN_HIGH, NVDA_ROBINHOOD as Address, CHAIN)).toBe(BigInt(0));
    });

    it("returns 0 for a no-op harvest", () => {
      expect(parseHarvestedFees(receiptOf([]), TOKEN_HIGH, NVDA_ROBINHOOD as Address, CHAIN)).toBe(BigInt(0));
    });

    it("accepts the numeraire in any casing", () => {
      const receipt = receiptOf([
        claimedRewardsLog(TOKEN_HIGH, BigInt(1000), BigInt(7)),
        feesSwappedLog(TOKEN_HIGH, NVDA_ROBINHOOD, BigInt(250)),
      ]);
      expect(parseHarvestedFees(receipt, TOKEN_HIGH, getAddress(NVDA_ROBINHOOD) as Address, CHAIN)).toBe(
        BigInt(1250),
      );
    });
  });

  describe("parseHarvestedWeth (deprecated wrapper)", () => {
    it("REGRESSION: a WETH-paired token computes identically to parseHarvestedFees(…, WETH)", () => {
      // parseHarvestedWeth defaults to Base, so this pins the Base WETH path.
      // TOKEN_HIGH sorts above Base WETH too, so WETH is amount0 either way.
      const receipt = receiptOf([
        claimedRewardsLog(TOKEN_HIGH, BigInt(1000), BigInt(7), BASE_LOCKER),
        feesSwappedLog(TOKEN_HIGH, WETH_BASE, BigInt(250), BASE_LOCKER),
      ]);
      expect(parseHarvestedWeth(receipt, TOKEN_HIGH)).toBe(BigInt(1250));
      expect(parseHarvestedWeth(receipt, TOKEN_HIGH)).toBe(
        parseHarvestedFees(receipt, TOKEN_HIGH, WETH_BASE as Address, BASE_CHAIN),
      );
    });

    it("THE BUG: the WETH-only path reads the TOKEN side of a NVDA-paired harvest as revenue", () => {
      // TOKEN_MID sorts above WETH and below NVDA, so the NVDA (numeraire) side is
      // amount1 = 1000 while amount0 = 5 is the launched token's own side. A
      // WETH-keyed ordering picks amount0 — it books the wrong currency entirely.
      const receipt = receiptOf([
        claimedRewardsLog(TOKEN_MID, BigInt(5), BigInt(1000)),
        feesSwappedLog(TOKEN_MID, NVDA_ROBINHOOD, BigInt(250)),
      ]);
      expect(parseHarvestedFees(receipt, TOKEN_MID, NVDA_ROBINHOOD as Address, CHAIN)).toBe(BigInt(1250));
      expect(parseHarvestedWeth(receipt, TOKEN_MID, CHAIN)).toBe(BigInt(5));
    });

    it("THE BUG: a NVDA-paired harvest reads as ~zero through the WETH-only path", () => {
      // NVDA-paired pool: the token side was converted to NVDA, and NVDA (0x534b…)
      // sorts below TOKEN_HIGH so the numeraire side is amount0.
      const receipt = receiptOf([
        claimedRewardsLog(TOKEN_LOW, BigInt(7), BigInt(1000)),
        feesSwappedLog(TOKEN_LOW, NVDA_ROBINHOOD, BigInt(250)),
      ]);
      // WETH sorts ABOVE TOKEN_LOW too, so the old path grabs amount1 by luck but
      // misses the converted side entirely — and on a pool where the ordering
      // differs it would read the TOKEN side as revenue. Either way it is wrong.
      expect(parseHarvestedWeth(receipt, TOKEN_LOW)).not.toBe(BigInt(1250));
      expect(parseHarvestedFees(receipt, TOKEN_LOW, NVDA_ROBINHOOD as Address, CHAIN)).toBe(BigInt(1250));
    });
  });
});

describe("resolveClankerFeeToken", () => {
  // A token row's `pairedToken` decides which FeeLocker bucket its fees land in.
  // Legacy rows predate the column (the DB default is Base WETH), and a value we
  // do not recognise must NOT be guessed at — guessing is how fees strand.
  const cases: Array<{ name: string; chainId: number; paired: unknown; expected: string | null }> = [
    { name: "null (legacy row) → chain WETH", chainId: CHAIN, paired: null, expected: WETH_ROBINHOOD },
    { name: "undefined → chain WETH", chainId: CHAIN, paired: undefined, expected: WETH_ROBINHOOD },
    { name: "empty string → chain WETH", chainId: CHAIN, paired: "", expected: WETH_ROBINHOOD },
    { name: "WETH → WETH", chainId: CHAIN, paired: WETH_ROBINHOOD, expected: WETH_ROBINHOOD },
    { name: "WETH, upper-cased → WETH", chainId: CHAIN, paired: WETH_ROBINHOOD.toUpperCase().replace("0X", "0x"), expected: WETH_ROBINHOOD },
    { name: "NVDA → NVDA", chainId: CHAIN, paired: NVDA_ROBINHOOD, expected: NVDA_ROBINHOOD },
    { name: "NVDA, checksummed → NVDA", chainId: CHAIN, paired: getAddress(NVDA_ROBINHOOD), expected: NVDA_ROBINHOOD },
    // USDC is a real Clanker fee token on Base, but it is not allow-listed for OUR
    // launches — so a row claiming it is unexpected and must surface, not silently
    // be treated as WETH.
    { name: "unlisted numeraire (USDC) → null", chainId: CHAIN, paired: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", expected: null },
    { name: "not an address → null", chainId: CHAIN, paired: "not-an-address", expected: null },
    { name: "non-string → null", chainId: CHAIN, paired: 42, expected: null },
    // Chain-scoped: NVDA exists on Base only.
    { name: "NVDA on Arbitrum → null", chainId: 42161, paired: NVDA_ROBINHOOD, expected: null },
    { name: "Arbitrum WETH on Arbitrum → that WETH", chainId: 42161, paired: "0x82af49447d8a07e3bd95bd0d56f35241523fbab1", expected: "0x82af49447d8a07e3bd95bd0d56f35241523fbab1" },
  ];
  for (const c of cases) {
    it(c.name, () => {
      const got = resolveClankerFeeToken(c.chainId, c.paired);
      expect(got === null ? null : lc(got)).toBe(c.expected === null ? null : lc(c.expected));
    });
  }
});

describe("planClankerClaims", () => {
  // The locker aggregates per (recipient, fee token) across every pool, so the
  // complete claim set for a fleet is exactly the distinct pairs its tokens imply.
  // A recipient paid by both a WETH-paired and a NVDA-paired launch needs BOTH.
  const R_A = RECIPIENT_A;
  const R_B = RECIPIENT_B;
  const rr = (...addrs: string[]) => addrs.map((recipient) => ({ recipient }));
  const pairs = (p: ReturnType<typeof planClankerClaims>) =>
    p.targets.map((t) => [lc(t.recipient), lc(t.feeToken)]);

  it("REGRESSION: an all-WETH fleet plans exactly one WETH claim per distinct recipient", () => {
    const plan = planClankerClaims(
      [
        { tokenAddress: TOKEN_HIGH, pairedToken: WETH_ROBINHOOD, rewardRecipients: rr(R_A, R_B) },
        { tokenAddress: TOKEN_LOW, pairedToken: WETH_ROBINHOOD, rewardRecipients: rr(R_A) },
      ],
      CHAIN,
    );
    expect(pairs(plan)).toEqual([
      [lc(R_A), lc(WETH_ROBINHOOD)],
      [lc(R_B), lc(WETH_ROBINHOOD)],
    ]);
    expect(plan.unknownPairs).toEqual([]);
  });

  it("a NVDA-paired launch adds the NVDA bucket for its recipients", () => {
    const plan = planClankerClaims(
      [
        { tokenAddress: TOKEN_HIGH, pairedToken: WETH_ROBINHOOD, rewardRecipients: rr(R_A, R_B) },
        { tokenAddress: TOKEN_LOW, pairedToken: NVDA_ROBINHOOD, rewardRecipients: rr(R_A) },
      ],
      CHAIN,
    );
    expect(pairs(plan)).toEqual([
      [lc(R_A), lc(WETH_ROBINHOOD)],
      [lc(R_B), lc(WETH_ROBINHOOD)],
      [lc(R_A), lc(NVDA_ROBINHOOD)],
    ]);
  });

  it("orders WETH buckets before other numeraires", () => {
    const plan = planClankerClaims(
      [{ tokenAddress: TOKEN_LOW, pairedToken: NVDA_ROBINHOOD, rewardRecipients: rr(R_A) },
       { tokenAddress: TOKEN_HIGH, pairedToken: WETH_ROBINHOOD, rewardRecipients: rr(R_A) }],
      CHAIN,
    );
    expect(lc(plan.targets[0].feeToken)).toBe(lc(WETH_ROBINHOOD));
  });

  it("treats a missing pairedToken as WETH (legacy rows)", () => {
    const plan = planClankerClaims(
      [{ tokenAddress: TOKEN_HIGH, pairedToken: null, rewardRecipients: rr(R_A) }],
      CHAIN,
    );
    expect(pairs(plan)).toEqual([[lc(R_A), lc(WETH_ROBINHOOD)]]);
  });

  it("does NOT guess a bucket for an unrecognised paired token — it reports it", () => {
    const USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
    const plan = planClankerClaims(
      [{ tokenAddress: TOKEN_HIGH, pairedToken: USDC, rewardRecipients: rr(R_A) }],
      CHAIN,
    );
    expect(plan.targets).toEqual([]);
    expect(plan.unknownPairs).toEqual([lc(TOKEN_HIGH)]);
  });

  it("still claims the buckets it DOES know when one token in the fleet is unknown", () => {
    const plan = planClankerClaims(
      [
        { tokenAddress: TOKEN_HIGH, pairedToken: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", rewardRecipients: rr(R_A) },
        { tokenAddress: TOKEN_LOW, pairedToken: WETH_ROBINHOOD, rewardRecipients: rr(R_A) },
      ],
      CHAIN,
    );
    expect(pairs(plan)).toEqual([[lc(R_A), lc(WETH_ROBINHOOD)]]);
    expect(plan.unknownPairs).toEqual([lc(TOKEN_HIGH)]);
  });

  it("de-duplicates recipients across casing", () => {
    const plan = planClankerClaims(
      [
        { tokenAddress: TOKEN_HIGH, pairedToken: WETH_ROBINHOOD, rewardRecipients: rr(R_A) },
        { tokenAddress: TOKEN_LOW, pairedToken: WETH_ROBINHOOD, rewardRecipients: rr(getAddress(R_A)) },
      ],
      CHAIN,
    );
    expect(pairs(plan)).toEqual([[lc(R_A), lc(WETH_ROBINHOOD)]]);
  });

  it("ignores missing, empty and malformed recipient entries", () => {
    const plan = planClankerClaims(
      [
        { tokenAddress: TOKEN_HIGH, pairedToken: WETH_ROBINHOOD, rewardRecipients: null },
        { tokenAddress: TOKEN_LOW, pairedToken: WETH_ROBINHOOD, rewardRecipients: [{ recipient: "" }, { recipient: "nope" }, { recipient: R_B }] },
      ],
      CHAIN,
    );
    expect(pairs(plan)).toEqual([[lc(R_B), lc(WETH_ROBINHOOD)]]);
  });

  it("returns an empty plan for an empty fleet", () => {
    expect(planClankerClaims([], CHAIN)).toEqual({ targets: [], unknownPairs: [] });
  });
});

describe("USDG joins the fee-token set on Robinhood", () => {
  it("is included in the buckets a fee sweep reads", () => {
    const tokens = clankerFeeTokens(CHAIN).map((a) => a.toLowerCase());
    expect(tokens).toContain(USDG_ROBINHOOD.toLowerCase());
  });

  it("keeps WETH first so the dominant bucket survives a truncated batch", () => {
    expect(clankerFeeTokens(CHAIN)[0].toLowerCase()).toBe(WETH_ROBINHOOD.toLowerCase());
  });

  it("resolves a USDG-paired coin to the USDG bucket, not WETH", () => {
    expect(resolveClankerFeeToken(CHAIN, USDG_ROBINHOOD)?.toLowerCase()).toBe(
      USDG_ROBINHOOD.toLowerCase(),
    );
  });

  it("does not admit USDG as a fee token on Base", () => {
    expect(clankerFeeTokens(8453).map((a) => a.toLowerCase())).not.toContain(
      USDG_ROBINHOOD.toLowerCase(),
    );
    expect(resolveClankerFeeToken(8453, USDG_ROBINHOOD)).toBeNull();
  });
});
