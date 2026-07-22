"use client";

/**
 * Clanker admin hook — full parity with Clanker's own admin. Reads, for the
 * connected wallet + this token:
 *   - claimable WETH fees (FeeLocker aggregates per-recipient across all pools)
 *   - the token's reward positions (recipient + admin + bps each)
 *   - the vault allocation + currently-claimable vested amount
 * and exposes the write actions: claim fees, claim vault, update a position's
 * recipient/admin. Every write is gated on-chain (only a position's admin can move
 * it; only the vault admin can claim), but we also surface the caller's rights so
 * the UI can disable controls they can't use.
 */
import { useCallback, useEffect, useState } from "react";
import { useWallets } from "@privy-io/react-auth";
import { createPublicClient, createWalletClient, http, custom, getAddress, isAddress, type Address } from "viem";
import { base } from "viem/chains";
import {
  availableClankerWeth,
  claimClankerWeth,
  claimAllClankerRecipients,
} from "@/lib/launch/clankerFees";
import {
  readClankerRewardPositions,
  readClankerVault,
  updateClankerRewardRecipient,
  updateClankerRewardAdmin,
  claimClankerVault,
  type ClankerRewardPosition,
  type ClankerVaultInfo,
} from "@/lib/launch/clankerAdmin";

function publicClient() {
  const rpc = process.env.NEXT_PUBLIC_BASE_RPC_URL || "https://base.publicnode.com";
  return createPublicClient({ chain: base, transport: http(rpc) });
}

export type ClankerAdmin = ReturnType<typeof useClankerAdmin>;

export function useClankerAdmin(tokenAddress?: string, enabled: boolean = true) {
  const { wallets } = useWallets();
  const [address, setAddress] = useState<Address | null>(null);
  const [claimableWei, setClaimableWei] = useState<bigint>(BigInt(0)); // connected wallet's share
  const [totalClaimableWei, setTotalClaimableWei] = useState<bigint>(BigInt(0)); // all beneficiaries
  const [positions, setPositions] = useState<ClankerRewardPosition[]>([]);
  const [vault, setVault] = useState<ClankerVaultInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null); // which action is in-flight
  const [error, setError] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);
  // The action label that produced the current error/txHash, so each admin card
  // only surfaces feedback for ITS OWN action (they share this one hook instance).
  const [resultFor, setResultFor] = useState<string | null>(null);

  const token = tokenAddress && isAddress(tokenAddress) ? (getAddress(tokenAddress) as Address) : null;

  const refresh = useCallback(async () => {
    if (!enabled) return; // Doppler token — don't hit the Clanker locker.
    const wallet = wallets[0];
    setLoading(true);
    setError(null);
    setResultFor(null);
    try {
      const pc = publicClient();
      let acct: Address | null = null;
      if (wallet) {
        const provider = await wallet.getEthereumProvider();
        const accounts = (await provider.request({ method: "eth_accounts" })) as string[];
        acct = accounts?.[0] ? getAddress(accounts[0]) : null;
      }
      setAddress(acct);
      // Each read is independent + fault-isolated: a token not registered in the
      // Clanker locker (reward read reverts) must not blank the others.
      const [claimable, pos, v] = await Promise.all([
        acct ? availableClankerWeth(pc, acct).catch(() => BigInt(0)) : Promise.resolve(BigInt(0)),
        token ? readClankerRewardPositions(pc, token).catch(() => []) : Promise.resolve([]),
        token ? readClankerVault(pc, token) : Promise.resolve(null),
      ]);
      setClaimableWei(claimable);
      setPositions(pos);
      setVault(v);
      // Total claimable across ALL distinct beneficiaries — powers the "claim for
      // everyone" button (each recipient's aggregate WETH in the fee locker).
      const distinct = [...new Set(pos.map((p) => p.recipient.toLowerCase()))];
      const perRecipient = await Promise.all(
        distinct.map((r) => availableClankerWeth(pc, getAddress(r)).catch(() => BigInt(0))),
      );
      setTotalClaimableWei(perRecipient.reduce((s, x) => s + x, BigInt(0)));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [wallets, token, enabled]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Shared write plumbing: resolve the connected account + a walletClient, run the
  // action, wait for the receipt, then refresh. `label` tags which control is busy.
  const runWrite = useCallback(
    async (label: string, fn: (walletClient: ReturnType<typeof createWalletClient>, acct: Address) => Promise<`0x${string}`>) => {
      const wallet = wallets[0];
      if (!wallet) {
        setError("Connect a wallet first.");
        setResultFor(label);
        return;
      }
      setBusy(label);
      setError(null);
      setTxHash(null);
      setResultFor(null);
      try {
        const provider = await wallet.getEthereumProvider();
        const accounts = (await provider.request({ method: "eth_requestAccounts" })) as string[];
        const acct = getAddress(accounts[0]);
        const walletClient = createWalletClient({ account: acct, chain: base, transport: custom(provider) });
        const hash = await fn(walletClient, acct);
        setTxHash(hash);
        setResultFor(label);
        await publicClient().waitForTransactionReceipt({ hash, timeout: 90_000 });
        await refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        setResultFor(label);
      } finally {
        setBusy(null);
      }
    },
    [wallets, refresh],
  );

  // Claim fees for EVERY beneficiary of this token in one tx (Multicall3). Each
  // claim is permissionless and pays the recipient, so one click pushes platform,
  // creator, MINI (and referrer) their WETH — not just the connected wallet.
  // Falls back to the connected wallet if positions haven't loaded.
  const claim = useCallback(
    () =>
      runWrite("claim-fees", (wc, acct) => {
        const recipients = positions.map((p) => p.recipient as Address);
        return recipients.length > 0
          ? claimAllClankerRecipients(wc, recipients)
          : claimClankerWeth(wc, acct);
      }),
    [runWrite, positions],
  );

  const claimVault = useCallback(
    () => {
      if (!token) return Promise.resolve();
      return runWrite("claim-vault", (wc, acct) => claimClankerVault(wc, token, acct));
    },
    [runWrite, token],
  );

  const updateRecipient = useCallback(
    (index: number, newRecipient: string) => {
      if (!token || !isAddress(newRecipient)) {
        setError("Enter a valid recipient address.");
        return Promise.resolve();
      }
      return runWrite(`recipient-${index}`, (wc) =>
        updateClankerRewardRecipient(wc, token, index, getAddress(newRecipient)),
      );
    },
    [runWrite, token],
  );

  const updateAdmin = useCallback(
    (index: number, newAdmin: string) => {
      if (!token || !isAddress(newAdmin)) {
        setError("Enter a valid admin address.");
        return Promise.resolve();
      }
      return runWrite(`admin-${index}`, (wc) =>
        updateClankerRewardAdmin(wc, token, index, getAddress(newAdmin)),
      );
    },
    [runWrite, token],
  );

  const isRewardAdmin = useCallback(
    (index: number) =>
      !!address && positions[index]?.admin?.toLowerCase() === address.toLowerCase(),
    [address, positions],
  );
  const isVaultAdmin = !!address && !!vault && vault.admin.toLowerCase() === address.toLowerCase();

  return {
    address,
    claimableWei,
    totalClaimableWei,
    positions,
    vault,
    isVaultAdmin,
    isRewardAdmin,
    loading,
    busy,
    error,
    txHash,
    resultFor,
    refresh,
    claim,
    claimVault,
    updateRecipient,
    updateAdmin,
  };
}
