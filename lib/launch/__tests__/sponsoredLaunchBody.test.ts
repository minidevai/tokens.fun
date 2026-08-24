import { describe, it, expect } from "vitest";
import { buildSponsoredLaunchBody } from "../sponsoredLaunchBody";
import { NVDA_ROBINHOOD, WETH_ROBINHOOD } from "../numeraires";

/**
 * Regression test for a bug that shipped green.
 *
 * `/api/launch/sponsored` was taught to accept and allow-list a `numeraire`, and
 * the route had tests proving it. But the only client never sent the field: the
 * request body was assembled inline in CreateSection.tsx's JSX, which this repo's
 * vitest setup (node env, no jsdom) cannot execute. Both halves were tested in
 * isolation and the seam between them was not.
 *
 * Consequence: a creator picked NVDA, qualified for a gasless launch, and got a
 * WETH-paired coin — while every fee string on the form said NVDA.
 *
 * The body is built here, as data, so the seam is covered.
 */

const BASE = 4663; // Robinhood — the only chain with non-WETH numeraires

const REQUIRED = {
  name: "Test",
  symbol: "TST",
  tokenURI: "ipfs://x",
  chainId: BASE,
} as const;

describe("buildSponsoredLaunchBody", () => {
  it("sends the chosen numeraire so the gasless launch pairs against it", () => {
    const body = buildSponsoredLaunchBody({ ...REQUIRED, numeraireAddress: NVDA_ROBINHOOD });
    expect(body.numeraire).toBe(NVDA_ROBINHOOD);
  });

  it("omits the numeraire for the chain default, preserving today's request shape", () => {
    // The server defaults to WETH when absent, so this keeps the existing fleet's
    // request byte-identical rather than newly asserting a value.
    expect(buildSponsoredLaunchBody({ ...REQUIRED, numeraireAddress: WETH_ROBINHOOD }).numeraire)
      .toBeUndefined();
  });

  it.each(["", null, undefined])("omits the numeraire when nothing is selected (%s)", (v) => {
    expect(
      buildSponsoredLaunchBody({ ...REQUIRED, numeraireAddress: v as string }).numeraire,
    ).toBeUndefined();
  });

  it("omits a numeraire that is not allow-listed rather than sending it", () => {
    // The server would 400 it anyway; not sending it keeps the client honest and
    // avoids a confusing failure for a value the picker could never produce.
    const body = buildSponsoredLaunchBody({
      ...REQUIRED,
      numeraireAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", // USDC
    });
    expect(body.numeraire).toBeUndefined();
  });

  it("does not treat Base NVDA as valid on another chain", () => {
    const body = buildSponsoredLaunchBody({
      ...REQUIRED,
      chainId: 42161,
      numeraireAddress: NVDA_ROBINHOOD,
    });
    expect(body.numeraire).toBeUndefined();
  });

  it("carries the required launch fields through unchanged", () => {
    const body = buildSponsoredLaunchBody({
      ...REQUIRED,
      imageUrl: "https://img",
      description: "d",
      website: "https://w",
      twitter: "https://t",
      telegram: "https://tg",
      farcaster: "https://f",
      numeraireAddress: NVDA_ROBINHOOD,
    });
    expect(body).toMatchObject({
      name: "Test",
      symbol: "TST",
      tokenURI: "ipfs://x",
      chainId: BASE,
      imageUrl: "https://img",
      description: "d",
      website: "https://w",
      twitter: "https://t",
      telegram: "https://tg",
      farcaster: "https://f",
    });
  });

  it("maps blank optional fields to undefined, not empty strings", () => {
    const body = buildSponsoredLaunchBody({ ...REQUIRED, imageUrl: "", website: "" });
    expect(body.imageUrl).toBeUndefined();
    expect(body.website).toBeUndefined();
  });
});

/**
 * The same seam, a second time.
 *
 * `/api/launch/sponsored` now resolves a referral server-side and pays the
 * referrer 500 bps out of the platform slice. That is worth nothing if the only
 * client never sends the code — which is exactly how the `numeraire` bug above
 * shipped green. The body is the seam; cover it here.
 */
describe("buildSponsoredLaunchBody — referral code", () => {
  it("carries the referral code so the server can resolve it", () => {
    const body = buildSponsoredLaunchBody({ ...REQUIRED, referralCode: "mycode" } as never);
    expect(body.referralCode).toBe("mycode");
  });

  it("omits the field entirely when there is no referral", () => {
    const body = buildSponsoredLaunchBody({ ...REQUIRED } as never);
    expect(body.referralCode).toBeUndefined();
  });

  it("treats a blank or whitespace code as no referral", () => {
    for (const blank of ["", "   "]) {
      const body = buildSponsoredLaunchBody({ ...REQUIRED, referralCode: blank } as never);
      expect(body.referralCode, JSON.stringify(blank)).toBeUndefined();
    }
  });

  /**
   * A CODE, never a wallet. The route resolves the code against the DB; accepting
   * an address here would let a caller redirect 5% of a coin's fees to anyone.
   */
  it("sends no referrer wallet field at all", () => {
    const body = buildSponsoredLaunchBody({
      ...REQUIRED,
      referralCode: "mycode",
      referrerWallet: "0x" + "9".repeat(40),
    } as never);
    expect(body).not.toHaveProperty("referrerWallet");
  });
});
