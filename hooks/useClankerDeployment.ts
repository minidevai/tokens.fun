"use client";

/**
 * Arbitrum/Clanker deploy hook — the additive counterpart to useTokenDeployment
 * (which stays Base/Doppler, untouched). Used when the global toggle is Arbitrum.
 *
 * Routes entirely through verified modules:
 *   buildArbitrumLaunchConfig (40/50/10 all-WETH) → getLaunchProvider(42161)
 *   → ClankerProvider.deploy (wraps clanker.deploy, proven on mainnet).
 */
import { useCallback, useState } from "react";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import {
  createWalletClient,
  createPublicClient,
  http,
  custom,
  type Address,
} from "viem";
import { arbitrum } from "viem/chains";
import { getChainConfig } from "@/lib/chains/registry";
import { getLaunchProvider } from "@/lib/launch/registry";
import { buildArbitrumLaunchConfig } from "@/lib/launch/buildConfig";
import type { LaunchVesting } from "@/lib/launch/types";

const ARBITRUM_CHAIN_ID = 42161;

export interface ClankerDeployInput {
  name: string;
  symbol: string;
  tokenURI: string; // IPFS image/metadata
  platformWallet: Address;
  buybackWallet?: Address;
  description?: string;
  socialMediaUrls?: { platform: string; url: string }[];
  devBuyEth?: number;
  vesting?: LaunchVesting;
}

export interface ClankerDeployResult {
  success: boolean;
  tokenAddress?: string;
  txHash?: string;
  error?: string;
}

export function useClankerDeployment() {
  const { getAccessToken } = usePrivy();
  const { wallets } = useWallets();
  const [deploying, setDeploying] = useState(false);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const deployToken = useCallback(
    async (input: ClankerDeployInput): Promise<ClankerDeployResult> => {
      setDeploying(true);
      setError(null);
      setTxHash(null);
      try {
        const wallet = wallets[0];
        if (!wallet) throw new Error("Connect a wallet to deploy.");

        const provider = await wallet.getEthereumProvider();
        const accounts = (await provider.request({
          method: "eth_requestAccounts",
        })) as string[];
        if (!accounts?.length) throw new Error("No accounts found in wallet.");
        const account = accounts[0] as Address;

        // Ensure the wallet is on Arbitrum (params from the chain registry).
        const cfg = getChainConfig(ARBITRUM_CHAIN_ID);
        const current = parseInt(
          (await provider.request({ method: "eth_chainId" })) as string,
          16,
        );
        if (current !== ARBITRUM_CHAIN_ID) {
          try {
            await provider.request({
              method: "wallet_switchEthereumChain",
              params: [{ chainId: cfg.chainIdHex }],
            });
          } catch (switchErr: unknown) {
            if ((switchErr as { code?: number })?.code === 4902) {
              await provider.request({
                method: "wallet_addEthereumChain",
                params: [
                  {
                    chainId: cfg.chainIdHex,
                    chainName: cfg.displayName,
                    nativeCurrency: cfg.nativeCurrency,
                    rpcUrls: cfg.rpcUrls,
                    blockExplorerUrls: [cfg.blockExplorer.url],
                  },
                ],
              });
            } else {
              throw new Error(`Switch your wallet to ${cfg.displayName} and try again.`);
            }
          }
        }

        const rpcUrl = process.env.NEXT_PUBLIC_ARBITRUM_RPC_URL || cfg.rpcUrls[0];
        const publicClient = createPublicClient({
          chain: arbitrum,
          transport: http(rpcUrl),
        });
        const walletClient = createWalletClient({
          account,
          chain: arbitrum,
          transport: custom(provider),
        });

        const normalized = buildArbitrumLaunchConfig({
          name: input.name,
          symbol: input.symbol,
          tokenURI: input.tokenURI,
          creatorAddress: account, // creator = the connected wallet
          platformWallet: input.platformWallet,
          buybackWallet: input.buybackWallet,
          description: input.description,
          socialMediaUrls: input.socialMediaUrls,
          devBuyEth: input.devBuyEth,
          vesting: input.vesting,
        });

        const launch = getLaunchProvider(ARBITRUM_CHAIN_ID);
        const result = await launch.deploy(normalized, {
          publicClient: publicClient as unknown,
          walletClient: walletClient as unknown,
        });
        setTxHash(result.txHash);

        // Persist. The server re-verifies on-chain (chain/protocol derived there,
        // never trusted from this body). Base path posts the same endpoint.
        const authToken = await getAccessToken();
        await fetch("/api/save-deployment", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          },
          body: JSON.stringify({
            chainId: ARBITRUM_CHAIN_ID,
            protocol: "clanker",
            txHash: result.txHash,
            tokenAddress: result.tokenAddress,
            name: input.name,
            symbol: input.symbol,
            imageUrl: input.tokenURI,
            description: input.description ?? null,
            socialMediaUrls: input.socialMediaUrls ?? null,
          }),
        });

        return { success: true, tokenAddress: result.tokenAddress, txHash: result.txHash };
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        setError(msg);
        return { success: false, error: msg };
      } finally {
        setDeploying(false);
      }
    },
    [wallets, getAccessToken],
  );

  return { deployToken, deploying, txHash, error };
}
