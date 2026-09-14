"use client";

/**
 * Base/Clanker deploy hook — the create-flow entry for NEW launches.
 *
 * Replaces the Doppler client deploy (useLegacyDopplerDeployment, kept but
 * unreachable). Routes through the tested pure modules:
 *   buildClankerRewardRecipients (50/40/10 +referrer, all WETH)
 *   → buildClankerConfig (Base, FEE_CONFIGS.Dynamic3 == MINI, V2 hook)
 *   → deployClankerToken (clanker.deploy)
 * then persists via /api/save-deployment (server re-verifies on-chain).
 *
 * Reward wallets are PUBLIC constants (NEXT_PUBLIC_ADMIN_WALLET,
 * NEXT_PUBLIC_BUYBACK_WALLET) baked into the client-signed deploy tx. The server
 * (save-deployment → verifyClankerRecipients) re-reads the on-chain reward split
 * and rejects the listing if the platform/MINI slots were stripped, so a modified
 * client cannot bypass the platform fee cut.
 */
import { useCallback, useState } from "react";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import { createWalletClient, createPublicClient, http, custom, isAddress, type Address } from "viem";
import { getChain } from "@/lib/chains/registry";
import { FEE_CONFIGS } from "clanker-sdk";
import { buildClankerRewardRecipients } from "@/lib/launch/clankerRewards";
import {
  buildClankerConfig,
  type ClankerVaultInput,
  type SniperFees,
} from "@/lib/launch/clankerConfig";
import { deployClankerToken } from "@/lib/launch/clankerDeploy";
import { assertNumeraireUsable } from "@/lib/launch/numeraireEligibility";
import { saveWithRetry } from "@/hooks/saveWithRetry";
import {
  assertAllowedNumeraire,
  defaultNumeraire,
  type Numeraire,
} from "@/lib/launch/numeraires";

const BASE_CHAIN_ID = 8453;

/**
 * Resolve the numeraire a launch is paired against.
 *
 * Omitted (or blank — the picker's initial state) means "not chosen" and falls
 * back to the chain's WETH, so every caller that predates the numeraire picker
 * keeps its exact behaviour. A non-allow-listed value throws BEFORE the deploy
 * tx is built, but that is a UX guard only: /api/save-deployment re-runs the
 * same allow-list server-side and is the actual gate.
 */
export function resolveLaunchNumeraire(chainId: number, numeraire?: string): Numeraire {
  return numeraire === undefined || numeraire === null || numeraire === ""
    ? defaultNumeraire(chainId)
    : assertAllowedNumeraire(chainId, numeraire);
}

const PLATFORM_WALLET = process.env.NEXT_PUBLIC_ADMIN_WALLET as Address;
const MINI_BUYBACK_WALLET = process.env.NEXT_PUBLIC_BUYBACK_WALLET as Address | undefined;

/** Best-effort platform label for a social URL (metadata only). */
function inferSocialPlatform(url: string): string {
  const u = url.toLowerCase();
  if (u.includes("twitter.com") || u.includes("x.com")) return "twitter";
  if (u.includes("t.me") || u.includes("telegram")) return "telegram";
  if (u.includes("warpcast") || u.includes("farcaster")) return "farcaster";
  if (u.includes("discord")) return "discord";
  return "website";
}

function normalizeSocials(
  urls: ClankerDeployInput["socialMediaUrls"],
): { platform: string; url: string }[] | undefined {
  if (!urls?.length) return undefined;
  const out = urls
    .map((entry) =>
      typeof entry === "string"
        ? { platform: inferSocialPlatform(entry), url: entry.trim() }
        : { platform: entry.platform, url: entry.url.trim() },
    )
    .filter((s) => s.url.length > 0);
  return out.length ? out : undefined;
}

export interface ClankerDeployInput {
  name: string;
  symbol: string;
  /** Target chain (8453 Base | 4663 Robinhood). Defaults to Base. */
  chainId?: number;
  /**
   * The ERC20 the pool is paired against (lower-case, allow-listed — see
   * lib/launch/numeraires.ts). Omit for the chain's WETH.
   */
  numeraire?: string;
  tokenURI: string; // IPFS image/metadata URI
  description?: string;
  /** Accepts raw URL strings or {platform,url}; normalized internally. */
  socialMediaUrls?: (string | { platform: string; url: string })[];
  /**
   * Where the creator's 40% LP-fee share is paid (the wizard lets the creator
   * pick this). Defaults to the connected signing wallet. The token admin is
   * always the signing wallet regardless.
   */
  creatorRewardWallet?: string;
  /** Optional referral — draws 5% from the platform slice. */
  referrerWallet?: string;
  referralCode?: string;
  /** Optional dev buy (ETH) executed inside the deploy tx. */
  devBuyEth?: number;
  vault?: ClankerVaultInput;
  /**
   * Anti-sniper descending fee. Omit to use DEFAULT_SNIPER_FEES (80% → 5% over
   * 120s). The wizard lets creators tune the decay window + floor within the
   * SDK's valid ranges; buildClankerConfig applies the default when absent.
   */
  sniperFees?: SniperFees;
  /** Display image URL (falls back to tokenURI). */
  imageUrl?: string;
  /**
   * Extra fields forwarded to /api/save-deployment (metadata the wizard tracks:
   * tokenSource, appUrl, category, customSlug, duneQueryIds, imageCID, …). Merged
   * BEFORE the known fields so it can never override protocol/tokenAddress/etc.
   * Security-sensitive identity (twitter/farcaster handles) is derived server-side.
   */
  saveExtras?: Record<string, unknown>;
}

export interface ClankerDeployResult {
  success: boolean;
  tokenAddress?: string;
  txHash?: string;
  error?: string;
  /**
   * True when the coin IS minted on-chain but the DB save ultimately failed
   * (after retries). The caller must NOT let the user launch again (that would
   * deploy a duplicate and burn gas twice) and should surface the address for
   * recovery instead of dead-ending on the form.
   */
  deployedButUnsaved?: boolean;
}

export function useClankerDeployment() {
  const { authenticated, getAccessToken } = usePrivy();
  const { wallets } = useWallets();
  const [deploying, setDeploying] = useState(false);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const deployToken = useCallback(
    async (input: ClankerDeployInput): Promise<ClankerDeployResult> => {
      if (!authenticated || !wallets.length) {
        return { success: false, error: "Please connect your wallet first" };
      }
      if (!PLATFORM_WALLET || !isAddress(PLATFORM_WALLET)) {
        return { success: false, error: "Platform wallet is not configured." };
      }
      if (!MINI_BUYBACK_WALLET || !isAddress(MINI_BUYBACK_WALLET)) {
        return { success: false, error: "Buyback wallet is not configured." };
      }

      setDeploying(true);
      setError(null);
      setTxHash(null);

      try {
        const wallet = wallets[0];
        const provider = await wallet.getEthereumProvider();
        const accounts = (await provider.request({ method: "eth_requestAccounts" })) as string[];
        if (!accounts?.length) throw new Error("No accounts found in wallet");
        const account = accounts[0] as Address;

        // Target chain (defaults to Base). All addresses/RPC come from the registry.
        const chainId = input.chainId ?? BASE_CHAIN_ID;
        const chain = getChain(chainId);
        const numeraire = resolveLaunchNumeraire(chainId, input.numeraire);
        const targetHex = `0x${chainId.toString(16)}`;

        // Ensure the wallet is on the target chain.
        const currentChainId = parseInt(
          (await provider.request({ method: "eth_chainId" })) as string,
          16,
        );
        if (currentChainId !== chainId) {
          try {
            await provider.request({
              method: "wallet_switchEthereumChain",
              params: [{ chainId: targetHex }],
            });
          } catch (switchErr: unknown) {
            if ((switchErr as { code?: number })?.code === 4902) {
              await provider.request({
                method: "wallet_addEthereumChain",
                params: [
                  {
                    chainId: targetHex,
                    chainName: chain.label,
                    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
                    rpcUrls: [chain.rpcUrl],
                    blockExplorerUrls: [chain.explorerTokenUrl("").replace(/\/token\/$/, "")],
                  },
                ],
              });
            } else {
              throw new Error(`Please switch your wallet to ${chain.label} and try again.`);
            }
          }
        }

        const publicClient = createPublicClient({ chain: chain.viemChain, transport: http(chain.rpcUrl) });
        const walletClient = createWalletClient({ account, chain: chain.viemChain, transport: custom(provider) });

        const hasReferral =
          !!input.referrerWallet && /^0x[0-9a-fA-F]{40}$/.test(input.referrerWallet);
        const creatorRewardWallet =
          input.creatorRewardWallet && isAddress(input.creatorRewardWallet)
            ? (input.creatorRewardWallet as Address)
            : account;
        const recipients = buildClankerRewardRecipients({
          platform: PLATFORM_WALLET,
          creator: creatorRewardWallet, // where the creator's 40% is paid
          miniBuyback: MINI_BUYBACK_WALLET,
          ...(hasReferral ? { referrer: input.referrerWallet as Address } : {}),
        });

        // A non-WETH numeraire needs its price so the starting tick can be
        // repriced; the SDK default is calibrated for WETH and would launch the
        // coin mispriced by the numeraire's price ratio (~$0.000013 vs ~$18.6K
        // for MINI, measured on Base). The browser cannot compute it — the TWAP
        // needs archive reads — so the server answers. WETH skips this entirely,
        // so the existing flow makes no extra request.
        let ethPerNumeraireUnit: number | undefined;
        if (numeraire.symbol !== "WETH") {
          // Preflight the numeraire on-chain (decimals still match, not paused,
          // pool initialized) before pricing/deploying. Throws a clear message.
          await assertNumeraireUsable(chainId, numeraire.address);
          const res = await fetch(
            `/api/numeraire-price?chainId=${chainId}&address=${numeraire.address}`,
          );
          if (!res.ok) {
            // Fail closed. Launching at the default tick is the bug, not a fallback.
            throw new Error(
              `Cannot price ${numeraire.symbol} right now, so this launch would be mispriced. Please try again shortly.`,
            );
          }
          const priced = (await res.json()) as { ethPerUnit?: number };
          if (!priced?.ethPerUnit || !(priced.ethPerUnit > 0)) {
            throw new Error(`Cannot price ${numeraire.symbol} right now. Please try again shortly.`);
          }
          ethPerNumeraireUnit = priced.ethPerUnit;
        }

        const config = buildClankerConfig({
          name: input.name,
          symbol: input.symbol,
          chainId,
          tokenURI: input.tokenURI,
          image: input.imageUrl || input.tokenURI, // Clanker wants the image, not metadata JSON
          numeraire: numeraire.address,
          ...(ethPerNumeraireUnit !== undefined ? { ethPerNumeraireUnit } : {}),
          creator: account, // token admin = the signing wallet
          recipients,
          devBuyEth: input.devBuyEth,
          vault: input.vault,
          ...(input.sniperFees ? { sniperFees: input.sniperFees } : {}),
          metadata: {
            description: input.description,
            socialMediaUrls: normalizeSocials(input.socialMediaUrls),
          },
        });

        const result = await deployClankerToken(config, { walletClient, publicClient });
        setTxHash(result.txHash);

        // Persist. Server re-derives protocol/chain from the on-chain artifact and
        // re-verifies the reward recipients — this body is a hint, not trusted.
        const authToken = await getAccessToken();
        const save = async () =>
          fetch("/api/save-deployment", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
            },
            body: JSON.stringify({
              // saveExtras first — known fields below always win.
              ...(input.saveExtras ?? {}),
              chainId,
              protocol: "clanker",
              txHash: result.txHash,
              tokenAddress: result.tokenAddress,
              name: input.name,
              symbol: input.symbol,
              imageUrl: input.imageUrl || input.tokenURI,
              description: input.description ?? null,
              socialMediaUrls: input.socialMediaUrls ?? null,
              poolHook: chain.poolHook,
              locker: chain.clankerLocker,
              // Allow-listed client-side for UX; the server re-verifies this
              // against the same allow-list and 400s anything else.
              pairedToken: numeraire.address,
              // Accurate per-chain fee RATE model (Base dynamic 1–3%, Robinhood static 1%).
              // The pool fee FLAG stays hook-controlled (0x800000) for both — trading
              // derives that from protocol, not feeType (see /api/pool-info, /api/pool-key).
              feeType: chain.feeType,
              feeConfig: chain.feeType === "static" ? FEE_CONFIGS.StaticBasic : FEE_CONFIGS.Dynamic3,
              rewardRecipients: recipients.map((r) => ({
                recipient: r.recipient,
                admin: r.admin,
                bps: r.bps,
              })),
              referralCode: input.referralCode ?? null,
              // Vault/vesting + dev buy — needed so the coin page's Tokenomics tab
              // reflects the on-chain vault (previously dropped → showed no vesting).
              vaultPercentage: input.vault?.percentage ?? null,
              vaultRecipient: input.vault?.recipient ?? null,
              vaultLockupDays: input.vault?.lockupDays ?? null,
              vaultVestingDays: input.vault?.vestingDays ?? null,
              devBuyEthAmount:
                input.devBuyEth && input.devBuyEth > 0
                  ? String(input.devBuyEth)
                  : null,
            }),
          });
        // The deploy already landed on-chain. Retry the save through transient
        // failures (network / 5xx) so the coin still lands in the DB and the UI
        // can route to its page. A 4xx (e.g. a 429 daily-limit) is a real
        // rejection and is NOT retried. The server save is idempotent per
        // (tokenAddress, deployer), so a retry after a partial success resolves
        // cleanly instead of tripping the unique constraint / re-counting.
        let saveResponse: Response;
        try {
          saveResponse = await saveWithRetry(save);
        } catch {
          // Every attempt threw — the network is down but the coin IS minted.
          const msg = `Your coin is LIVE on-chain (${result.tokenAddress}) but we couldn't record it (network error). Do NOT launch again — that would deploy a duplicate. Contact support with tx ${result.txHash} to get it recorded.`;
          setError(msg);
          return {
            success: false,
            deployedButUnsaved: true,
            tokenAddress: result.tokenAddress,
            txHash: result.txHash,
            error: msg,
          };
        }
        if (!saveResponse.ok) {
          // The token IS minted on-chain but we couldn't record it. Do NOT report a
          // clean success — the coin/admin pages and fee cron would never see it.
          // Surface the address so it can be recovered/reconciled, and flag
          // deployedButUnsaved so the UI blocks a duplicate launch.
          const detail = await saveResponse.text().catch(() => "");
          const msg = `Token deployed on-chain (${result.tokenAddress}) but failed to save (${saveResponse.status}). Your coin is live — don't launch again. Please contact support with tx ${result.txHash}. ${detail.slice(0, 160)}`;
          setError(msg);
          return {
            success: false,
            deployedButUnsaved: true,
            tokenAddress: result.tokenAddress,
            txHash: result.txHash,
            error: msg,
          };
        }

        return { success: true, tokenAddress: result.tokenAddress, txHash: result.txHash };
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        setError(msg);
        return { success: false, error: msg };
      } finally {
        setDeploying(false);
      }
    },
    [authenticated, wallets, getAccessToken],
  );

  const clearError = useCallback(() => setError(null), []);

  return { deployToken, deploying, txHash, error, clearError };
}
