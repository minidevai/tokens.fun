"use client";

import { useState } from "react";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import {
  createWalletClient,
  createPublicClient,
  http,
  custom,
  type Hex,
} from "viem";
import { base } from "viem/chains";
import { FiArrowUpRight } from "react-icons/fi";
import {
  SPLIT_DISTRIBUTE_ABI,
  SPLIT_WAREHOUSE_ABI,
  SPLIT_WAREHOUSE_ADDRESS,
  type SplitAsset,
} from "@/lib/payment-routing";

interface SplitInfo {
  splitAddress: string;
  recipients: string[];
  allocations: string[];
  totalAllocation: string;
  distributionIncentive: number;
  assets: SplitAsset[];
  error?: string;
}

/**
 * Withdraw an agent's x402 revenue from its 0xSplits contract. Faithful port of
 * earnkit's tested flow (useWithdraw.executeSplitDistribution): fetch the exact
 * on-chain config + balances from /split-info, then per asset distribute() the
 * split and withdraw() the connected wallet's share from the Warehouse. The
 * config comes from chain, so distribute() can't revert on a mismatch.
 */
export default function WithdrawSplitsButton({
  tokenAddress,
  splitAddress,
}: {
  tokenAddress: string;
  splitAddress: string | null;
}) {
  const { getAccessToken } = usePrivy();
  const { wallets } = useWallets();
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">(
    "idle",
  );
  const [message, setMessage] = useState("");

  const handleWithdraw = async () => {
    setStatus("loading");
    setMessage("");
    try {
      // 1. Exact on-chain split config + distributable balances.
      const authToken = await getAccessToken();
      const res = await fetch(`/api/coin/${tokenAddress}/split-info`, {
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      });
      const info = (await res.json()) as SplitInfo;
      if (!res.ok) throw new Error(info.error || "Failed to read split");

      const assets = (info.assets ?? []).filter(
        (a) => BigInt(a.balance) > BigInt(0),
      );
      if (assets.length === 0) {
        setStatus("done");
        setMessage("Nothing to withdraw — the split has no balance yet.");
        return;
      }

      // 2. Connected wallet → viem client (mirrors useTokenDeployment).
      const wallet = wallets[0];
      if (!wallet) throw new Error("Connect your wallet first");
      const provider = await wallet.getEthereumProvider();
      const [account] = (await provider.request({
        method: "eth_requestAccounts",
      })) as string[];
      const chainHex = (await provider.request({
        method: "eth_chainId",
      })) as string;
      if (parseInt(chainHex, 16) !== 8453) {
        await provider.request({
          method: "wallet_switchEthereumChain",
          params: [{ chainId: "0x2105" }],
        });
      }
      const walletClient = createWalletClient({
        account: account as Hex,
        chain: base,
        transport: custom(provider),
      });
      const publicClient = createPublicClient({
        chain: base,
        transport: http(
          process.env.NEXT_PUBLIC_BASE_RPC_URL || "https://base.publicnode.com",
        ),
      });

      const splitConfig = {
        recipients: info.recipients as `0x${string}`[],
        allocations: info.allocations.map((a) => BigInt(a)),
        totalAllocation: BigInt(info.totalAllocation),
        distributionIncentive: info.distributionIncentive,
      };
      const isRecipient = info.recipients.some(
        (r) => r.toLowerCase() === account.toLowerCase(),
      );

      // 3. Per asset: distribute → withdraw your share (two prompts per asset).
      for (const asset of assets) {
        const token = asset.tokenAddress as `0x${string}`;
        const distHash = await walletClient.writeContract({
          address: info.splitAddress as `0x${string}`,
          abi: SPLIT_DISTRIBUTE_ABI,
          functionName: "distribute",
          args: [splitConfig, token, account as `0x${string}`],
        });
        await publicClient.waitForTransactionReceipt({ hash: distHash });

        if (isRecipient) {
          try {
            const wHash = await walletClient.writeContract({
              address: SPLIT_WAREHOUSE_ADDRESS as `0x${string}`,
              abi: SPLIT_WAREHOUSE_ABI,
              functionName: "withdraw",
              args: [account as `0x${string}`, token],
            });
            await publicClient.waitForTransactionReceipt({ hash: wHash });
          } catch (e) {
            // distribute already succeeded — funds are safe in the Warehouse
            // and claimable later. Don't fail the whole flow.
            console.error("Warehouse withdraw failed (funds claimable):", e);
          }
        }
      }

      setStatus("done");
      setMessage(
        isRecipient
          ? `Withdrew ${assets.length} asset(s) to your wallet.`
          : `Distributed ${assets.length} asset(s) to the Splits Warehouse — claimable from app.splits.org.`,
      );
    } catch (e) {
      setStatus("error");
      setMessage(e instanceof Error ? e.message : "Withdraw failed");
    }
  };

  if (!splitAddress) {
    return (
      <div className="rounded-3xl border border-border bg-background p-6">
        <h2 className="text-lg font-bold text-foreground">Revenue split</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Your agent&apos;s revenue split is being provisioned. Once it&apos;s
          live you&apos;ll be able to withdraw your share here.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-3xl border border-border bg-background p-6">
      <h2 className="text-lg font-bold text-foreground">Revenue split</h2>
      <p className="text-sm text-muted-foreground mt-1">
        Your agent&apos;s x402 revenue is routed through a 0xSplits contract
        (your cut, MINI buyback, platform fee). Distribute the split and withdraw
        your share to your wallet.
      </p>
      <button
        type="button"
        onClick={handleWithdraw}
        disabled={status === "loading"}
        className="mt-4 w-full inline-flex items-center justify-center gap-2 py-3 bg-primary text-primary-foreground rounded-full font-semibold disabled:opacity-50 hover:bg-primary-hover transition-colors cursor-pointer"
      >
        {status === "loading" ? "Withdrawing…" : "Withdraw from splits"}
      </button>
      {message && (
        <p
          className={`text-xs mt-2 text-center ${
            status === "error" ? "text-red-500" : "text-muted-foreground"
          }`}
        >
          {message}
        </p>
      )}
      <a
        href={`https://app.splits.org/accounts/${splitAddress}/?chainId=8453`}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-3 text-xs text-primary inline-flex items-center justify-center gap-1 w-full"
      >
        View on Splits <FiArrowUpRight />
      </a>
    </div>
  );
}
