"use client";

import { useState, useEffect, useCallback } from "react";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import { ethers } from "ethers";
import { Web3Provider } from "@ethersproject/providers";
import {
  CLANKER_CONTRACTS,
  CLANKER_FEE_LOCKER_ABI,
  CLANKER_LP_LOCKER_FEE_CONVERSION_ABI,
  CLANKER_VAULT_ABI,
  ERC20_ABI,
  type RewardInfo,
  type VaultInfo,
  FeePreference,
} from "@/lib/contracts/clankerContracts";

interface ClaimableFees {
  tokenFees: bigint;
  wethFees: bigint;
}

// Claimable fees per recipient
interface RecipientClaimableFees {
  recipient: string;
  tokenFees: bigint;
  wethFees: bigint;
}

// Total claimable fees across all recipients
interface TotalClaimableFees {
  tokenFees: bigint;
  wethFees: bigint;
  perRecipient: RecipientClaimableFees[];
}

interface AdminState {
  isConnected: boolean;
  walletAddress: string | null;
  rewardInfo: RewardInfo[];
  vaultInfo: VaultInfo | null;
  claimableFees: ClaimableFees; // Connected wallet's claimable fees
  totalClaimableFees: TotalClaimableFees; // All recipients' claimable fees
  tokenBalance: bigint;
  tokenSymbol: string;
  tokenDecimals: number;
  loading: boolean;
  error: string | null;
}

export function useClankerAdmin(tokenAddress: string, locker?: string) {
  const { authenticated } = usePrivy();
  const { wallets } = useWallets();

  const [state, setState] = useState<AdminState>({
    isConnected: false,
    walletAddress: null,
    rewardInfo: [],
    vaultInfo: null,
    claimableFees: { tokenFees: BigInt(0), wethFees: BigInt(0) },
    totalClaimableFees: { tokenFees: BigInt(0), wethFees: BigInt(0), perRecipient: [] },
    tokenBalance: BigInt(0),
    tokenSymbol: "",
    tokenDecimals: 18,
    loading: true,
    error: null,
  });

  const [txPending, setTxPending] = useState(false);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [txError, setTxError] = useState<string | null>(null);

  // Get provider and signer
  const getProviderAndSigner = useCallback(async () => {
    if (!wallets.length || !authenticated) {
      console.log("[useClankerAdmin] No wallet connected");
      return null;
    }
    try {
      const eip1193Provider = await wallets[0].getEthereumProvider();
      const provider = new Web3Provider(eip1193Provider);
      const signer = provider.getSigner();
      return { provider, signer };
    } catch (error) {
      console.error("[useClankerAdmin] Error getting provider:", error);
      return null;
    }
  }, [wallets, authenticated]);

  // Fetch all admin data
  const fetchAdminData = useCallback(async () => {
    if (!tokenAddress || !ethers.utils.isAddress(tokenAddress)) {
      setState((prev) => ({ ...prev, loading: false, error: "Invalid token address" }));
      return;
    }

    const providerData = await getProviderAndSigner();
    if (!providerData) {
      setState((prev) => ({
        ...prev,
        loading: false,
        isConnected: false,
        walletAddress: null,
      }));
      return;
    }

    const { provider, signer } = providerData;

    try {
      const walletAddress = await signer.getAddress();

      // Use ClankerV4 contracts - FeeLocker is always the same contract
      // The locker param from token data is the LP locker, not the fee locker
      const feeLockerAddress = CLANKER_CONTRACTS.FeeLocker;
      const lpLockerAddress = locker || CLANKER_CONTRACTS.LpLockerMultiple;
      const vaultAddress = CLANKER_CONTRACTS.Vault;

      console.log("[useClankerAdmin] Using contracts:", {
        feeLocker: feeLockerAddress,
        lpLocker: lpLockerAddress,
        vault: vaultAddress,
      });

      // Create contract instances
      const feeLocker = new ethers.Contract(
        feeLockerAddress,
        CLANKER_FEE_LOCKER_ABI,
        provider
      );

      const lpLocker = new ethers.Contract(
        lpLockerAddress,
        CLANKER_LP_LOCKER_FEE_CONVERSION_ABI,
        provider
      );

      const vault = new ethers.Contract(
        vaultAddress,
        CLANKER_VAULT_ABI,
        provider
      );

      const tokenContract = new ethers.Contract(tokenAddress, ERC20_ABI, provider);

      // Fetch data in parallel
      console.log("[useClankerAdmin] Fetching fees for wallet:", walletAddress);
      console.log("[useClankerAdmin] Token address:", tokenAddress);
      console.log("[useClankerAdmin] WETH address:", CLANKER_CONTRACTS.WETH);
      console.log("[useClankerAdmin] FeeLocker address:", feeLockerAddress);
      
      const [
        tokenFeesResult,
        wethFeesResult,
        tokenBalance,
        tokenSymbol,
        tokenDecimals,
      ] = await Promise.all([
        feeLocker.availableFees(walletAddress, tokenAddress).catch((e: any) => {
          console.error("[useClankerAdmin] Error fetching token fees:", e);
          return BigInt(0);
        }),
        feeLocker.availableFees(walletAddress, CLANKER_CONTRACTS.WETH).catch((e: any) => {
          console.error("[useClankerAdmin] Error fetching WETH fees:", e);
          return BigInt(0);
        }),
        tokenContract.balanceOf(walletAddress).catch(() => BigInt(0)),
        tokenContract.symbol().catch(() => "TOKEN"),
        tokenContract.decimals().catch(() => 18),
      ]);
      
      console.log("[useClankerAdmin] Raw tokenFeesResult:", tokenFeesResult?.toString());
      console.log("[useClankerAdmin] Raw wethFeesResult:", wethFeesResult?.toString());

      // Try to get reward info (may fail if token doesn't have LP locker)
      let rewardInfo: RewardInfo[] = [];
      let totalClaimableFees: TotalClaimableFees = {
        tokenFees: BigInt(0),
        wethFees: BigInt(0),
        perRecipient: [],
      };
      
      try {
        const tokenRewardInfo = await lpLocker.tokenRewards(tokenAddress);
        // tokenRewardInfo is a struct with rewardAdmins, rewardRecipients, rewardBps arrays
        const admins = tokenRewardInfo.rewardAdmins || [];
        const recipients = tokenRewardInfo.rewardRecipients || [];
        const bps = tokenRewardInfo.rewardBps || [];
        
        rewardInfo = admins.map((admin: string, i: number) => ({
          index: i,
          admin,
          recipient: recipients[i],
          bps: Number(bps[i]),
        }));

        // Get unique recipients to fetch claimable fees for each
        const recipientAddresses = recipients as string[];
        const uniqueRecipients: string[] = [...new Set(recipientAddresses.map((r) => r.toLowerCase()))];
        
        // Fetch claimable fees for ALL recipients (not just connected wallet)
        const recipientFeesPromises = uniqueRecipients.map(async (recipient) => {
          const [tokenFees, wethFees] = await Promise.all([
            feeLocker.availableFees(recipient, tokenAddress).catch(() => BigInt(0)),
            feeLocker.availableFees(recipient, CLANKER_CONTRACTS.WETH).catch(() => BigInt(0)),
          ]);
          return {
            recipient,
            tokenFees: BigInt(tokenFees.toString()),
            wethFees: BigInt(wethFees.toString()),
          };
        });

        const allRecipientFees = await Promise.all(recipientFeesPromises);
        
        // Sum up total claimable fees across all recipients
        totalClaimableFees = {
          tokenFees: allRecipientFees.reduce((sum, r) => sum + r.tokenFees, BigInt(0)),
          wethFees: allRecipientFees.reduce((sum, r) => sum + r.wethFees, BigInt(0)),
          perRecipient: allRecipientFees.filter(r => r.tokenFees > BigInt(0) || r.wethFees > BigInt(0)),
        };
        
        console.log("[useClankerAdmin] Total claimable fees across all recipients:", {
          tokenFees: totalClaimableFees.tokenFees.toString(),
          wethFees: totalClaimableFees.wethFees.toString(),
          recipients: totalClaimableFees.perRecipient.length,
        });
      } catch {
        // Token may not have reward info set up
      }

      // Try to get vault info
      let vaultInfo: VaultInfo | null = null;
      try {
        const [admin, totalAmount, claimedAmount, lockupEnd, vestingEnd] =
          await vault.getVaultInfo(tokenAddress);
        const availableToClaim = await vault.amountAvailableToClaim(tokenAddress);

        if (admin !== ethers.constants.AddressZero) {
          vaultInfo = {
            admin,
            totalAmount: BigInt(totalAmount.toString()),
            claimedAmount: BigInt(claimedAmount.toString()),
            lockupEnd: Number(lockupEnd),
            vestingEnd: Number(vestingEnd),
            availableToClaim: BigInt(availableToClaim.toString()),
          };
        }
      } catch {
        // Token may not have vault set up
      }

      setState({
        isConnected: true,
        walletAddress,
        rewardInfo,
        vaultInfo,
        claimableFees: {
          tokenFees: BigInt(tokenFeesResult.toString()),
          wethFees: BigInt(wethFeesResult.toString()),
        },
        totalClaimableFees,
        tokenBalance: BigInt(tokenBalance.toString()),
        tokenSymbol,
        tokenDecimals: Number(tokenDecimals),
        loading: false,
        error: null,
      });
    } catch (err: any) {
      console.error("Error fetching admin data:", err);
      setState((prev) => ({
        ...prev,
        loading: false,
        error: err.message || "Failed to fetch admin data",
      }));
    }
  }, [tokenAddress, getProviderAndSigner, locker]);

  // Refresh data when wallet connects or token changes
  useEffect(() => {
    if (authenticated && wallets.length > 0) {
      fetchAdminData();
    } else {
      setState((prev) => ({
        ...prev,
        isConnected: false,
        walletAddress: null,
        loading: false,
      }));
    }
  }, [authenticated, wallets, fetchAdminData]);

  // Claim fees from ClankerFeeLocker (for connected wallet only)
  const claimFees = useCallback(
    async (feeTokenAddress: string) => {
      const providerData = await getProviderAndSigner();
      if (!providerData || !state.walletAddress) return;

      setTxPending(true);
      setTxError(null);
      setTxHash(null);

      try {
        const { signer } = providerData;
        
        // Use ClankerV4 fee locker - always use the same FeeLocker contract
        const feeLockerAddress = CLANKER_CONTRACTS.FeeLocker;
        
        console.log("[claimFees] Using fee locker:", feeLockerAddress);
        console.log("[claimFees] Claiming for wallet:", state.walletAddress);
        console.log("[claimFees] Fee token:", feeTokenAddress);
        
        const feeLocker = new ethers.Contract(
          feeLockerAddress,
          CLANKER_FEE_LOCKER_ABI,
          signer
        );

        // The claim function sends fees to the feeOwner (first parameter)
        const tx = await feeLocker.claim(state.walletAddress, feeTokenAddress);
        setTxHash(tx.hash);
        console.log("[claimFees] Transaction submitted:", tx.hash);
        
        await tx.wait();
        console.log("[claimFees] Transaction confirmed");
        
        // Refresh data after successful claim
        await fetchAdminData();
      } catch (err: any) {
        console.error("Claim fees error:", err);
        setTxError(err.reason || err.message || "Failed to claim fees");
      } finally {
        setTxPending(false);
      }
    },
    [getProviderAndSigner, state.walletAddress, fetchAdminData]
  );

  // Claim fees for ALL recipients - anyone can call this and pay gas
  // Fees go to each recipient, not the caller
  const claimAllFees = useCallback(
    async (feeType: "token" | "weth" | "both") => {
      const providerData = await getProviderAndSigner();
      if (!providerData) return;

      const recipientsWithFees = state.totalClaimableFees.perRecipient.filter((r) => {
        if (feeType === "token") return r.tokenFees > BigInt(0);
        if (feeType === "weth") return r.wethFees > BigInt(0);
        return r.tokenFees > BigInt(0) || r.wethFees > BigInt(0);
      });

      if (recipientsWithFees.length === 0) {
        setTxError("No claimable fees found");
        return;
      }

      setTxPending(true);
      setTxError(null);
      setTxHash(null);

      try {
        const { signer } = providerData;
        const feeLockerAddress = CLANKER_CONTRACTS.FeeLocker;
        
        const feeLocker = new ethers.Contract(
          feeLockerAddress,
          CLANKER_FEE_LOCKER_ABI,
          signer
        );

        console.log("[claimAllFees] Claiming for recipients:", recipientsWithFees.map(r => r.recipient));

        // Claim for each recipient that has fees
        let lastTxHash: string | null = null;
        for (const recipient of recipientsWithFees) {
          // Claim token fees if selected and available
          if ((feeType === "token" || feeType === "both") && recipient.tokenFees > BigInt(0)) {
            console.log(`[claimAllFees] Claiming token fees for ${recipient.recipient}`);
            const tx = await feeLocker.claim(recipient.recipient, tokenAddress);
            lastTxHash = tx.hash;
            await tx.wait();
          }
          
          // Claim WETH fees if selected and available
          if ((feeType === "weth" || feeType === "both") && recipient.wethFees > BigInt(0)) {
            console.log(`[claimAllFees] Claiming WETH fees for ${recipient.recipient}`);
            const tx = await feeLocker.claim(recipient.recipient, CLANKER_CONTRACTS.WETH);
            lastTxHash = tx.hash;
            await tx.wait();
          }
        }

        if (lastTxHash) {
          setTxHash(lastTxHash);
        }
        
        console.log("[claimAllFees] All claims completed");
        
        // Refresh data after successful claims
        await fetchAdminData();
      } catch (err: any) {
        console.error("Claim all fees error:", err);
        setTxError(err.reason || err.message || "Failed to claim fees");
      } finally {
        setTxPending(false);
      }
    },
    [getProviderAndSigner, state.totalClaimableFees, tokenAddress, fetchAdminData]
  );

  // Update reward recipient
  const updateRewardRecipient = useCallback(
    async (rewardIndex: number, newRecipient: string) => {
      if (!ethers.utils.isAddress(newRecipient)) {
        setTxError("Invalid recipient address");
        return;
      }

      const providerData = await getProviderAndSigner();
      if (!providerData) return;

      setTxPending(true);
      setTxError(null);
      setTxHash(null);

      try {
        const { signer } = providerData;
        const lpLocker = new ethers.Contract(
          CLANKER_CONTRACTS.LpLockerMultiple,
          CLANKER_LP_LOCKER_FEE_CONVERSION_ABI,
          signer
        );

        const tx = await lpLocker.updateRewardRecipient(
          tokenAddress,
          rewardIndex,
          newRecipient
        );
        setTxHash(tx.hash);
        await tx.wait();
        
        await fetchAdminData();
      } catch (err: any) {
        console.error("Update recipient error:", err);
        setTxError(err.reason || err.message || "Failed to update recipient");
      } finally {
        setTxPending(false);
      }
    },
    [tokenAddress, getProviderAndSigner, fetchAdminData]
  );

  // Update reward admin
  const updateRewardAdmin = useCallback(
    async (rewardIndex: number, newAdmin: string) => {
      if (!ethers.utils.isAddress(newAdmin)) {
        setTxError("Invalid admin address");
        return;
      }

      const providerData = await getProviderAndSigner();
      if (!providerData) return;

      setTxPending(true);
      setTxError(null);
      setTxHash(null);

      try {
        const { signer } = providerData;
        const lpLocker = new ethers.Contract(
          CLANKER_CONTRACTS.LpLockerMultiple,
          CLANKER_LP_LOCKER_FEE_CONVERSION_ABI,
          signer
        );

        const tx = await lpLocker.updateRewardAdmin(tokenAddress, rewardIndex, newAdmin);
        setTxHash(tx.hash);
        await tx.wait();
        
        await fetchAdminData();
      } catch (err: any) {
        console.error("Update admin error:", err);
        setTxError(err.reason || err.message || "Failed to update admin");
      } finally {
        setTxPending(false);
      }
    },
    [tokenAddress, getProviderAndSigner, fetchAdminData]
  );

  // Claim vaulted tokens
  const claimVaultTokens = useCallback(async () => {
    const providerData = await getProviderAndSigner();
    if (!providerData) return;

    setTxPending(true);
    setTxError(null);
    setTxHash(null);

    try {
      const { signer } = providerData;
      const vault = new ethers.Contract(
        CLANKER_CONTRACTS.Vault,
        CLANKER_VAULT_ABI,
        signer
      );

      const tx = await vault.claim(tokenAddress);
      setTxHash(tx.hash);
      await tx.wait();
      
      await fetchAdminData();
    } catch (err: any) {
      console.error("Claim vault error:", err);
      setTxError(err.reason || err.message || "Failed to claim vault tokens");
    } finally {
      setTxPending(false);
    }
  }, [tokenAddress, getProviderAndSigner, fetchAdminData]);

  // Check if connected wallet is admin for a reward index
  const isRewardAdmin = useCallback(
    (rewardIndex: number): boolean => {
      if (!state.walletAddress || !state.rewardInfo[rewardIndex]) return false;
      return (
        state.rewardInfo[rewardIndex].admin.toLowerCase() ===
        state.walletAddress.toLowerCase()
      );
    },
    [state.walletAddress, state.rewardInfo]
  );

  // Check if connected wallet is vault admin
  const isVaultAdmin = useCallback((): boolean => {
    if (!state.walletAddress || !state.vaultInfo) return false;
    return (
      state.vaultInfo.admin.toLowerCase() === state.walletAddress.toLowerCase()
    );
  }, [state.walletAddress, state.vaultInfo]);

  return {
    ...state,
    txPending,
    txHash,
    txError,
    claimFees,
    claimAllFees,
    updateRewardRecipient,
    updateRewardAdmin,
    claimVaultTokens,
    isRewardAdmin,
    isVaultAdmin,
    refresh: fetchAdminData,
    clearTxState: () => {
      setTxHash(null);
      setTxError(null);
    },
  };
}
