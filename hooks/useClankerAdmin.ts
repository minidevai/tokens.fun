"use client";

/**
 * Arbitrum/Clanker fee admin — the additive counterpart to useDopplerAdmin.
 * Clanker's claim flow is different from Doppler's single collectFees(poolId):
 *
 *   1. LpLocker.collectRewards(token)            — permissionless harvest → feeLocker
 *   2. feeLocker.availableFees(owner, WETH)      — read claimable (in WETH)
 *   3. feeLocker.claim(owner, WETH)              — withdraw
 *
 * All recipients were configured token:"Paired", so fees arrive as WETH.
 * Ported from the verified clankerFees module (collect tx 0xe445ae45… on Arbitrum).
 */
import { useCallback, useEffect, useState } from "react";
import { useWallets } from "@privy-io/react-auth";
import {
  createPublicClient,
  createWalletClient,
  custom,
  http,
  formatEther,
  type Address,
} from "viem";
import { arbitrum } from "viem/chains";
import {
  CLANKER_ARBITRUM,
  collectClankerRewards,
  availableClankerFees,
  claimClankerFees,
} from "@/lib/launch/clankerFees";

export function useClankerAdmin(tokenAddress?: string) {
  const { wallets } = useWallets();
  const [account, setAccount] = useState<Address | null>(null);
  const [availableWeth, setAvailableWeth] = useState<string>("0");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const rpc = process.env.NEXT_PUBLIC_ARBITRUM_RPC_URL || "https://arb1.arbitrum.io/rpc";
  const publicClient = createPublicClient({ chain: arbitrum, transport: http(rpc) });

  const refresh = useCallback(async () => {
    if (!tokenAddress || !wallets.length) return;
    setLoading(true);
    try {
      const provider = await wallets[0].getEthereumProvider();
      const accounts = (await provider.request({ method: "eth_requestAccounts" })) as string[];
      const owner = accounts[0] as Address;
      setAccount(owner);
      const weth = await availableClankerFees(publicClient, owner, CLANKER_ARBITRUM.weth);
      setAvailableWeth(formatEther(weth));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to read fees");
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tokenAddress, wallets]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function walletClientFor(): Promise<{ wallet: ReturnType<typeof createWalletClient>; owner: Address }> {
    const provider = await wallets[0].getEthereumProvider();
    const accounts = (await provider.request({ method: "eth_requestAccounts" })) as string[];
    const owner = accounts[0] as Address;
    // Make sure we're on Arbitrum before writing.
    const current = parseInt((await provider.request({ method: "eth_chainId" })) as string, 16);
    if (current !== arbitrum.id) {
      await provider.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: "0xa4b1" }],
      });
    }
    const wallet = createWalletClient({ account: owner, chain: arbitrum, transport: custom(provider) });
    return { wallet, owner };
  }

  /** Harvest pool fees into the fee locker (permissionless). */
  const collect = useCallback(async () => {
    if (!tokenAddress || !wallets.length) return;
    setBusy(true);
    setError(null);
    setTxHash(null);
    try {
      const { wallet } = await walletClientFor();
      const hash = await collectClankerRewards(wallet, tokenAddress as Address);
      await publicClient.waitForTransactionReceipt({ hash });
      setTxHash(hash);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Collect failed");
    } finally {
      setBusy(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tokenAddress, wallets, refresh]);

  /** Withdraw the caller's accrued WETH fees. */
  const claim = useCallback(async () => {
    if (!wallets.length) return;
    setBusy(true);
    setError(null);
    setTxHash(null);
    try {
      const { wallet, owner } = await walletClientFor();
      const hash = await claimClankerFees(wallet, owner, CLANKER_ARBITRUM.weth);
      await publicClient.waitForTransactionReceipt({ hash });
      setTxHash(hash);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Claim failed");
    } finally {
      setBusy(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wallets, refresh]);

  return { account, availableWeth, loading, busy, txHash, error, collect, claim, refresh };
}
