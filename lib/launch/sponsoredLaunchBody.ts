/**
 * The request body for the gasless (platform-sponsored) launch.
 *
 * This exists as a pure function rather than an object literal inside JSX for one
 * reason: it is a seam that already broke silently. `/api/launch/sponsored` was
 * taught to accept and allow-list a `numeraire`, with route tests proving it — but
 * the only client never sent the field, because the body was assembled inline in
 * a component this repo's vitest setup (node env, no jsdom) cannot execute. Both
 * halves were green in isolation and a creator who picked a non-WETH numeraire
 * got a WETH coin.
 *
 * Building the body as data keeps it under test.
 */
import { deployNumeraireParam } from "./numeraireCopy";

export interface SponsoredLaunchBodyParams {
  /** Referral code from the ?ref= link, if any. */
  referralCode?: string;
  name: string;
  symbol: string;
  tokenURI: string;
  chainId: number;
  imageUrl?: string;
  description?: string;
  website?: string;
  twitter?: string;
  telegram?: string;
  farcaster?: string;
  /** Whatever the numeraire picker currently holds ("" = nothing chosen). */
  numeraireAddress?: string | null;
}

export interface SponsoredLaunchBody {
  /** Referral CODE, resolved server-side. Absent when there is no referral. */
  referralCode?: string;
  name: string;
  symbol: string;
  tokenURI: string;
  chainId: number;
  imageUrl?: string;
  description?: string;
  website?: string;
  twitter?: string;
  telegram?: string;
  farcaster?: string;
  /**
   * Omitted for the chain default, so the existing fleet's request stays exactly
   * as it was. The server re-validates whatever arrives against the allow-list and
   * defaults to WETH when absent — this is a UX-level convenience, not the gate.
   */
  numeraire?: string;
}

const blankToUndefined = (v?: string) => (v && v.trim() ? v : undefined);

export function buildSponsoredLaunchBody(p: SponsoredLaunchBodyParams): SponsoredLaunchBody {
  return {
    name: p.name,
    symbol: p.symbol,
    tokenURI: p.tokenURI,
    chainId: p.chainId,
    imageUrl: blankToUndefined(p.imageUrl),
    description: blankToUndefined(p.description),
    website: blankToUndefined(p.website),
    twitter: blankToUndefined(p.twitter),
    telegram: blankToUndefined(p.telegram),
    farcaster: blankToUndefined(p.farcaster),
    // Same resolution the user-signed path uses, so the two launch routes cannot
    // disagree about what "the selected numeraire" means.
    numeraire: deployNumeraireParam(p.chainId, p.numeraireAddress),
    // A CODE, never a wallet. The route resolves it against the referral table
    // and blocks self-referral there; accepting an address from the client would
    // let a caller redirect 500 bps of a coin's fees to anyone.
    referralCode: blankToUndefined(p.referralCode),
  };
}
