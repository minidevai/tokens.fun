"use client";

import { useCallback } from "react";
import { usePrivy } from "@privy-io/react-auth";

export interface SponsorEligibility {
  eligible: boolean;
  reason?: string;
  remaining?: number;
}

export interface SponsoredLaunchInput {
  name: string;
  symbol: string;
  tokenURI: string; // ipfs://
  chainId: number;
  imageUrl?: string;
  description?: string;
  website?: string;
  twitter?: string;
  telegram?: string;
  farcaster?: string;
  /**
   * Allow-listed numeraire the coin should pair against. Omit for the chain
   * default (WETH). The server re-validates this against the allow-list and
   * refuses before anything mints — this field only carries the choice.
   */
  numeraire?: string;
}

export interface SponsoredLaunchResult {
  success: boolean;
  tokenAddress?: string;
  txHash?: string;
  error?: string;
  /** Server reason on failure (e.g. "gas-wallet-low"), so the caller can decide
   *  to fall back to a user-signed launch instead of surfacing a hard error. */
  reason?: string;
}

/**
 * Client for the gasless (platform-sponsored) launch flow. Eligibility + the
 * launch itself are enforced server-side from the verified Privy session; these
 * calls just pass the session token. The user signs NOTHING on the sponsored path.
 */
export function useSponsoredLaunch() {
  const { getAccessToken } = usePrivy();

  const checkEligibility = useCallback(
    async (chainId: number): Promise<SponsorEligibility> => {
      try {
        const token = await getAccessToken();
        if (!token) return { eligible: false, reason: "unauthenticated" };
        // Send the target chain: sponsorship depends on the gas wallet being
        // funded on THAT chain, so the server must evaluate it per-chain.
        const res = await fetch("/api/launch/sponsor-eligibility", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ chainId }),
        });
        if (!res.ok) return { eligible: false };
        return (await res.json()) as SponsorEligibility;
      } catch {
        return { eligible: false };
      }
    },
    [getAccessToken],
  );

  const launchSponsored = useCallback(
    async (input: SponsoredLaunchInput): Promise<SponsoredLaunchResult> => {
      try {
        const token = await getAccessToken();
        if (!token) return { success: false, error: "Please sign in and try again." };
        const res = await fetch("/api/launch/sponsored", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify(input),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) {
          return {
            success: false,
            error: data.error || data.reason || "Sponsored launch failed",
            reason: data.reason,
          };
        }
        return { success: true, tokenAddress: data.tokenAddress, txHash: data.txHash };
      } catch (e) {
        return { success: false, error: e instanceof Error ? e.message : "Sponsored launch failed" };
      }
    },
    [getAccessToken],
  );

  return { checkEligibility, launchSponsored };
}
