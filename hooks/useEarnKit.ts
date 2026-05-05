"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import { EarnKit, type UserBalance } from "@earnkit/earn";

/**
 * Lazily-instantiated EarnKit singleton scoped to the tokens.fun agent.
 *
 * Same agent ID as minidev-web's web app — credits are pooled across both
 * surfaces, so what users top up here counts toward what they spend in the
 * build flow (and vice versa).
 *
 * Returns null when:
 *   - NEXT_PUBLIC_CREDS_OFF=true is set (used to disable the credit gate
 *     for development without un-instantiating the SDK)
 *   - Either env var is missing
 *
 * Memoised at module scope — every component using this hook shares the
 * same instance, so React Query cache hits work correctly.
 */
let _instance: EarnKit | null | undefined;

function getEarnKit(): EarnKit | null {
  if (_instance !== undefined) return _instance;

  const credsOff = process.env.NEXT_PUBLIC_CREDS_OFF === "true";
  const agentId = process.env.NEXT_PUBLIC_EARNKIT_AGENT_ID;
  const apiKey = process.env.NEXT_PUBLIC_EARNKIT_API_KEY;

  if (credsOff || !agentId || !apiKey) {
    if (typeof window !== "undefined") {
      console.log(
        "[earnkit] disabled —",
        credsOff ? "CREDS_OFF flag set" : "agentId/apiKey missing",
      );
    }
    _instance = null;
    return null;
  }

  _instance = new EarnKit({ agentId, apiKey });
  return _instance;
}

export type UseEarnKitResult = {
  /** EarnKit SDK instance, or null when credits are disabled / unconfigured. */
  earnKit: EarnKit | null;
  /** Connected wallet address in EIP-55 checksum form (what EarnKit indexes by). */
  walletAddress: string | undefined;
  /** Whether Privy is ready and the user is authenticated with a wallet. */
  ready: boolean;
  /** Current balance, or undefined while loading. */
  balance: UserBalance | undefined;
  isBalanceLoading: boolean;
  refetchBalance: () => void;
};

export function useEarnKit(): UseEarnKitResult {
  const { ready, authenticated } = usePrivy();
  const { wallets } = useWallets();
  const walletAddress = wallets[0]?.address;

  const earnKit = useMemo(() => getEarnKit(), []);

  const enabled = Boolean(
    earnKit && walletAddress && ready && authenticated,
  );

  const { data, isLoading, refetch } = useQuery<UserBalance>({
    queryKey: ["earnkit-balance", walletAddress],
    queryFn: async () => {
      if (!earnKit || !walletAddress) {
        throw new Error("EarnKit or wallet not available");
      }
      // EarnKit's getBalance is case-sensitive on wallet address. Privy's
      // useWallets() returns the EIP-55 checksum form, which is what
      // EarnKit indexes by, so we pass it through verbatim. (Lowercasing
      // here would silently return 0 for accounts funded via the UI.)
      return earnKit.getBalance({ walletAddress });
    },
    enabled,
    placeholderData: { eth: "0", credits: "0" },
    staleTime: 1000 * 30, // 30s
    refetchInterval: 1000 * 60, // 1min
  });

  return {
    earnKit,
    walletAddress,
    ready: ready && authenticated,
    balance: data,
    isBalanceLoading: isLoading,
    refetchBalance: () => {
      void refetch();
    },
  };
}
