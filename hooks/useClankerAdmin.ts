"use client";

/**
 * Clanker admin hook — read each reward recipient's claimable WETH and let a
 * connected wallet trigger a (permissionless) claim. The fee cron already claims
 * to recipients automatically, so this is mostly for visibility + a manual pull.
 */
import { useCallback, useEffect, useState } from "react";
import { useWallets } from "@privy-io/react-auth";
import { createPublicClient, createWalletClient, http, custom, getAddress, type Address } from "viem";
import { base } from "viem/chains";
import { availableClankerRewards, claimClankerRewards } from "@/lib/launch/clankerFees";

export interface ClankerRecipientRow {
  recipient: Address;
  bps: number;
  claimableWei: bigint;
}

function publicClient() {
  const rpc = process.env.NEXT_PUBLIC_BASE_RPC_URL || "https://base.publicnode.com";
  return createPublicClient({ chain: base, transport: http(rpc) });
}

export function useClankerAdmin(
  tokenAddress: string | undefined,
  rewardRecipients: { recipient: string; bps: number }[] | undefined,
) {
  const { wallets } = useWallets();
  const [rows, setRows] = useState<ClankerRecipientRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [claiming, setClaiming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!tokenAddress || !rewardRecipients?.length) {
      setRows([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const pc = publicClient();
      const distinct = Array.from(
        new Map(
          rewardRecipients
            .filter((r) => r.recipient)
            .map((r) => [r.recipient.toLowerCase(), r]),
        ).values(),
      );
      const out = await Promise.all(
        distinct.map(async (r) => {
          const claimableWei = await availableClankerRewards(
            { publicClient: pc },
            getAddress(tokenAddress),
            getAddress(r.recipient),
          );
          return { recipient: getAddress(r.recipient), bps: r.bps, claimableWei };
        }),
      );
      setRows(out);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [tokenAddress, rewardRecipients]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const claim = useCallback(
    async (recipient: Address) => {
      if (!tokenAddress) return;
      const wallet = wallets[0];
      if (!wallet) {
        setError("Connect a wallet to claim.");
        return;
      }
      setClaiming(recipient);
      setError(null);
      try {
        const provider = await wallet.getEthereumProvider();
        const accounts = (await provider.request({ method: "eth_requestAccounts" })) as string[];
        const account = accounts?.[0] as Address;
        const pc = publicClient();
        const walletClient = createWalletClient({ account, chain: base, transport: custom(provider) });
        const txHash = await claimClankerRewards(
          { walletClient, publicClient: pc },
          getAddress(tokenAddress),
          recipient,
        );
        await pc.waitForTransactionReceipt({ hash: txHash, timeout: 60_000 });
        await refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setClaiming(null);
      }
    },
    [tokenAddress, wallets, refresh],
  );

  return { rows, loading, claiming, error, refresh, claim };
}
