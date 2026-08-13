"use client";

import { useState, useEffect, useCallback } from "react";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import { ethers } from "ethers";
import { Web3Provider } from "@ethersproject/providers";
import { DOPPLER_CONTRACTS, ERC20_ABI } from "@/lib/contracts/dopplerContracts";

/**
 * Preserve "unknown" as null. `Number(x || 0)` turned an unpriceable numeraire
 * into "$0.00 earned", which is a materially different claim on a money surface.
 */
const numOrNull = (v: unknown): number | null =>
  v === null || v === undefined || v === "" || Number.isNaN(Number(v)) ? null : Number(v);

const FEES_LOCKER_ABI = [
  {
    name: "collectFees",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [{ name: "poolId", type: "bytes32" }],
    outputs: [],
  },
  {
    name: "updateBeneficiary",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "poolId", type: "bytes32" },
      { name: "newBeneficiary", type: "address" },
    ],
    outputs: [],
  },
  {
    name: "getShares",
    type: "function",
    stateMutability: "view",
    inputs: [
      { name: "poolId", type: "bytes32" },
      { name: "beneficiary", type: "address" },
    ],
    outputs: [{ name: "", type: "uint256" }],
  },
] as const;

const COLLECT_FEES_ABI = [
  {
    name: "collectFees",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [{ name: "poolId", type: "bytes32" }],
    outputs: [
      { name: "fees0", type: "uint128" },
      { name: "fees1", type: "uint128" },
    ],
  },
] as const;

const REHYPE_COLLECT_FEES_ABI = [
  {
    name: "collectFees",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [{ name: "asset", type: "address" }],
    outputs: [{ name: "fees", type: "int256" }],
  },
] as const;

const DERC20_VESTING_ABI = [
  { name: "vestingDuration", type: "function", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { name: "vestingStart", type: "function", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { name: "getVestingDataOf", type: "function", stateMutability: "view", inputs: [{ name: "account", type: "address" }], outputs: [{ name: "totalAmount", type: "uint256" }, { name: "releasedAmount", type: "uint256" }] },
  { name: "getAvailableVestedAmount", type: "function", stateMutability: "view", inputs: [{ name: "account", type: "address" }], outputs: [{ type: "uint256" }] },
  { name: "release", type: "function", stateMutability: "nonpayable", inputs: [{ name: "amount", type: "uint256" }], outputs: [] },
] as const;

const WAD = BigInt("1000000000000000000");

/**
 * Doppler admin hook.
 *
 * @param tokenAddress - DERC20 token address
 * @param poolId - Uniswap V4 pool ID (from DB)
 * @param dbRecipients - Reward recipients from DB (used to show beneficiary list)
 */
export function useDopplerAdmin(
  tokenAddress: string,
  poolId?: string,
  dbRecipients?: { recipient: string; admin: string; bps: number }[],
  hookAddressParam?: string,
  lockerAddressParam?: string,
  feeType?: string,
  // When false (e.g. Clanker tokens, which use the Clanker admin panel), skip all
  // on-chain Doppler reads — they'd hit Doppler ABIs against a non-Doppler token.
  enabled: boolean = true
) {
  // Fall back to dopplerHookInitializer if hookAddress not in DB (older tokens)
  const hookAddress = hookAddressParam || DOPPLER_CONTRACTS.DopplerHookInitializer;
  const { authenticated, getAccessToken } = usePrivy();
  const { wallets } = useWallets();

  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [tokenBalance, setTokenBalance] = useState(BigInt(0));
  const [tokenSymbol, setTokenSymbol] = useState("");
  const [tokenDecimals, setTokenDecimals] = useState(18);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Reward info from DB + on-chain share verification
  const [rewardInfo, setRewardInfo] = useState<{ index: number; admin: string; recipient: string; bps: number }[]>([]);
  // Pending beneficiary fees from on-chain (getHookFees)
  const [claimableFees, setClaimableFees] = useState({ tokenFees: BigInt(0), wethFees: BigInt(0) });
  const [totalClaimableFees, setTotalClaimableFees] = useState<{
    tokenFees: bigint; wethFees: bigint;
    perRecipient: { recipient: string; tokenFees: bigint; wethFees: bigint }[];
  }>({ tokenFees: BigInt(0), wethFees: BigInt(0), perRecipient: [] });
  const [hasPendingFees, setHasPendingFees] = useState(false);
  // Contract that the revenue API proved collectFees() works on for this pool.
  const [pendingFeeContract, setPendingFeeContract] = useState<string | null>(null);
  // Collected / pending / total fee revenue (from /api/revenue) for display.
  const [revenue, setRevenue] = useState<{
    // null = the pool's numeraire has no usable price right now (e.g. a MINI
    // TWAP that failed closed). Distinct from 0, which means "earned nothing".
    collectedUsd: number | null;
    pendingUsd: number | null;
    totalUsd: number | null;
  } | null>(null);

  const [vaultInfo, setVaultInfo] = useState<any>(null);

  const [txPending, setTxPending] = useState(false);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [txError, setTxError] = useState<string | null>(null);

  const getProviderAndSigner = useCallback(async () => {
    if (!wallets.length || !authenticated) return null;
    try {
      const eip1193 = await wallets[0].getEthereumProvider();

      // Make sure the wallet is actually connected and on Base before we build
      // the signer. Without this, sending a tx through Privy on the wrong chain
      // throws an opaque wallet-layer error (prepareFundingModal/useActiveWallet).
      await eip1193.request({ method: "eth_requestAccounts" });
      const currentChainId = parseInt(
        (await eip1193.request({ method: "eth_chainId" })) as string,
        16,
      );
      if (currentChainId !== 8453) {
        try {
          await eip1193.request({
            method: "wallet_switchEthereumChain",
            params: [{ chainId: "0x2105" }],
          });
        } catch (switchErr: any) {
          if (switchErr?.code === 4902) {
            await eip1193.request({
              method: "wallet_addEthereumChain",
              params: [{
                chainId: "0x2105",
                chainName: "Base",
                nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
                rpcUrls: ["https://mainnet.base.org"],
                blockExplorerUrls: ["https://basescan.org"],
              }],
            });
          } else {
            throw new Error("Please switch your wallet to the Base network and try again.");
          }
        }
      }

      const web3 = new Web3Provider(eip1193);
      return { provider: web3, signer: web3.getSigner() };
    } catch { return null; }
  }, [wallets, authenticated]);

  const fetchAdminData = useCallback(async () => {
    if (!tokenAddress || !ethers.utils.isAddress(tokenAddress)) {
      setLoading(false);
      setError("Invalid token address");
      return;
    }

    const pd = await getProviderAndSigner();
    if (!pd) { setLoading(false); setIsConnected(false); return; }

    try {
      const addr = await pd.signer.getAddress();
      setWalletAddress(addr);
      setIsConnected(true);

      const token = new ethers.Contract(tokenAddress, [...ERC20_ABI, ...DERC20_VESTING_ABI], pd.provider);

      const [balance, symbol, decimals] = await Promise.all([
        token.balanceOf(addr).catch(() => BigInt(0)),
        token.symbol().catch(() => "TOKEN"),
        token.decimals().catch(() => 18),
      ]);
      setTokenBalance(BigInt(balance.toString()));
      setTokenSymbol(symbol);
      setTokenDecimals(Number(decimals));

      // Build reward info from DB recipients, verify shares on-chain via hook contract
      let computedRecipients: { index: number; admin: string; recipient: string; bps: number }[] = [];
      if (dbRecipients && dbRecipients.length > 0) {
        if (poolId && hookAddress) {
          const hook = new ethers.Contract(hookAddress, FEES_LOCKER_ABI, pd.provider);
          computedRecipients = await Promise.all(
            dbRecipients.map(async (r, i) => {
              try {
                const shares = await hook.getShares(poolId, r.recipient);
                const sharesBI = BigInt(shares.toString());
                // Reflect on-chain truth: if this DB recipient no longer holds shares, its slot was
                // reassigned on-chain (updateBeneficiary) and the DB is stale — show 0% rather than the
                // stale DB share, so the panel never misrepresents a reassigned recipient as active.
                return {
                  index: i,
                  admin: r.recipient, // In Doppler, each beneficiary controls their own slot
                  recipient: r.recipient,
                  bps: sharesBI > BigInt(0) ? Number((sharesBI * BigInt(10000)) / WAD) : 0,
                };
              } catch {
                // RPC failure (not a definitive 0) — fall back to the DB values rather than showing 0%.
                return { index: i, admin: r.admin, recipient: r.recipient, bps: r.bps };
              }
            })
          );
        } else {
          computedRecipients = dbRecipients.map((r, i) => ({ index: i, admin: r.admin, recipient: r.recipient, bps: r.bps }));
        }
      } else if (poolId && hookAddress) {
        // Fallback: DB has no recipients — discover beneficiaries on-chain
        const hook = new ethers.Contract(hookAddress, FEES_LOCKER_ABI, pd.provider);
        const BUYBACK_WALLET = process.env.NEXT_PUBLIC_BUYBACK_WALLET || "";
        const candidateAddrs = new Set([
          addr.toLowerCase(), // connected wallet (likely deployer/creator)
          ...(BUYBACK_WALLET ? [BUYBACK_WALLET.toLowerCase()] : []),
        ]);
        let idx = 0;
        for (const candidate of candidateAddrs) {
          try {
            const shares = await hook.getShares(poolId, candidate);
            const sharesBI = BigInt(shares.toString());
            if (sharesBI > BigInt(0)) {
              computedRecipients.push({
                index: idx++,
                admin: candidate,
                recipient: candidate,
                bps: Number((sharesBI * BigInt(10000)) / WAD),
              });
            }
          } catch { /* not a beneficiary */ }
        }
      }
      setRewardInfo(computedRecipients);

      // Read real pending (claimable) fees from the revenue endpoint. For
      // poolId-based collection, it returns the contract collectFees() succeeds
      // on. Collection itself stays a direct on-chain Doppler tx from the user's
      // wallet.
      // Rehype exposes beneficiary rewards through claimable.pending and
      // collects by token address, while the other Doppler paths collect by
      // poolId.
      try {
        const res = await fetch(`/api/revenue?contractAddress=${tokenAddress}`);
        if (res.ok) {
          const data = await res.json();
          // Pick the pending bucket that actually holds collectable fees. For
          // rehype tokens `claimable.pending` is the rehype beneficiary bucket,
          // which is empty when fees flow through the pool position (collected by
          // poolId). It must not shadow `data.pending`, or the button wrongly
          // reads 0 and shows "not a beneficiary".
          const claimableP = data?.claimable?.pending;
          const claimableHasFees =
            claimableP &&
            (BigInt(claimableP.tokenFeesRaw || "0") > BigInt(0) ||
              BigInt(claimableP.wethFeesRaw || "0") > BigInt(0));
          const pending = claimableHasFees ? claimableP : (data?.pending ?? {});
          const tokenFees = BigInt(pending.tokenFeesRaw || "0");
          const wethFees = BigInt(pending.wethFeesRaw || "0");
          setClaimableFees({ tokenFees, wethFees });
          setPendingFeeContract(pending.contractAddress || null);
          setHasPendingFees(tokenFees > BigInt(0) || wethFees > BigInt(0));
          setRevenue({
            // Preserve null. `Number(x || 0)` turned "we could not price this"
            // into "$0.00 earned" — a materially different claim on a money surface.
            collectedUsd: numOrNull(data?.collected?.revenueUsd),
            pendingUsd: numOrNull(pending?.revenueUsd),
            totalUsd: numOrNull(data?.claimable?.total?.revenueUsd ?? data?.total?.revenueUsd),
          });

          // Split pending fees across recipients by their share (bps).
          const perRecipient = computedRecipients.map((r) => ({
            recipient: r.recipient,
            tokenFees: (tokenFees * BigInt(Math.round(r.bps))) / BigInt(10000),
            wethFees: (wethFees * BigInt(Math.round(r.bps))) / BigInt(10000),
          }));
          setTotalClaimableFees({ tokenFees, wethFees, perRecipient });
        } else {
          setHasPendingFees(false);
        }
      } catch {
        setHasPendingFees(false);
      }

      // Vesting info
      try {
        const dur = await token.vestingDuration();
        if (dur && dur.toString() !== "0") {
          const [start, data, avail] = await Promise.all([
            token.vestingStart(),
            token.getVestingDataOf(addr).catch(() => ({ totalAmount: BigInt(0), releasedAmount: BigInt(0) })),
            token.getAvailableVestedAmount(addr).catch(() => BigInt(0)),
          ]);
          setVaultInfo({
            admin: addr,
            totalAmount: BigInt(data.totalAmount.toString()),
            claimedAmount: BigInt(data.releasedAmount.toString()),
            lockupEnd: Number(start.toString()),
            vestingEnd: Number(start.toString()) + Number(dur.toString()),
            availableToClaim: BigInt(avail.toString()),
          });
        }
      } catch { /* no vesting */ }

      setLoading(false);
      setError(null);
    } catch (err: any) {
      console.error("[useDopplerAdmin]", err);
      setLoading(false);
      setError(err.message || "Failed to fetch data");
    }
  }, [tokenAddress, poolId, dbRecipients, hookAddress, getProviderAndSigner]);

  useEffect(() => {
    if (!enabled) { setLoading(false); return; } // Clanker token — skip Doppler reads
    if (authenticated && wallets.length > 0) fetchAdminData();
    else { setIsConnected(false); setWalletAddress(null); setLoading(false); }
  }, [enabled, authenticated, wallets, fetchAdminData]);

  // Collect fees — permissionless on-chain collectFees(poolId). This harvests
  // fees for ALL beneficiaries and pays each their on-chain share directly to
  // their wallet (the connected user receives their portion automatically).
  //
  // The collect target depends on how the token was deployed (hook / locker /
  // multicurve initializer differ per token). We try, in order: the contract
  // the revenue endpoint proved collectFees() works on, then the token's own
  // poolHook, then the protocol defaults — verifying each with a static call so
  // we never broadcast a tx to a contract that would revert.
  const collectFees = useCallback(async () => {
    if (!poolId) { setTxError("Pool ID not available"); return; }
    const pd = await getProviderAndSigner();
    if (!pd) return;
    setTxPending(true); setTxError(null); setTxHash(null);
    try {
      let lastErr: unknown = null;

      // Primary path: poolId-based collectFees on the pool hook / locker. This
      // is what actually distributes the pool-position fees to each beneficiary
      // per their on-chain shares (verified on-chain). We try each candidate
      // with a static call first so we never broadcast a reverting tx.
      const poolIdCandidates = [
        pendingFeeContract,
        lockerAddressParam,
        hookAddress,
        DOPPLER_CONTRACTS.DopplerHookInitializer,
        DOPPLER_CONTRACTS.MulticurveInitializer,
        DOPPLER_CONTRACTS.ScheduledMulticurveInitializer,
        DOPPLER_CONTRACTS.DecayMulticurveInitializer,
        DOPPLER_CONTRACTS.StreamableFeesLockerV2,
        DOPPLER_CONTRACTS.StreamableFeesLocker,
      ].filter((c): c is string => !!c)
       .filter((c, i, arr) => arr.findIndex((x) => x.toLowerCase() === c.toLowerCase()) === i);

      for (const target of poolIdCandidates) {
        try {
          const hook = new ethers.Contract(target, COLLECT_FEES_ABI, pd.signer);
          // callStatic proves the poolId claim is valid on this contract. This
          // collect is permissionless and distributes to ALL beneficiaries per
          // their on-chain shares (creator / MINI buyback / Doppler) — so one
          // click pays everyone, not just the connected wallet.
          await hook.callStatic.collectFees(poolId);
          // ethers' auto gas-estimation is flaky on some RPCs and would throw
          // here (dropping us into the no-op rehype fallback, which is why the
          // 10% buyback share never landed before). Since callStatic already
          // passed, force a gas limit: use a padded estimate, or a safe manual
          // ceiling if estimation itself hiccups.
          let gasLimit: ethers.BigNumber;
          try {
            gasLimit = (await hook.estimateGas.collectFees(poolId)).mul(130).div(100);
          } catch {
            gasLimit = ethers.BigNumber.from(3_000_000);
          }
          const tx = await hook.collectFees(poolId, { gasLimit });
          setTxHash(tx.hash);
          await tx.wait();
          await fetchAdminData();
          return;
        } catch (e) {
          lastErr = e;
        }
      }

      // Fallback: Rehype token-address collectFees, for tokens whose beneficiary
      // rewards live in the rehype hook rather than the pool position.
      const rehypeCandidates = [
        pendingFeeContract,
        DOPPLER_CONTRACTS.RehypeDopplerHookInitializer,
      ].filter((c): c is string => !!c)
       .filter((c, i, arr) => arr.findIndex((x) => x.toLowerCase() === c.toLowerCase()) === i);

      for (const target of rehypeCandidates) {
        try {
          const hook = new ethers.Contract(target, REHYPE_COLLECT_FEES_ABI, pd.signer);
          await hook.callStatic.collectFees(tokenAddress);
          const tx = await hook.collectFees(tokenAddress);
          setTxHash(tx.hash);
          await tx.wait();
          await fetchAdminData();
          return;
        } catch (e) {
          lastErr = e;
        }
      }
      throw lastErr || new Error("No Doppler contract accepted collectFees for this pool");
    } catch (err: any) {
      console.error("[collectFees]", err);
      const rawMessage = err.reason || err.message || "";
      setTxError(
        rawMessage.includes("missing revert data") || rawMessage.includes("reverted without a reason")
          ? "No collectable beneficiary rewards were found on-chain yet. Refresh and try again once pending rewards accrue."
          : rawMessage || "Failed to collect fees"
      );
    } finally { setTxPending(false); }
  }, [poolId, tokenAddress, feeType, hookAddress, lockerAddressParam, pendingFeeContract, getProviderAndSigner, fetchAdminData]);

  // Update beneficiary — self-service, transfers caller's shares to new address
  const updateBeneficiary = useCallback(async (newAddr: string) => {
    if (!ethers.utils.isAddress(newAddr)) { setTxError("Invalid address"); return; }
    if (!poolId) { setTxError("Pool ID not available"); return; }
    const pd = await getProviderAndSigner();
    if (!pd) return;
    setTxPending(true); setTxError(null); setTxHash(null);
    try {
      const hook = new ethers.Contract(DOPPLER_CONTRACTS.DopplerHookInitializer, FEES_LOCKER_ABI, pd.signer);
      const tx = await hook.updateBeneficiary(poolId, newAddr);
      setTxHash(tx.hash);
      await tx.wait();
      // Sync the DB so the admin panel (which reads recipients from the DB) reflects the new recipient.
      // The server re-verifies the change on-chain before trusting it. Best-effort — the on-chain update
      // is the source of truth; a failed sync only leaves the DB display stale, not the fee routing.
      if (walletAddress) {
        try {
          const authToken = await getAccessToken();
          await fetch("/api/token/update-beneficiary", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
            },
            body: JSON.stringify({ tokenAddress, oldRecipient: walletAddress, newRecipient: newAddr }),
          });
        } catch (syncErr) {
          console.warn("[useDopplerAdmin] beneficiary DB sync failed (on-chain update still applied):", syncErr);
        }
      }
      await fetchAdminData();
    } catch (err: any) {
      setTxError(err.reason || err.message || "Failed to update beneficiary");
    } finally { setTxPending(false); }
  }, [poolId, getProviderAndSigner, fetchAdminData, walletAddress, tokenAddress, getAccessToken]);

  // Release vested tokens
  const releaseVested = useCallback(async () => {
    if (!vaultInfo?.availableToClaim || vaultInfo.availableToClaim <= BigInt(0)) {
      setTxError("No tokens to release"); return;
    }
    const pd = await getProviderAndSigner();
    if (!pd) return;
    setTxPending(true); setTxError(null); setTxHash(null);
    try {
      const token = new ethers.Contract(tokenAddress, DERC20_VESTING_ABI, pd.signer);
      const tx = await token.release(vaultInfo.availableToClaim);
      setTxHash(tx.hash);
      await tx.wait();
      await fetchAdminData();
    } catch (err: any) {
      setTxError(err.reason || err.message || "Failed to release");
    } finally { setTxPending(false); }
  }, [tokenAddress, vaultInfo, getProviderAndSigner, fetchAdminData]);

  const isBeneficiary = rewardInfo.some(
    r => r.recipient.toLowerCase() === walletAddress?.toLowerCase()
  );

  return {
    isConnected,
    walletAddress,
    rewardInfo,
    claimableFees,
    totalClaimableFees,
    hasPendingFees,
    revenue,
    isBeneficiary,
    vaultInfo,
    tokenBalance,
    tokenSymbol,
    tokenDecimals,
    resolvedLpLocker: DOPPLER_CONTRACTS.StreamableFeesLockerV2,
    loading,
    error,
    txPending,
    txHash,
    txError,
    claimFees: collectFees,
    claimAllFees: async (_feeType?: "token" | "weth" | "both") => { await collectFees(); },
    updateRewardRecipient: async (_idx: number, newAddr: string) => { await updateBeneficiary(newAddr); },
    claimVaultTokens: releaseVested,
    isRewardAdmin: (idx: number) => {
      const r = rewardInfo[idx];
      return r ? r.recipient.toLowerCase() === walletAddress?.toLowerCase() : false;
    },
    isVaultAdmin: () => vaultInfo !== null && vaultInfo.availableToClaim > BigInt(0),
    refresh: fetchAdminData,
    clearTxState: () => { setTxHash(null); setTxError(null); },
  };
}
