"use client";

import { useState, useCallback } from "react";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import { createWalletClient, createPublicClient, http, custom, type Hex } from "viem";
import { base } from "viem/chains";
import { ClankerV4 } from "@/sdk";

/**
 * Parse raw viem/wallet errors into user-friendly messages
 */
function parseDeployError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();

  if (lower.includes("exceeds the balance") || lower.includes("insufficient funds") || lower.includes("not enough funds")) {
    return "Insufficient funds — your wallet doesn't have enough ETH on Base to cover the transaction gas fees and any initial buy amount.";
  }
  if (lower.includes("user rejected") || lower.includes("user denied") || lower.includes("rejected the request")) {
    return "Transaction rejected — you declined the transaction in your wallet.";
  }
  if (lower.includes("nonce") && lower.includes("too low")) {
    return "Transaction conflict — please wait a moment and try again.";
  }
  if (lower.includes("timeout") || lower.includes("timed out")) {
    return "Transaction timed out — the network may be congested. Please try again.";
  }
  if (lower.includes("switch") && lower.includes("network")) {
    return "Please switch your wallet to the Base network and try again.";
  }
  if (lower.includes("execution reverted")) {
    return "Transaction reverted on-chain — the contract rejected this deployment. Please check your configuration and try again.";
  }

  // Truncate long messages
  if (msg.length > 200) {
    return msg.slice(0, 150) + "... (see console for full error)";
  }
  return msg;
}

interface DeploymentConfig {
  name: string;
  symbol: string;
  userWalletAddress: string;
  description?: string;
  socialMediaUrls?: string[];
  imageUrl?: string;
  context?: {
    interface?: string;
    platform?: string;
    messageId?: string;
    id?: string;
  };
  devBuy?: {
    ethAmount: number;
  };
  creatorVault?: {
    vaultAmount: number;
    lockupDays: number;
    vestingDays?: number;
  };
  sniperTax?: {
    taxRate: number;
    taxDuration: number;
  };
  // External app & Dune revenue tracking
  tokenSource?: "minidev" | "external";
  category?: string;
  appUrl?: string;
  customSlug?: string;
  duneQueryIds?: string[];
  duneRevenueColumn?: string;
  // Referral
  referrerWallet?: string;
  referralCode?: string;
  // Creator social accounts
  creatorFarcasterFid?: number;
  creatorFarcasterUsername?: string;
  creatorTwitterHandle?: string;
  creatorTwitterUserId?: string;
}

interface DeploymentResult {
  success: boolean;
  tokenAddress?: string;
  txHash?: string;
  error?: string;
}

// Liquidity staircase matching Clanker's official SDK "Project" positions
// From: https://github.com/clanker-devco/clanker-sdk/blob/main/src/constants.ts
// Starting tick: -230400 (~$27K market cap)
const STANDARD_POSITIONS = [
  {
    tickLower: -230_400, // ~$27K market cap (starting tick)
    tickUpper: -214_000, // ~$130K market cap
    positionBps: 1000, // 10% - initial trading range
  },
  {
    tickLower: -214_000, // ~$130K market cap
    tickUpper: -155_000, // ~$50M market cap
    positionBps: 5000, // 50% - early pump range (main liquidity)
  },
  {
    tickLower: -202_000, // ~$450K market cap
    tickUpper: -155_000, // ~$50M market cap
    positionBps: 1500, // 15% - mid pump range
  },
  {
    tickLower: -155_000, // ~$50M market cap
    tickUpper: -120_000, // ~$1.5B market cap
    positionBps: 2000, // 20% - significant appreciation
  },
  {
    tickLower: -141_000, // ~$200M market cap
    tickUpper: -120_000, // ~$1.5B market cap
    positionBps: 500, // 5% - moon territory
  },
];

// Platform wallet for rewards
const PLATFORM_WALLET = process.env.NEXT_PUBLIC_ADMIN_WALLET as Hex;
// Buyback wallet for 10% MINI buyback
const BUYBACK_WALLET = process.env.NEXT_PUBLIC_BUYBACK_WALLET as Hex;

export function useTokenDeployment() {
  const { authenticated, user, getAccessToken } = usePrivy();
  const { wallets } = useWallets();
  
  const [deploying, setDeploying] = useState(false);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const deployToken = useCallback(
    async (config: DeploymentConfig): Promise<DeploymentResult> => {
      if (!authenticated || !wallets.length) {
        return {
          success: false,
          error: "Please connect your wallet first",
        };
      }

      setDeploying(true);
      setError(null);
      setTxHash(null);

      try {
        // Get the user's wallet provider
        const wallet = wallets[0];
        const eip1193Provider = await wallet.getEthereumProvider();

        // Get the account address from the provider
        const accounts = await eip1193Provider.request({
          method: 'eth_requestAccounts'
        }) as string[];

        if (!accounts || accounts.length === 0) {
          throw new Error("No accounts found in wallet");
        }

        const accountAddress = accounts[0] as Hex;

        // Ensure wallet is on Base before deploying
        const currentChainId = parseInt(
          await eip1193Provider.request({ method: 'eth_chainId' }) as string,
          16
        );
        if (currentChainId !== 8453) {
          try {
            await eip1193Provider.request({
              method: 'wallet_switchEthereumChain',
              params: [{ chainId: '0x2105' }],
            });
          } catch (switchErr: any) {
            if (switchErr.code === 4902) {
              await eip1193Provider.request({
                method: 'wallet_addEthereumChain',
                params: [{
                  chainId: '0x2105',
                  chainName: 'Base',
                  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
                  rpcUrls: ['https://mainnet.base.org'],
                  blockExplorerUrls: ['https://basescan.org'],
                }],
              });
            } else {
              throw new Error('Please switch your wallet to Base network and try again.');
            }
          }
        }

        // Create viem clients using user's wallet - use reliable public RPC
        const rpcUrl = process.env.NEXT_PUBLIC_BASE_RPC_URL || "https://base.publicnode.com";
        
        const publicClient = createPublicClient({
          chain: base,
          transport: http(rpcUrl),
        });

        // Create wallet client with the user's provider and account
        const walletClient = createWalletClient({
          account: accountAddress,
          chain: base,
          transport: custom(eip1193Provider),
        });

        // Initialize Clanker SDK with user's wallet
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const clanker = new ClankerV4({
          publicClient: publicClient as any,
          wallet: walletClient as any,
        });

        // Build social media URLs array
        const socialMediaUrls: { platform: string; url: string }[] = [];
        if (config.socialMediaUrls) {
          config.socialMediaUrls
            .filter((url) => url.trim())
            .forEach((url) => {
              socialMediaUrls.push({ platform: "other", url });
            });
        }

        // Build token configuration
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const tokenConfig: any = {
          name: config.name.trim(),
          symbol: config.symbol.trim().toUpperCase(),
          tokenAdmin: config.userWalletAddress as Hex,

          // Dynamic fees - Clanker recommended config
          // See: https://clanker.gitbook.io/clanker-documentation/references/core-contracts/v4/clankerhook/clankerhookdynamicfee
          fees: {
            type: "dynamic",
            baseFee: 10000,                   // 1% minimum (like MINI token)
            maxFee: 30000,                    // 3% maximum (like MINI token)
            referenceTickFilterPeriod: 30,   // 30 seconds (Clanker recommended)
            resetPeriod: 120,                // 2 minutes (Clanker recommended)
            resetTickFilter: 200,            // 2% price movement (Clanker recommended)
            feeControlNumerator: 500000000,  // 500M (Clanker recommended)
            decayFilterBps: 7500,            // 75% decay (Clanker recommended)
          },

          // Pool configuration - WETH with ~$27K starting market cap (Clanker default)
          pool: {
            pairedToken: "0x4200000000000000000000000000000000000006", // WETH on Base
            tickIfToken0IsClanker: -230_400, // Clanker SDK default: ~$27K market cap
            positions: STANDARD_POSITIONS,
          },

          // Rewards split (SDK expects object with recipients array)
          rewards: {
            recipients: config.referrerWallet
              ? [
                  // WITH REFERRAL: 4-way split
                  {
                    recipient: config.userWalletAddress as Hex,
                    admin: config.userWalletAddress as Hex,
                    bps: 4000, // 40% to deployer
                    feeIn: "Paired",
                  },
                  {
                    recipient: BUYBACK_WALLET as Hex,
                    admin: PLATFORM_WALLET as Hex,
                    bps: 1000, // 10% to MINI buyback
                    feeIn: "Paired",
                  },
                  {
                    recipient: config.referrerWallet as Hex,
                    admin: config.referrerWallet as Hex,
                    bps: 1000, // 10% to referrer
                    feeIn: "Paired",
                  },
                  {
                    recipient: PLATFORM_WALLET as Hex,
                    admin: PLATFORM_WALLET as Hex,
                    bps: 4000, // 40% to platform
                    feeIn: "Paired",
                  },
                ]
              : [
                  // WITHOUT REFERRAL: 3-way split
                  {
                    recipient: config.userWalletAddress as Hex,
                    admin: config.userWalletAddress as Hex,
                    bps: 4000, // 40% to deployer
                    feeIn: "Paired",
                  },
                  {
                    recipient: BUYBACK_WALLET as Hex,
                    admin: PLATFORM_WALLET as Hex,
                    bps: 1000, // 10% to MINI buyback
                    feeIn: "Paired",
                  },
                  {
                    recipient: PLATFORM_WALLET as Hex,
                    admin: PLATFORM_WALLET as Hex,
                    bps: 5000, // 50% to platform
                    feeIn: "Paired",
                  },
                ],
          },

          // Use feeConversion locker for WETH-only fee payouts
          locker: "feeConversion",

          // MEV protection with sniper auction (like MINI token)
          // 80% starting fee, 5% ending fee, 15 second decay
          mevProtection: "sniperAuctionV2",
          sniperAuction: {
            startingFee: 800000,   // 80% max MEV LP fee (must not exceed hook's MAX_MEV_LP_FEE)
            endingFee: 50000,      // 5% ending fee
            secondsToDecay: 15,    // 15 seconds (like MINI token)
          },

          // Context for tracking
          context: {
            interface: config.context?.interface || "Tokens",
            platform: config.context?.platform || undefined,
            messageId: config.context?.messageId || undefined,
            id: config.context?.id || undefined,
          },
        };

        // Add image if provided
        if (config.imageUrl) {
          tokenConfig.image = config.imageUrl;
        }

        // Add metadata if provided
        if (config.description || socialMediaUrls.length > 0) {
          tokenConfig.metadata = {
            description: config.description,
            socialMediaUrls: socialMediaUrls.length > 0 ? socialMediaUrls : undefined,
          };
        }

        // Add dev buy if provided
        if (config.devBuy && config.devBuy.ethAmount > 0) {
          tokenConfig.devBuy = {
            ethAmount: config.devBuy.ethAmount,
          };
        }

        // Add vault extension if provided (SDK expects lockupDays and vestingDays)
        if (config.creatorVault && config.creatorVault.vaultAmount > 0) {
          // SDK expects days (minimum 7 days for lockup)
          const lockupDays = Math.max(config.creatorVault.lockupDays, 7);
          const vestingDays = config.creatorVault.vestingDays ?? 0;
          
          tokenConfig.vault = {
            percentage: config.creatorVault.vaultAmount,
            lockupDays: lockupDays,
            vestingDays: vestingDays,
          };
        }

        // Note: Sniper tax is not a standard Clanker v4.0.0 feature
        // Commenting out for now - may need custom implementation
        // if (config.sniperTax && config.sniperTax.taxRate > 0) {
        //   tokenConfig.sniperTax = {
        //     taxRate: config.sniperTax.taxRate,
        //     taxDuration: config.sniperTax.taxDuration,
        //   };
        // }

        console.log("Deploying token with user wallet:", config.userWalletAddress);
        console.log("Platform wallet (admin):", PLATFORM_WALLET);
        console.log("Buyback wallet:", BUYBACK_WALLET);
        console.log("Token config:", JSON.stringify(tokenConfig, null, 2));

        // Deploy the token - this will prompt user to sign the transaction
        let deployResult;
        try {
          deployResult = await clanker.deploy(tokenConfig);
        } catch (deployErr) {
          console.error("Clanker deploy() threw error:", deployErr);
          console.error("Error details:", {
            message: deployErr instanceof Error ? deployErr.message : String(deployErr),
            stack: deployErr instanceof Error ? deployErr.stack : undefined,
            cause: deployErr instanceof Error ? deployErr.cause : undefined,
          });
          const errorMessage = parseDeployError(deployErr);
          setError(errorMessage);
          return {
            success: false,
            error: errorMessage,
          };
        }

        const { txHash: deployTxHash, waitForTransaction, error: deployError } = deployResult;

        if (deployError) {
          console.error("Deployment error from result:", deployError);
          const errorMessage = parseDeployError(deployError);
          setError(errorMessage);
          return {
            success: false,
            error: errorMessage,
          };
        }

        setTxHash(deployTxHash as string);
        console.log("Transaction submitted:", deployTxHash);

        // Wait for transaction confirmation
        const deploymentResult = await waitForTransaction();
        const { address, blockNumber, poolId, poolHook, locker: deployedLocker, mevModule, pairedToken, extensions } = deploymentResult;
        console.log("Token deployed at:", address, "poolId:", poolId);

        // Save to database via API
        try {
          const authToken = await getAccessToken();
          await fetch("/api/save-deployment", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
            },
            body: JSON.stringify({
              tokenAddress: address,
              txHash: deployTxHash,
              // On-chain deployment results
              blockNumber: blockNumber ? String(blockNumber) : null,
              poolId: poolId || null,
              poolHook: poolHook || null,
              locker: deployedLocker || null,
              mevModule: mevModule || null,
              mevProtectionType: "sniperAuctionV2",
              pairedToken: pairedToken || null,
              extensions: extensions?.map((e: unknown) => String(e)) || null,
              // Token config
              name: config.name,
              symbol: config.symbol,
              deployerAddress: config.userWalletAddress,
              userWalletAddress: config.userWalletAddress,
              imageUrl: config.imageUrl || null,
              description: config.description || null,
              socialMediaUrls: config.socialMediaUrls?.filter((url) => url.trim()) || null,
              feeType: tokenConfig.fees?.type || "dynamic",
              feeConfig: tokenConfig.fees || null,
              rewardRecipients: tokenConfig.rewards?.recipients || null,
              devBuyEthAmount: config.devBuy?.ethAmount ? String(config.devBuy.ethAmount) : null,
              vaultPercentage: config.creatorVault?.vaultAmount ? String(config.creatorVault.vaultAmount) : null,
              vaultLockupDays: config.creatorVault?.lockupDays ? String(config.creatorVault.lockupDays) : null,
              vaultVestingDays: config.creatorVault?.vestingDays ? String(config.creatorVault.vestingDays) : null,
              contextPlatform: config.context?.platform || null,
              contextMessageId: config.context?.messageId || null,
              contextUserId: config.context?.id || null,
              privyUser: user ? {
                id: user.id,
                walletAddress: user.wallet?.address,
                email: user.email?.address,
                privyDid: user.id,
              } : undefined,
              tokenSource: config.tokenSource || "minidev",
              category: config.category || undefined,
              appUrl: config.appUrl || undefined,
              customSlug: config.customSlug || undefined,
              duneQueryIds: config.duneQueryIds?.length ? config.duneQueryIds : undefined,
              duneRevenueColumn: config.duneRevenueColumn || undefined,
              referrerWallet: config.referrerWallet || null,
              referralCode: config.referralCode || null,
              // Creator social accounts
              creatorFarcasterFid: config.creatorFarcasterFid || null,
              creatorFarcasterUsername: config.creatorFarcasterUsername || null,
              creatorTwitterHandle: config.creatorTwitterHandle || null,
              creatorTwitterUserId: config.creatorTwitterUserId || null,
            }),
          });
        } catch (dbError) {
          console.error("Failed to save to database:", dbError);
          // Don't fail the deployment if DB save fails
        }

        return {
          success: true,
          tokenAddress: address as string,
          txHash: deployTxHash as string,
        };
      } catch (err) {
        console.error("Token deployment error:", err);
        const errorMessage = parseDeployError(err);
        setError(errorMessage);
        return {
          success: false,
          error: errorMessage,
        };
      } finally {
        setDeploying(false);
      }
    },
    [authenticated, wallets, user]
  );

  return {
    deployToken,
    deploying,
    txHash,
    error,
    clearError: () => setError(null),
  };
}
