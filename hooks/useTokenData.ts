"use client";

import { useState, useEffect } from "react";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";
import { buildTokenDataRequests } from "@/hooks/tokenDataRequests";

export interface VaultData {
  hasVault: boolean;
  admin?: string;
  totalAmount?: string;
  claimedAmount?: string;
  remainingLocked?: string;
  availableToClaim?: string;
  lockupEnd?: number;
  vestingEnd?: number;
  isLocked?: boolean;
  isVesting?: boolean;
  isFullyVested?: boolean;
  vaultedPercentage?: string;
  totalSupply?: string;
  decimals?: number;
}

export interface DevBuyData {
  devBuyEth: number | null;
  devBuyWei: string | null;
  txHash?: string;
}

interface TokenDataResult {
  vaultData: VaultData | null;
  devBuyData: DevBuyData | null;
  loading: boolean;
  error: Error | null;
}

/**
 * Load the data behind the Tokenomics tab: vault state and the launch dev buy.
 *
 * Fetched ONCE per mount, deliberately. Both values are fixed at launch (a
 * vault contract's schedule and a single historical buy tx), and both cost
 * money to read — vault-info is an Alchemy RPC read, dev-buy is two Basescan
 * calls. The previous 30s poll re-bought the same answer for as long as a page
 * stayed open.
 *
 * The Holders and Trades tabs used to ride along here via /api/holders (2
 * Moralis calls per request) and /api/token-data. Both tabs and both routes
 * were removed on 2026-08-27; see lib/coin/buildTokenomics.ts.
 */
export function useTokenData(
  contractAddress: string,
  poolAddress: string,
  chainId: number,
): TokenDataResult {
  const [vaultData, setVaultData] = useState<VaultData | null>(null);
  const [devBuyData, setDevBuyData] = useState<DevBuyData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!contractAddress || !poolAddress) {
      setLoading(false);
      return;
    }

    let cancelled = false;

    async function fetchData() {
      try {
        setLoading(true);

        // Each request has a hard timeout and swallows its own error, so one
        // slow or hanging route can never freeze the other — that infinite
        // hang is why the tabs used to buffer forever.
        const TIMEOUT_MS = 12_000;
        const [vaultInfoUrl, devBuyUrl] = buildTokenDataRequests(
          contractAddress,
          chainId,
        );
        const [vaultInfoRes, devBuyRes] = await Promise.all([
          fetchWithTimeout(vaultInfoUrl, { timeoutMs: TIMEOUT_MS }).catch(() => null),
          fetchWithTimeout(devBuyUrl, { timeoutMs: TIMEOUT_MS }).catch(() => null),
        ]);

        let vaultInfo: VaultData | null = null;
        try {
          if (vaultInfoRes && vaultInfoRes.ok) {
            const vaultJson = await vaultInfoRes.json();
            vaultInfo =
              vaultJson.success && vaultJson.hasVault
                ? { hasVault: true, ...vaultJson.data }
                : { hasVault: false };
          }
        } catch (vaultError) {
          console.warn("Failed to fetch vault info:", vaultError);
          vaultInfo = { hasVault: false };
        }

        let devBuy: DevBuyData | null = null;
        try {
          if (devBuyRes && devBuyRes.ok) {
            const devBuyJson = await devBuyRes.json();
            if (devBuyJson.success) devBuy = devBuyJson.data;
          }
        } catch (devBuyError) {
          console.warn("Failed to fetch dev buy data:", devBuyError);
        }

        if (!cancelled) {
          setVaultData(vaultInfo);
          setDevBuyData(devBuy);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err : new Error("Failed to fetch"));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    fetchData();

    return () => {
      cancelled = true;
    };
  }, [contractAddress, poolAddress, chainId]);

  return { vaultData, devBuyData, loading, error };
}
