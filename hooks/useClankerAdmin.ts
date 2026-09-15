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
import { createPublicClient, createWalletClient, custom, getAddress, isAddress, type Address } from "viem";
import { getChain } from "@/lib/chains/registry";
import { chainTransport } from "@/lib/launch/chainRpc";
import { ensureWalletChain } from "@/lib/chains/ensureWalletChain";
import { toUserFacingError } from "@/lib/errors/userFacingError";
import {
  availableClankerFees,
  claimAllClankerRecipients,
} from "@/lib/launch/clankerFees";
import {
  claimFeeTokensFor,
  buildClaimableBalances,
  totalClaimableIsZero,
  type ClaimableBalance,
} from "@/lib/launch/clankerClaimable";
import {
  readClankerRewardPositions,
  readClankerVault,
  updateClankerRewardRecipient,
  updateClankerRewardAdmin,
  claimClankerVault,
  type ClankerRewardPosition,
  type ClankerVaultInfo,
} from "@/lib/launch/clankerAdmin";

function publicClient(chainId: number) {
  const c = getChain(chainId);
  // Fallback transport across several CORS-friendly endpoints, not a single
  // http(rpcUrl). In the browser rpcUrl resolves to the public, rate-limited
  // mainnet.base.org, which intermittently fails the LARGE `tokenRewards` struct
  // read (readClankerRewardPositions) while simpler reads on the same client
  // survive — the "your share shows, total is —, Claim disabled" bug. chainTransport
  // degrades gracefully client-side (server-only RPC envs are undefined and dropped;
  // browser-403 endpoints are skipped by viem's fallback), giving real endpoint
  // diversity so one saturated node no longer empties the read.
  return createPublicClient({ chain: c.viemChain, transport: chainTransport(chainId) });
}

export type ClankerAdmin = ReturnType<typeof useClankerAdmin>;

export function useClankerAdmin(
  tokenAddress?: string,
  enabled: boolean = true,
  chainId: number = 8453,
  /**
   * The coin's numeraire (deployed_tokens.paired_token). Decides which FeeLocker
   * buckets to read: a MINI-paired coin accrues fees in MINI, and reading only
   * the WETH bucket showed zero and left the claim button disabled.
   */
  pairedToken?: string | null,
) {
  const { wallets } = useWallets();
  const [address, setAddress] = useState<Address | null>(null);
  // Per-numeraire, not a single WETH figure — see lib/launch/clankerClaimable.ts.
  const [claimable, setClaimable] = useState<ClaimableBalance[]>([]); // connected wallet's share
  const [totalClaimable, setTotalClaimable] = useState<ClaimableBalance[]>([]); // all beneficiaries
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
    // NOTE: do NOT clear resultFor/txHash here. run() calls refresh() right after a
    // successful action, so clearing the result here made the success tx link flash
    // and vanish instantly. The result now persists until the next action clears it
    // (run() resets it at its start) or the user leaves the page (unmount).
    try {
      const pc = publicClient(chainId);
      let acct: Address | null = null;
      if (wallet) {
        const provider = await wallet.getEthereumProvider();
        const accounts = (await provider.request({ method: "eth_accounts" })) as string[];
        acct = accounts?.[0] ? getAddress(accounts[0]) : null;
      }
      setAddress(acct);
      // Each read is independent + fault-isolated: a token not registered in the
      // Clanker locker (reward read reverts) must not blank the others.
      // WETH plus this coin's own numeraire. A WETH-paired coin yields exactly one
      // fee token, so the existing fleet makes no extra metered RPC calls.
      const feeTokens = claimFeeTokensFor(chainId, pairedToken);
      const [mine, pos, v] = await Promise.all([
        acct
          ? Promise.all(
              feeTokens.map((ft) =>
                availableClankerFees(pc, acct as Address, ft as Address, chainId).catch(() => BigInt(0)),
              ),
            )
          : Promise.resolve(feeTokens.map(() => BigInt(0))),
        token ? readClankerRewardPositions(pc, token, chainId).catch(() => []) : Promise.resolve([]),
        token ? readClankerVault(pc, token, chainId) : Promise.resolve(null),
      ]);
      setClaimable(buildClaimableBalances(chainId, feeTokens, mine));
      setPositions(pos);
      setVault(v);
      // Total claimable across ALL distinct beneficiaries — powers the "claim for
      // everyone" button (each recipient's aggregate WETH in the fee locker).
      //
      // The reward-position read (`readClankerRewardPositions`) is a big struct read
      // that can come back empty on an RPC hiccup even when the simpler per-wallet
      // fee read succeeds — the exact "your share shows, total is —, button disabled"
      // failure. When positions are empty we still know ONE beneficiary for certain:
      // the connected wallet. Fall back to it so a creator can always claim their own
      // earned share instead of being blocked on money the wallet genuinely holds.
      // `claim()` already claims [acct] in this same fallback case.
      const fromPositions = [...new Set(pos.map((p) => p.recipient.toLowerCase()))];
      const distinct =
        fromPositions.length > 0 ? fromPositions : acct ? [acct.toLowerCase()] : [];
      const perFeeToken = await Promise.all(
        feeTokens.map(async (ft) => {
          const each = await Promise.all(
            distinct.map((r) =>
              availableClankerFees(pc, getAddress(r), ft as Address, chainId).catch(() => BigInt(0)),
            ),
          );
          return each.reduce((s, x) => s + x, BigInt(0));
        }),
      );
      setTotalClaimable(buildClaimableBalances(chainId, feeTokens, perFeeToken));
    } catch (e) {
      // Same rule as the write path: a failed read must not paste an RPC dump
      // into the card either.
      console.error("[clanker-admin] refresh failed", e);
      setError(toUserFacingError(e));
    } finally {
      setLoading(false);
    }
  }, [wallets, token, enabled, chainId, pairedToken]);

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
        // The wallet must actually BE on the token's chain, not just be told about
        // it below. Without this, a Robinhood coin's claim dies inside viem with
        // ChainMismatchError (wallet 8453 vs target 4663) and nothing is signed.
        await ensureWalletChain(provider, chainId);
        const walletClient = createWalletClient({ account: acct, chain: getChain(chainId).viemChain, transport: custom(provider) });
        const hash = await fn(walletClient, acct);
        setTxHash(hash);
        setResultFor(label);
        await publicClient(chainId).waitForTransactionReceipt({ hash, timeout: 90_000 });
        await refresh();
      } catch (e) {
        // NEVER setError(e.message) here. viem's message is shortMessage +
        // "Request Arguments:" with the FULL calldata, and this path batches
        // through Multicall3 aggregate3 — kilobytes of hex rendered into the
        // Claim card. The raw error belongs in the console; the user gets a
        // sentence they can act on.
        console.error(`[clanker-admin] ${label} failed`, e);
        setError(toUserFacingError(e));
        setResultFor(label);
      } finally {
        setBusy(null);
      }
    },
    [wallets, refresh, chainId],
  );

  // Claim fees for EVERY beneficiary of this token in one tx (Multicall3). Each
  // claim is permissionless and pays the recipient, so one click pushes platform,
  // creator, buyback (and referrer) their share in the coin's PAIRED token — not
  // just the connected wallet.
  //
  // The fallback runs when the reward-position read came back empty, which any
  // RPC hiccup can cause (it is catch-guarded to []). It must still sweep EVERY
  // fee bucket: claiming only feeTokens[0] (always WETH) on an NVDA-paired coin
  // would report success while leaving the NVDA balance untouched.
  const claim = useCallback(
    () =>
      runWrite("claim-fees", (wc, acct) => {
        const recipients = positions.map((p) => p.recipient as Address);
        const feeTokens = claimFeeTokensFor(chainId, pairedToken) as Address[];
        return claimAllClankerRecipients(
          wc,
          recipients.length > 0 ? recipients : [acct],
          chainId,
          feeTokens,
        );
      }),
    [runWrite, positions, chainId, pairedToken],
  );

  const claimVault = useCallback(
    () => {
      if (!token) return Promise.resolve();
      return runWrite("claim-vault", (wc, acct) => claimClankerVault(wc, token, acct, chainId));
    },
    [runWrite, token, chainId],
  );

  const updateRecipient = useCallback(
    (index: number, newRecipient: string) => {
      if (!token || !isAddress(newRecipient)) {
        setError("Enter a valid recipient address.");
        return Promise.resolve();
      }
      return runWrite(`recipient-${index}`, (wc) =>
        updateClankerRewardRecipient(wc, token, index, getAddress(newRecipient), chainId),
      );
    },
    [runWrite, token, chainId],
  );

  const updateAdmin = useCallback(
    (index: number, newAdmin: string) => {
      if (!token || !isAddress(newAdmin)) {
        setError("Enter a valid admin address.");
        return Promise.resolve();
      }
      return runWrite(`admin-${index}`, (wc) =>
        updateClankerRewardAdmin(wc, token, index, getAddress(newAdmin), chainId),
      );
    },
    [runWrite, token, chainId],
  );

  const isRewardAdmin = useCallback(
    (index: number) =>
      !!address && positions[index]?.admin?.toLowerCase() === address.toLowerCase(),
    [address, positions],
  );
  const isVaultAdmin = !!address && !!vault && vault.admin.toLowerCase() === address.toLowerCase();

  return {
    address,
    /** The coin's chain — admin cards need it to build explorer links. */
    chainId,
    claimable,
    totalClaimable,
    // Disabled only when there is genuinely nothing to claim — neither across all
    // beneficiaries NOR the connected wallet's own share. Gating on the total alone
    // blocked a creator from claiming their own fees whenever the positions read
    // (which the total derives from) came back empty.
    nothingToClaim: totalClaimableIsZero(totalClaimable) && totalClaimableIsZero(claimable),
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
