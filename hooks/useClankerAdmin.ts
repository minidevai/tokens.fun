"use client";

/**
 * Clanker admin hook — shows the CONNECTED wallet's claimable WETH and lets them
 * claim it. Claims are permissionless and per-recipient (the FeeLocker aggregates
 * each recipient's WETH across all their Clanker pools), so we show the viewer
 * their own claimable rather than a misleading per-token/per-recipient breakdown.
 * The fee cron also claims automatically; this is a manual pull + visibility.
 */
import { useCallback, useEffect, useState } from "react";
import { useWallets } from "@privy-io/react-auth";
import { createPublicClient, createWalletClient, http, custom, getAddress, type Address } from "viem";
import { base } from "viem/chains";
import { availableClankerWeth, claimClankerWeth } from "@/lib/launch/clankerFees";

function publicClient() {
  const rpc = process.env.NEXT_PUBLIC_BASE_RPC_URL || "https://base.publicnode.com";
  return createPublicClient({ chain: base, transport: http(rpc) });
}

export function useClankerAdmin() {
  const { wallets } = useWallets();
  const [address, setAddress] = useState<Address | null>(null);
  const [claimableWei, setClaimableWei] = useState<bigint>(BigInt(0));
  const [loading, setLoading] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const wallet = wallets[0];
    if (!wallet) {
      setAddress(null);
      setClaimableWei(BigInt(0));
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const provider = await wallet.getEthereumProvider();
      const accounts = (await provider.request({ method: "eth_accounts" })) as string[];
      const acct = accounts?.[0] ? getAddress(accounts[0]) : null;
      setAddress(acct);
      if (!acct) {
        setClaimableWei(BigInt(0));
        return;
      }
      setClaimableWei(await availableClankerWeth(publicClient(), acct));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [wallets]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const claim = useCallback(async () => {
    const wallet = wallets[0];
    if (!wallet) {
      setError("Connect a wallet to claim.");
      return;
    }
    setClaiming(true);
    setError(null);
    try {
      const provider = await wallet.getEthereumProvider();
      const accounts = (await provider.request({ method: "eth_requestAccounts" })) as string[];
      const acct = getAddress(accounts[0]);
      const pc = publicClient();
      const walletClient = createWalletClient({ account: acct, chain: base, transport: custom(provider) });
      const txHash = await claimClankerWeth(walletClient, acct);
      await pc.waitForTransactionReceipt({ hash: txHash, timeout: 60_000 });
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setClaiming(false);
    }
  }, [wallets, refresh]);

  return { address, claimableWei, loading, claiming, error, refresh, claim };
}
