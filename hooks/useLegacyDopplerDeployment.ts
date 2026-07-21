"use client";

import { useState, useCallback } from "react";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import { createWalletClient, createPublicClient, http, custom, isAddress, type Hex, type Address } from "viem";
import { base } from "viem/chains";
import { nanoid } from "nanoid";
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
  /** Where the creator's LP-fee share is paid on-chain (the Doppler beneficiary). The user picks this in
   *  the "reward recipient" field; falls back to userWalletAddress (deployer) if unset/invalid. Immutable
   *  post-deploy except via updateBeneficiary by the current beneficiary. */
  rewardRecipientWallet?: string;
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
  // External app & Dune revenue tracking. "agent" = plain coin, chart-only page.
  tokenSource?: "minidev" | "external" | "agent";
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
  // Per-token buyback (provisioned via earnkit before deploy, activated after)
  buybackPercent?: number; // 5-40, default 10
  creatorEmail?: string; // Privy email; required for Turnkey root authenticator
}

interface DeploymentResult {
  success: boolean;
  tokenAddress?: string;
  txHash?: string;
  error?: string;
}

// Platform wallet (treasury) — receives 50% as pure WETH via DirectBuyback
const PLATFORM_WALLET = process.env.NEXT_PUBLIC_ADMIN_WALLET as Address;

// Shared MINI buyback wallet — a fixed cut of every token's LP fees lands here.
const MINI_BUYBACK_WALLET = process.env.NEXT_PUBLIC_BUYBACK_WALLET as Address | undefined;
const MINI_BUYBACK_PCT = (() => {
  const raw = Number(process.env.NEXT_PUBLIC_MINI_BUYBACK_PERCENT);
  return Number.isFinite(raw) ? Math.max(0, Math.min(95, Math.round(raw))) : 10;
})();

// Doppler / Uniswap V4 constants for pool key construction (mirror /api/pool-key)
const WETH_BASE = "0x4200000000000000000000000000000000000006" as Address;
const DYNAMIC_FEE_FLAG = 0x800000;
const CLANKER_TICK_SPACING = 200;

if (typeof window !== "undefined" && !PLATFORM_WALLET) {
  console.error("Missing NEXT_PUBLIC_ADMIN_WALLET env var. Token deployment will fail.");
}

/**
 * @deprecated LEGACY — Doppler client deploy. There are no new Doppler tokens;
 * new launches use useClankerDeployment. Kept unreachable as a safety net only.
 * Do not wire this into any create flow.
 */
export function useLegacyDopplerDeployment() {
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
        //   LP fees: distributed per beneficiary shares (immutable post-deploy)
        //
        // Per-token buyback: provisions a dedicated Turnkey wallet via earnkit
        // and sets it as a Doppler beneficiary. WETH lands there from
        // StreamableFeesLockerV2; the earnkit worker swaps WETH -> this token
        // and burns. buybackPercent (5-40) is the absolute % of LP fees routed
        // to that wallet — the creator's share is the remainder after Doppler's
        // fixed 5% and the optional 5% referrer slice.

        const hasReferral = config.referrerWallet && /^0x[0-9a-fA-F]{40}$/.test(config.referrerWallet);
        const referrerPct = hasReferral ? 5 : 0;
        const dopplerPct = 5;
        const miniBuybackEnabled = MINI_BUYBACK_PCT > 0 && !!MINI_BUYBACK_WALLET && isAddress(MINI_BUYBACK_WALLET);
        const miniPct = miniBuybackEnabled ? MINI_BUYBACK_PCT : 0;
        // Creator buyback is optional (0 disables it). Doppler takes 5%, an
        // optional referrer 5%, and the shared MINI buyback miniPct.
        const maxBuyback = 95 - referrerPct - miniPct;
        const buybackPctInput = Math.max(0, Math.round(config.buybackPercent ?? 0));
        const buybackPct = Math.min(buybackPctInput, maxBuyback);
        const creatorPct = 100 - buybackPct - dopplerPct - referrerPct - miniPct;

        // Phase 1: provision a Turnkey buyback wallet BEFORE the deploy tx,
        // because Doppler beneficiaries are immutable once the deploy lands.
        // Skipped entirely when buybackPct is 0 — no wasted Turnkey sub-org.
        //
        // Failure here is a HARD error (no silent fallback) — silently routing
        // the user's buyback share to a shared static wallet would be opaque
        // and surprising. The user sees the error and can either retry or set
        // buybackPercent=0 to opt out.
        const buybackTokenId = nanoid();
        let buybackWalletAddress: Address | null = null;
        let buybackConfigId: string | null = null;
        if (buybackPct > 0) {
          const authToken = await getAccessToken();
          let provisionRes: Response;
          try {
            provisionRes = await fetch("/api/provision-token-buyback", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
              },
              body: JSON.stringify({
                tokenId: buybackTokenId,
                creatorAddress: config.userWalletAddress,
                userEmail: config.creatorEmail || user?.email?.address,
              }),
            });
          } catch (provisionErr) {
            const msg = provisionErr instanceof Error ? provisionErr.message : String(provisionErr);
            const errorMessage = `Buyback wallet provisioning unreachable: ${msg}. Set buyback to 0% to skip, or retry.`;
            setError(errorMessage);
            return { success: false, error: errorMessage };
          }
          if (!provisionRes.ok) {
            const errText = await provisionRes.text().catch(() => "");
            const errorMessage = `Buyback wallet provisioning failed (${provisionRes.status}): ${errText.slice(0, 200) || "unknown error"}. Set buyback to 0% to skip, or retry.`;
            setError(errorMessage);
            return { success: false, error: errorMessage };
          }
          const provisionData = await provisionRes.json();
          if (!provisionData.walletAddress || !provisionData.configId) {
            const errorMessage = `Buyback wallet provisioning returned an incomplete response (missing walletAddress or configId). Set buyback to 0% to skip, or retry.`;
            setError(errorMessage);
            return { success: false, error: errorMessage };
          }
          buybackWalletAddress = provisionData.walletAddress as Address;
          buybackConfigId = provisionData.configId as string;
        }

        // The creator's LP-fee share goes to the reward recipient the user chose — NOT the deployer
        // wallet. Only fall back to the deployer if no valid reward address was provided (backwards
        // compatible). This is what "reward recipient" in the form is supposed to control.
        const creatorBeneficiary = (config.rewardRecipientWallet && isAddress(config.rewardRecipientWallet))
          ? (config.rewardRecipientWallet as Address)
          : (config.userWalletAddress as Address);

        const beneficiaries: Beneficiary[] = [
          { address: creatorBeneficiary, sharePercent: creatorPct },
          ...(buybackWalletAddress && buybackPct > 0
            ? [{ address: buybackWalletAddress, sharePercent: buybackPct }]
            : []),
          ...(miniBuybackEnabled
            ? [{ address: MINI_BUYBACK_WALLET as Address, sharePercent: miniPct }]
            : []),
          ...(hasReferral
            ? [{ address: config.referrerWallet as Address, sharePercent: 5 }]
            : []),
        ];
        console.log("[deploy] beneficiaries:", { creatorPct, creatorBeneficiary, deployer: config.userWalletAddress, buybackPct, miniPct, referrerPct, dopplerPct, hasReferral: !!hasReferral, buybackWallet: buybackWalletAddress, miniBuybackWallet: miniBuybackEnabled ? MINI_BUYBACK_WALLET : null, buybackConfigId });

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

        // Phase 2: now that the token address exists, attach the buyback
        // policy and flip the earnkit config to ACTIVE. Non-fatal at the user
        // level — token is already on-chain and we can't roll it back — but
        // the failure is fully captured server-side (lastActivationError) and
        // the worker's retry loop will keep re-attempting on a backoff. The
        // admin page surfaces both the error and a manual "Retry activation"
        // button. NEVER silent: any failure here is recoverable + visible.
        if (buybackConfigId && buybackWalletAddress) {
          // Derive V4 pool key the same way /api/pool-key does — pure function
          // of the deployed token, no extra round-trip needed.
          const tokenLower = (tokenAddress as string).toLowerCase();
          const currency0 = tokenLower < WETH_BASE.toLowerCase() ? tokenAddress : WETH_BASE;
          const currency1 = tokenLower < WETH_BASE.toLowerCase() ? WETH_BASE : tokenAddress;
          void currency0; void currency1; // earnkit reconstructs ordering itself

          try {
            const authToken = await getAccessToken();
            const activateRes = await fetch("/api/activate-token-buyback", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
              },
              body: JSON.stringify({
                configId: buybackConfigId,
                tokenAddress,
                swapVenue: "UNISWAP_V4",
                v4PoolHook: hookAddress,
                v4PairedToken: WETH_BASE,
                v4TickSpacing: CLANKER_TICK_SPACING,
                v4FeeFlag: DYNAMIC_FEE_FLAG,
              }),
            });
            if (!activateRes.ok) {
              const errText = await activateRes.text().catch(() => "");
              console.warn(
                "[deploy] Buyback activation failed — earnkit worker will retry on a backoff, " +
                  "and the admin page exposes a manual retry button:",
                activateRes.status,
                errText.slice(0, 300),
              );
            }
          } catch (activateErr) {
            console.warn(
              "[deploy] Buyback activation threw — earnkit worker will retry, admin page has manual retry:",
              activateErr,
            );
          }
        }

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
            // The wallet that actually signed the on-chain tx — may differ from
            // config.userWalletAddress if the user has multiple wallets linked to
            // Privy and the active connector wallet isn't the primary one.
            // Server validates this against the user's linked-wallet set.
            deployerWallet: accountAddress,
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
            // Per-token buyback (provisioned via earnkit; null when opted out)
            buybackWalletAddress: buybackWalletAddress,
            buybackConfigId: buybackConfigId,
            buybackPercent: buybackPct,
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
