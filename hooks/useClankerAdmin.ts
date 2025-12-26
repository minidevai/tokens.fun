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

interface AdminState {
  isConnected: boolean;
  walletAddress: string | null;
  rewardInfo: RewardInfo[];
  vaultInfo: VaultInfo | null;
  claimableFees: ClaimableFees;
  tokenBalance: bigint;
  tokenSymbol: string;
  tokenDecimals: number;
  loading: boolean;
  error: string | null;
}

export function useClankerAdmin(tokenAddress: string) {
  const { authenticated } = usePrivy();
  const { wallets } = useWallets();

  const [state, setState] = useState<AdminState>({
    isConnected: false,
    walletAddress: null,
    rewardInfo: [],
    vaultInfo: null,
    claimableFees: { tokenFees: BigInt(0), wethFees: BigInt(0) },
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
    if (!wallets.length) return null;
    const eip1193Provider = await wallets[0].getEthereumProvider();
    const provider = new Web3Provider(eip1193Provider);
    const signer = provider.getSigner();
    return { provider, signer };
  }, [wallets]);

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

      // Create contract instances
      const feeLocker = new ethers.Contract(
        CLANKER_CONTRACTS.ClankerFeeLocker,
        CLANKER_FEE_LOCKER_ABI,
        provider
      );

      const lpLocker = new ethers.Contract(
        CLANKER_CONTRACTS.ClankerLpLockerFeeConversion,
        CLANKER_LP_LOCKER_FEE_CONVERSION_ABI,
        provider
      );

      const vault = new ethers.Contract(
        CLANKER_CONTRACTS.ClankerVault,
        CLANKER_VAULT_ABI,
        provider
      );

      const tokenContract = new ethers.Contract(tokenAddress, ERC20_ABI, provider);

      // Fetch data in parallel
      const [
        tokenFeesResult,
        wethFeesResult,
        tokenBalance,
        tokenSymbol,
        tokenDecimals,
      ] = await Promise.all([
        feeLocker.availableFees(walletAddress, tokenAddress).catch(() => BigInt(0)),
        feeLocker.availableFees(walletAddress, CLANKER_CONTRACTS.WETH).catch(() => BigInt(0)),
        tokenContract.balanceOf(walletAddress).catch(() => BigInt(0)),
        tokenContract.symbol().catch(() => "TOKEN"),
        tokenContract.decimals().catch(() => 18),
      ]);

      // Try to get reward info (may fail if token doesn't have LP locker)
      let rewardInfo: RewardInfo[] = [];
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
  }, [tokenAddress, getProviderAndSigner]);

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

  // Claim fees from ClankerFeeLocker
  const claimFees = useCallback(
    async (feeTokenAddress: string) => {
      const providerData = await getProviderAndSigner();
      if (!providerData || !state.walletAddress) return;

      setTxPending(true);
      setTxError(null);
      setTxHash(null);

      try {
        const { signer } = providerData;
        const feeLocker = new ethers.Contract(
          CLANKER_CONTRACTS.ClankerFeeLocker,
          CLANKER_FEE_LOCKER_ABI,
          signer
        );

        const tx = await feeLocker.claim(state.walletAddress, feeTokenAddress);
        setTxHash(tx.hash);
        await tx.wait();
        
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
          CLANKER_CONTRACTS.ClankerLpLockerFeeConversion,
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
          CLANKER_CONTRACTS.ClankerLpLockerFeeConversion,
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
        CLANKER_CONTRACTS.ClankerVault,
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
