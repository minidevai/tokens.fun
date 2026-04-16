"use client";

import { useState, useCallback } from "react";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import { createWalletClient, createPublicClient, http, custom, type Hex, type Address } from "viem";
import { base } from "viem/chains";
import { DopplerV4, type Beneficiary } from "@/sdk";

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

  if (msg.length > 200) {
    return msg.slice(0, 150) + "... (see console for full error)";
  }
  return msg;
}

export interface DeploymentConfig {
  name: string;
  symbol: string;
  userWalletAddress: string;
  description?: string;
  socialMediaUrls?: string[];
  imageUrl?: string; // Cloudinary/Pinata URL for display
  tokenURI?: string; // IPFS URI for on-chain metadata
  imageCID?: string; // IPFS CID of the uploaded image (for building metadata with correct name/symbol)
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
    recipient?: string; // single recipient — defaults to deployer if not set
    recipients?: { address: string; percentage: number }[]; // multiple recipients with % share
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

// Platform wallet (treasury) — receives 50% as pure WETH via DirectBuyback
const PLATFORM_WALLET = process.env.NEXT_PUBLIC_ADMIN_WALLET as Address;
// Buyback wallet — receives 10% as beneficiary for MINI buyback
const BUYBACK_WALLET = process.env.NEXT_PUBLIC_BUYBACK_WALLET as Address;

if (typeof window !== "undefined" && (!PLATFORM_WALLET || !BUYBACK_WALLET)) {
  console.error("Missing NEXT_PUBLIC_ADMIN_WALLET or NEXT_PUBLIC_BUYBACK_WALLET env vars. Token deployment will fail.");
}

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
          method: "eth_requestAccounts",
        }) as string[];

        if (!accounts || accounts.length === 0) {
          throw new Error("No accounts found in wallet");
        }

        const accountAddress = accounts[0] as Hex;

        // Ensure wallet is on Base before deploying
        const currentChainId = parseInt(
          await eip1193Provider.request({ method: "eth_chainId" }) as string,
          16
        );
        if (currentChainId !== 8453) {
          try {
            await eip1193Provider.request({
              method: "wallet_switchEthereumChain",
              params: [{ chainId: "0x2105" }],
            });
          } catch (switchErr: any) {
            if (switchErr.code === 4902) {
              await eip1193Provider.request({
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
              throw new Error("Please switch your wallet to Base network and try again.");
            }
          }
        }

        // Create viem clients
        const rpcUrl = process.env.NEXT_PUBLIC_BASE_RPC_URL || "https://base.publicnode.com";

        const publicClient = createPublicClient({
          chain: base,
          transport: http(rpcUrl),
        });

        const walletClient = createWalletClient({
          account: accountAddress,
          chain: base,
          transport: custom(eip1193Provider),
        });

        // Initialize Doppler SDK with user's wallet
        const doppler = new DopplerV4({
          publicClient: publicClient as any,
          walletClient: walletClient as any,
        });

        // Fee architecture:
        //   Swap fees: 100% to treasury as WETH via DirectBuyback
        //   LP fees: distributed per beneficiary shares
        //
        // No referral: Creator 85%, Buyback 10%, Doppler 5%
        // With referral: Creator 80%, Buyback 10%, Referrer 5%, Doppler 5%

        const hasReferral = config.referrerWallet && /^0x[0-9a-fA-F]{40}$/.test(config.referrerWallet);
        console.log("[deploy] referrerWallet:", config.referrerWallet, "referralCode:", config.referralCode, "hasReferral:", !!hasReferral);

        const beneficiaries: Beneficiary[] = hasReferral
          ? [
              { address: config.userWalletAddress as Address, sharePercent: 80 },
              { address: BUYBACK_WALLET, sharePercent: 10 },
              { address: config.referrerWallet as Address, sharePercent: 5 },
            ]
          : [
              { address: config.userWalletAddress as Address, sharePercent: 85 },
              { address: BUYBACK_WALLET, sharePercent: 10 },
            ];

        // Build IPFS token URI with correct name/symbol
        // If imageCID is available, regenerate metadata JSON with proper fields
        // Otherwise use provided tokenURI or fall back to image URL
        let tokenURI = "";
        if (config.imageCID) {
          // Rebuild metadata with correct name/symbol using the image CID
          const authToken = await getAccessToken();
          const metaRes = await fetch("/api/generate-token-uri", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
            },
            body: JSON.stringify({
              name: config.name.trim(),
              symbol: config.symbol.trim().toUpperCase(),
              description: config.description || undefined,
              imageCID: config.imageCID,
            }),
          });
          if (metaRes.ok) {
            const metaData = await metaRes.json();
            tokenURI = metaData.tokenUri || "";
          }
        }
        if (!tokenURI) {
          tokenURI = config.tokenURI || config.imageUrl || "";
        }
        if (!tokenURI) {
          throw new Error("Token image is required. Please upload an image.");
        }

        if (process.env.NODE_ENV === "development") {
          console.log("Deploying token with Doppler Protocol");
          console.log("Deployer:", config.userWalletAddress);
          console.log("Beneficiaries:", beneficiaries.length);
        }

        // Deploy via Doppler SDK
        // This calls Airlock.createMulticurve() which creates:
        //   - DERC20 token
        //   - Uniswap V4 Multicurve pool (instant trading)
        //   - StreamableFeesLockerV2 beneficiary registration
        let deployResult;
        try {
          deployResult = await doppler.deploy({
            name: config.name.trim(),
            symbol: config.symbol.trim().toUpperCase(),
            tokenURI,
            treasuryAddress: PLATFORM_WALLET,
            beneficiaries,
            yearlyMintRate: BigInt(0),
            vesting: config.creatorVault
              ? {
                  percentage: config.creatorVault.vaultAmount,
                  lockupDays: config.creatorVault.lockupDays,
                  vestingDays: config.creatorVault.vestingDays,
                  ...(config.creatorVault.recipients && config.creatorVault.recipients.length > 0
                    ? { recipients: config.creatorVault.recipients.map(r => ({ address: r.address as `0x${string}`, percentage: r.percentage })) }
                    : { recipient: (config.creatorVault.recipient || config.userWalletAddress) as `0x${string}` }),
                }
              : undefined,
          });
        } catch (deployErr) {
          console.error("Doppler deploy() error:", deployErr);
          const errorMessage = parseDeployError(deployErr);
          setError(errorMessage);
          return { success: false, error: errorMessage };
        }

        const { tokenAddress, poolId, transactionHash, hookAddress, protocolBeneficiary } = deployResult;
        setTxHash(transactionHash);
        console.log("Token deployed at:", tokenAddress, "poolId:", poolId);

        // TODO: DevBuy — auto-buy token with ETH after deployment
        // Doppler has no atomic DevBuy extension like Clanker.
        // Options: (1) executeBaseSwap after deploy (2 txs) or (2) Doppler Bundler (1 tx)
        // For now, creators buy manually via the swap modal after deployment.

        // Save to database via API — verify on-chain data matches
        try {
          const authToken = await getAccessToken();
          const saveBody = JSON.stringify({
            // Doppler deployment results
            tokenAddress,
            txHash: transactionHash,
            poolId: poolId || null,
            // Token config
            name: config.name,
            symbol: config.symbol,
            deployerAddress: config.userWalletAddress,
            userWalletAddress: config.userWalletAddress,
            imageUrl: config.imageUrl || null,
            tokenURI: tokenURI,
            description: config.description || null,
            socialMediaUrls: config.socialMediaUrls?.filter((url) => url.trim()) || null,
            // Doppler-specific
            protocol: "doppler",
            feeType: "rehype",
            feeConfig: null,
            poolHook: hookAddress,
            // All beneficiaries including Doppler protocol (for admin page display)
            // Treasury is NOT included — it's a separate mechanism (DirectBuyback, not a beneficiary)
            beneficiaries: [
              ...beneficiaries.map((b) => ({
                address: b.address,
                sharePercent: b.sharePercent,
              })),
              { address: protocolBeneficiary, sharePercent: 5 }, // Doppler protocol (5% of beneficiary)
            ],
            // Vault config
            vaultPercentage: config.creatorVault?.vaultAmount ?? null,
            vaultLockupDays: config.creatorVault?.lockupDays ?? null,
            vaultVestingDays: config.creatorVault?.vestingDays ?? null,
            vaultRecipient: config.creatorVault?.recipient || config.userWalletAddress || null,
            // DevBuy info
            devBuyEthAmount: config.devBuy?.ethAmount ? String(config.devBuy.ethAmount) : null,
            // Context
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
          });
          const saveHeaders = {
            "Content-Type": "application/json",
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          };
          const saveResponse = await fetch("/api/save-deployment", {
            method: "POST",
            headers: saveHeaders,
            body: saveBody,
          });

          if (!saveResponse.ok) {
            // Retry once
            console.warn("Save deployment failed, retrying...", saveResponse.status);
            await new Promise(r => setTimeout(r, 2000));
            const retryResponse = await fetch("/api/save-deployment", {
              method: "POST",
              headers: saveHeaders,
              body: saveBody,
            });
            if (!retryResponse.ok) {
              const err = await retryResponse.json().catch(() => ({ error: "unknown" }));
              console.error("Save deployment retry failed:", err);
              return {
                success: true,
                tokenAddress: tokenAddress as string,
                txHash: transactionHash as string,
                error: `Token deployed but failed to save to platform. Your token is live at ${tokenAddress}. Please contact support with tx: ${transactionHash}`,
              };
            }
          }
        } catch (dbError) {
          console.error("Failed to save to database:", dbError);
          return {
            success: true,
            tokenAddress: tokenAddress as string,
            txHash: transactionHash as string,
            error: `Token deployed but failed to save to platform. Your token is live at ${tokenAddress}. Please contact support with tx: ${transactionHash}`,
          };
        }

        return {
          success: true,
          tokenAddress: tokenAddress as string,
          txHash: transactionHash as string,
        };
      } catch (err) {
        console.error("Token deployment error:", err);
        const errorMessage = parseDeployError(err);
        setError(errorMessage);
        return { success: false, error: errorMessage };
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
