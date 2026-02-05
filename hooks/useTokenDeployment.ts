"use client";

import { useState, useCallback } from "react";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import { createWalletClient, createPublicClient, http, custom, type Hex } from "viem";
import { base } from "viem/chains";
import { ClankerV4 } from "@/sdk";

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
    vestingDuration: number;
  };
  sniperTax?: {
    taxRate: number;
    taxDuration: number;
  };
}

interface DeploymentResult {
  success: boolean;
  tokenAddress?: string;
  txHash?: string;
  error?: string;
}

// Standard pool positions for meme/community tokens
const STANDARD_POSITIONS = [
  {
    tickLower: -423_800,
    tickUpper: -318_400,
    positionBps: 9500, // 95% of liquidity
  },
  {
    tickLower: -318_400,
    tickUpper: -100_000,
    positionBps: 500, // 5% of liquidity
  },
];

// Platform wallet for 60% of rewards
const PLATFORM_WALLET = process.env.NEXT_PUBLIC_ADMIN_WALLET as Hex;

export function useTokenDeployment() {
  const { authenticated, user } = usePrivy();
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

          // Dynamic fees - SDK expects basis points and all parameters
          fees: {
            type: "dynamic",
            clankerFee: 100, // 1%
            pairedFee: 100, // 1%
            baseFee: 50, // 0.5% in basis points (minimum 25 = 0.25%)
            maxFee: 500, // 5% in basis points (maximum 3000 = 30%)
            referenceTickFilterPeriod: 3600, // 1 hour
            resetPeriod: 86400, // 24 hours
            resetTickFilter: 100,
            feeControlNumerator: 1000,
            decayFilterBps: 50,
          },

          // Pool configuration - WETH with ~10 ETH market cap
          pool: {
            pairedToken: "0x4200000000000000000000000000000000000006", // WETH on Base
            tickIfToken0IsClanker: -423_800,
            positions: STANDARD_POSITIONS,
          },

          // Rewards split: 40% to user, 60% to platform (SDK expects object with recipients array)
          rewards: {
            recipients: [
              {
                recipient: config.userWalletAddress as Hex,
                admin: config.userWalletAddress as Hex,
                bps: 4000, // 40% in basis points
                token: "Both",
              },
              {
                recipient: PLATFORM_WALLET as Hex,
                admin: PLATFORM_WALLET as Hex,
                bps: 6000, // 60% in basis points
                token: "Both",
              },
            ],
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

        // Add vault extension if provided (correct field name is 'vault')
        if (config.creatorVault && config.creatorVault.vaultAmount > 0) {
          // Convert days to seconds (minimum 7 days = 604800 seconds)
          const lockupSeconds = config.creatorVault.vestingDuration * 24 * 60 * 60;
          const minLockup = 604800; // 7 days in seconds
          
          tokenConfig.vault = {
            percentage: config.creatorVault.vaultAmount,
            lockupDuration: Math.max(lockupSeconds, minLockup), // Ensure minimum 7 days
            vestingDuration: 0, // Set to 0 for immediate unlock after lockup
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
          const errorMessage = deployErr instanceof Error ? deployErr.message : "Deployment failed";
          setError(errorMessage);
          return {
            success: false,
            error: errorMessage,
          };
        }

        const { txHash: deployTxHash, waitForTransaction, error: deployError } = deployResult;

        if (deployError) {
          console.error("Deployment error from result:", deployError);
          console.error("Full error object:", deployError);
          setError(String(deployError));
          return {
            success: false,
            error: String(deployError),
          };
        }

        setTxHash(deployTxHash as string);
        console.log("Transaction submitted:", deployTxHash);

        // Wait for transaction confirmation
        const { address } = await waitForTransaction();
        console.log("Token deployed at:", address);

        // Save to database via API
        try {
          await fetch("/api/save-deployment", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              tokenAddress: address,
              txHash: deployTxHash,
              name: config.name,
              symbol: config.symbol,
              deployerAddress: config.userWalletAddress,
              userWalletAddress: config.userWalletAddress,
              imageUrl: config.imageUrl || null,
              description: config.description || null,
              socialMediaUrls: config.socialMediaUrls?.filter((url) => url.trim()) || null,
              devBuyEthAmount: config.devBuy?.ethAmount ? String(config.devBuy.ethAmount) : null,
              vaultPercentage: config.creatorVault?.vaultAmount ? String(config.creatorVault.vaultAmount) : null,
              vaultLockupDays: config.creatorVault?.vestingDuration ? String(config.creatorVault.vestingDuration) : null,
              contextPlatform: config.context?.platform || null,
              contextMessageId: config.context?.messageId || null,
              contextUserId: config.context?.id || null,
              privyUser: user ? {
                id: user.id,
                walletAddress: user.wallet?.address,
                email: user.email?.address,
                privyDid: user.id,
              } : undefined,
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
        const errorMessage = err instanceof Error ? err.message : "Deployment failed";
        console.error("Token deployment error:", err);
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
