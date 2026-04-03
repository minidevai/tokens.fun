"use client";

import { useState, useEffect, useCallback } from "react";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import { ethers } from "ethers";
import { Web3Provider } from "@ethersproject/providers";
import { DOPPLER_CONTRACTS, ERC20_ABI } from "@/lib/contracts/dopplerContracts";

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

const DERC20_VESTING_ABI = [
  { name: "vestingDuration", type: "function", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { name: "vestingStart", type: "function", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { name: "getVestingDataOf", type: "function", stateMutability: "view", inputs: [{ name: "account", type: "address" }], outputs: [{ name: "totalAmount", type: "uint256" }, { name: "releasedAmount", type: "uint256" }] },
  { name: "getAvailableVestedAmount", type: "function", stateMutability: "view", inputs: [{ name: "account", type: "address" }], outputs: [{ type: "uint256" }] },
  { name: "release", type: "function", stateMutability: "nonpayable", inputs: [{ name: "amount", type: "uint256" }], outputs: [] },
] as const;

// RehypeDopplerHookInitializer — for reading pending fees
const REHYPE_INITIALIZER = "0xBF4195ab0B03e1eB3345dd1e83BeD7650b1ed123";
const REHYPE_READ_ABI = [
  {
    name: "getHookFees",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "poolId", type: "bytes32" }],
    outputs: [
      { name: "fees0", type: "uint128" },
      { name: "fees1", type: "uint128" },
      { name: "beneficiaryFees0", type: "uint128" },
      { name: "beneficiaryFees1", type: "uint128" },
      { name: "airlockOwnerFees0", type: "uint128" },
      { name: "airlockOwnerFees1", type: "uint128" },
      { name: "customFee", type: "uint24" },
    ],
  },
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
  hookAddress?: string
) {
  const { authenticated } = usePrivy();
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

  const [vaultInfo, setVaultInfo] = useState<any>(null);

  const [txPending, setTxPending] = useState(false);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [txError, setTxError] = useState<string | null>(null);

  const getProviderAndSigner = useCallback(async () => {
    if (!wallets.length || !authenticated) return null;
    try {
      const eip1193 = await wallets[0].getEthereumProvider();
      return { provider: new Web3Provider(eip1193), signer: new Web3Provider(eip1193).getSigner() };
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
      if (dbRecipients && dbRecipients.length > 0) {
        if (poolId && hookAddress) {
          const hook = new ethers.Contract(hookAddress, FEES_LOCKER_ABI, pd.provider);
          const verified = await Promise.all(
            dbRecipients.map(async (r, i) => {
              try {
                const shares = await hook.getShares(poolId, r.recipient);
                const sharesBI = BigInt(shares.toString());
                return {
                  index: i,
                  admin: r.recipient, // In Doppler, each beneficiary controls their own slot
                  recipient: r.recipient,
                  bps: sharesBI > BigInt(0) ? Number((sharesBI * BigInt(10000)) / WAD) : r.bps,
                };
              } catch {
                return { index: i, admin: r.admin, recipient: r.recipient, bps: r.bps };
              }
            })
          );
          setRewardInfo(verified);
        } else {
          setRewardInfo(dbRecipients.map((r, i) => ({ index: i, admin: r.admin, recipient: r.recipient, bps: r.bps })));
        }
      } else if (poolId && hookAddress) {
        // Fallback: DB has no recipients — discover beneficiaries on-chain
        const hook = new ethers.Contract(hookAddress, FEES_LOCKER_ABI, pd.provider);
        const BUYBACK_WALLET = process.env.NEXT_PUBLIC_BUYBACK_WALLET || "";
        const candidateAddrs = new Set([
          addr.toLowerCase(), // connected wallet (likely deployer/creator)
          ...(BUYBACK_WALLET ? [BUYBACK_WALLET.toLowerCase()] : []),
        ]);
        const discovered: { index: number; admin: string; recipient: string; bps: number }[] = [];
        let idx = 0;
        for (const candidate of candidateAddrs) {
          try {
            const shares = await hook.getShares(poolId, candidate);
            const sharesBI = BigInt(shares.toString());
            if (sharesBI > BigInt(0)) {
              discovered.push({
                index: idx++,
                admin: candidate,
                recipient: candidate,
                bps: Number((sharesBI * BigInt(10000)) / WAD),
              });
            }
          } catch { /* not a beneficiary */ }
        }
        if (discovered.length > 0) setRewardInfo(discovered);
      }

      // Check pending fees from on-chain accounting.
      // Two sources of pending fees:
      //   1. Already harvested: delta = cumulatedFees - lastCumulatedFees > 0
      //   2. Unharvested in pool: cumulatedFees == 0 but wallet is a beneficiary
      // In both cases, calling collectFees will send the wallet's share.
      if (poolId && hookAddress && addr) {
        try {
          const accountingAbi = [
            { name: "getCumulatedFees0", type: "function", stateMutability: "view", inputs: [{ name: "poolId", type: "bytes32" }], outputs: [{ type: "uint256" }] },
            { name: "getCumulatedFees1", type: "function", stateMutability: "view", inputs: [{ name: "poolId", type: "bytes32" }], outputs: [{ type: "uint256" }] },
            { name: "getLastCumulatedFees0", type: "function", stateMutability: "view", inputs: [{ name: "poolId", type: "bytes32" }, { name: "b", type: "address" }], outputs: [{ type: "uint256" }] },
            { name: "getLastCumulatedFees1", type: "function", stateMutability: "view", inputs: [{ name: "poolId", type: "bytes32" }, { name: "b", type: "address" }], outputs: [{ type: "uint256" }] },
            { name: "getShares", type: "function", stateMutability: "view", inputs: [{ name: "poolId", type: "bytes32" }, { name: "b", type: "address" }], outputs: [{ type: "uint256" }] },
          ];
          const hookContract = new ethers.Contract(hookAddress, accountingAbi, pd.provider);
          const [cum0, cum1, last0, last1, shares] = await Promise.all([
            hookContract.getCumulatedFees0(poolId),
            hookContract.getCumulatedFees1(poolId),
            hookContract.getLastCumulatedFees0(poolId, addr),
            hookContract.getLastCumulatedFees1(poolId, addr),
            hookContract.getShares(poolId, addr),
          ]);
          const sharesBI = BigInt(shares.toString());
          if (sharesBI > BigInt(0)) {
            const cumBI0 = BigInt(cum0.toString());
            const cumBI1 = BigInt(cum1.toString());
            const lastBI0 = BigInt(last0.toString());
            const lastBI1 = BigInt(last1.toString());
            const delta0 = cumBI0 - lastBI0;
            const delta1 = cumBI1 - lastBI1;
            const owed0 = delta0 * sharesBI / WAD;
            const owed1 = delta1 * sharesBI / WAD;

            if (owed0 > BigInt(0) || owed1 > BigInt(0)) {
              // Known pending from accounting (harvested but not yet claimed by this wallet)
              setHasPendingFees(true);
              setClaimableFees({ tokenFees: owed1, wethFees: owed0 });
              setTotalClaimableFees({ tokenFees: owed1, wethFees: owed0, perRecipient: [] });
            } else {
              // Accounting shows 0 — but there might be unharvested pool fees.
              // If this wallet is a beneficiary, always enable — collectFees harvests + distributes.
              setHasPendingFees(true);
            }
          }
        } catch {
          setHasPendingFees(false);
        }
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
  }, [tokenAddress, poolId, dbRecipients, getProviderAndSigner]);

  useEffect(() => {
    if (authenticated && wallets.length > 0) fetchAdminData();
    else { setIsConnected(false); setWalletAddress(null); setLoading(false); }
  }, [authenticated, wallets, fetchAdminData]);

  // Collect fees — calls collectFees(poolId) on the dopplerHookInitializer
  // Distributes caller's beneficiary share to their wallet based on on-chain shares
  const collectFees = useCallback(async () => {
    if (!poolId) { setTxError("Pool ID not available"); return; }
    if (!hookAddress) { setTxError("Hook address not available"); return; }
    const pd = await getProviderAndSigner();
    if (!pd) return;
    setTxPending(true); setTxError(null); setTxHash(null);
    try {
      // dopplerHookInitializer.collectFees(poolId) — distributes to msg.sender based on shares
      const collectAbi = [{ name: "collectFees", type: "function", stateMutability: "nonpayable", inputs: [{ name: "poolId", type: "bytes32" }], outputs: [{ name: "fees0", type: "uint128" }, { name: "fees1", type: "uint128" }] }];
      const hook = new ethers.Contract(hookAddress, collectAbi, pd.signer);
      const tx = await hook.collectFees(poolId);
      setTxHash(tx.hash);
      await tx.wait();
      await fetchAdminData();
    } catch (err: any) {
      console.error("[collectFees]", err);
      setTxError(err.reason || err.message || "Failed to collect fees");
    } finally { setTxPending(false); }
  }, [poolId, hookAddress, getProviderAndSigner, fetchAdminData]);

  // Update beneficiary — self-service, transfers caller's shares to new address
  const updateBeneficiary = useCallback(async (newAddr: string) => {
    if (!ethers.utils.isAddress(newAddr)) { setTxError("Invalid address"); return; }
    if (!poolId) { setTxError("Pool ID not available"); return; }
    if (!hookAddress) { setTxError("Hook address not available"); return; }
    const pd = await getProviderAndSigner();
    if (!pd) return;
    setTxPending(true); setTxError(null); setTxHash(null);
    try {
      const hook = new ethers.Contract(hookAddress, FEES_LOCKER_ABI, pd.signer);
      const tx = await hook.updateBeneficiary(poolId, newAddr);
      setTxHash(tx.hash);
      await tx.wait();
      await fetchAdminData();
    } catch (err: any) {
      setTxError(err.reason || err.message || "Failed to update beneficiary");
    } finally { setTxPending(false); }
  }, [poolId, getProviderAndSigner, fetchAdminData]);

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
