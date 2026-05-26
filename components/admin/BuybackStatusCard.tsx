"use client";

import { useEffect, useState } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { LuExternalLink, LuFlame, LuRefreshCw } from "react-icons/lu";
import AdminCard from "./AdminCard";

interface BuybackStatus {
  configured: boolean;
  live?: boolean;
  buybackWalletAddress?: string | null;
  buybackPercent?: number | null;
  buybackConfigId?: string | null;
  error?: string;
  config?: {
    id: string;
    status: string;
    walletAddress: string;
    tokenAddress: string;
    tokenSymbol: string;
    thresholdUsd: number;
    burnMode: string;
    lastCheckedAt: string | null;
    lastTriggeredAt: string | null;
    lastActivationError?: string | null;
    lastActivationAttemptAt?: string | null;
    activationAttempts?: number;
    pendingTokenAddress?: string | null;
    swapVenue?: string;
  };
  balance?: {
    totalUsd: number;
    assets: { symbol: string; amountHuman: string; usdValue: number; source: string }[];
  };
  burns?: {
    totalBurnedRaw: string;
    totalBurnedUsd: number;
    completedCount: number;
  };
  executions?: {
    id: string;
    status: string;
    tokensOutAmount: string | null;
    tokensOutUsd: number | null;
    burnHash: string | null;
    completedAt: string | null;
    lastError: string | null;
  }[];
}

interface BuybackStatusCardProps {
  tokenAddress: string;
  tokenSymbol: string;
}

function shortAddr(addr: string | null | undefined): string {
  if (!addr) return "—";
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

function formatHuman(amountRaw: string | null, decimals = 18): string {
  if (!amountRaw) return "0";
  try {
    const n = Number(BigInt(amountRaw)) / 10 ** decimals;
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(2)}k`;
    return n.toFixed(4);
  } catch {
    return "0";
  }
}

export default function BuybackStatusCard({
  tokenAddress,
  tokenSymbol,
}: BuybackStatusCardProps) {
  const { getAccessToken, authenticated } = usePrivy();
  const [status, setStatus] = useState<BuybackStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [retryMessage, setRetryMessage] = useState<string | null>(null);

  const fetchStatus = async () => {
    if (!authenticated) return;
    setLoading(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(`/api/coin/${tokenAddress}/buyback-status`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      const data = (await res.json()) as BuybackStatus;
      setStatus(data);
    } catch (err) {
      console.error("[BuybackStatusCard] fetch failed", err);
    } finally {
      setLoading(false);
    }
  };

  const retryActivation = async () => {
    if (!status?.config?.id) return;
    setRetrying(true);
    setRetryMessage(null);
    try {
      const token = await getAccessToken();
      const res = await fetch("/api/retry-token-buyback-activation", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ configId: status.config.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setRetryMessage(
          `Retry failed: ${data?.error ?? `HTTP ${res.status}`}`,
        );
      } else {
        setRetryMessage("Retry submitted — refreshing status…");
      }
    } catch (err) {
      setRetryMessage(
        `Retry failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      setRetrying(false);
      await fetchStatus();
    }
  };

  useEffect(() => {
    fetchStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tokenAddress, authenticated]);

  if (!authenticated) {
    return (
      <AdminCard title="Buyback & Burn">
        <p className="text-sm text-muted-foreground py-2">
          Connect your wallet to view buyback wallet status.
        </p>
      </AdminCard>
    );
  }

  if (loading && !status) {
    return (
      <AdminCard title="Buyback & Burn">
        <p className="text-sm text-muted-foreground py-2">Loading…</p>
      </AdminCard>
    );
  }

  if (!status || !status.configured) {
    return (
      <AdminCard title="Buyback & Burn">
        <p className="text-sm text-muted-foreground py-2">
          This token was deployed before per-token buyback was available. It
          uses the legacy shared buyback wallet.
          {status?.buybackWalletAddress && (
            <>
              {" "}
              Wallet:{" "}
              <a
                href={`https://basescan.org/address/${status.buybackWalletAddress}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary hover:underline"
              >
                {shortAddr(status.buybackWalletAddress)}
              </a>
            </>
          )}
        </p>
      </AdminCard>
    );
  }

  const wallet = status.config?.walletAddress ?? status.buybackWalletAddress ?? "";
  const pct = status.buybackPercent ?? 10;
  const statusLabel = status.config?.status ?? "—";
  const statusColor =
    statusLabel === "ACTIVE"
      ? "text-emerald-600"
      : statusLabel === "PROVISIONING"
        ? "text-amber-600"
        : "text-muted-foreground";
  const last = status.executions?.find((e) => e.status === "COMPLETED");

  return (
    <AdminCard title="Buyback & Burn">
      <div className="flex items-start justify-between mb-3">
        <p className="text-sm text-muted-foreground">
          <strong className="text-foreground">{pct}%</strong> of LP fees are
          routed to a dedicated wallet that auto-buys{" "}
          <strong className="text-foreground">{tokenSymbol}</strong> and burns
          it. Immutable at the contract level.
        </p>
        <button
          onClick={fetchStatus}
          disabled={loading}
          className="ml-3 p-2 rounded-full bg-gray-100 hover:bg-gray-200 disabled:opacity-50"
          title="Refresh"
        >
          <LuRefreshCw className={loading ? "animate-spin" : ""} size={14} />
        </button>
      </div>

      <div className="bg-gray-100 rounded-xl p-4 text-sm space-y-2">
        <div className="flex justify-between">
          <span className="text-muted-foreground">Status</span>
          <span className={`font-bold ${statusColor}`}>{statusLabel}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">Buyback wallet</span>
          <a
            href={`https://basescan.org/address/${wallet}`}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-primary hover:underline inline-flex items-center gap-1"
          >
            {shortAddr(wallet)} <LuExternalLink size={12} />
          </a>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">Pending balance</span>
          <span className="font-medium">
            ${status.balance?.totalUsd.toFixed(2) ?? "0.00"}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">Burn threshold</span>
          <span className="font-medium">
            ${status.config?.thresholdUsd.toFixed(2) ?? "10.00"}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">Total burned</span>
          <span className="font-medium inline-flex items-center gap-1">
            <LuFlame size={12} className="text-orange-500" />
            {formatHuman(status.burns?.totalBurnedRaw ?? null)} {tokenSymbol}
            {status.burns && status.burns.totalBurnedUsd > 0 && (
              <span className="text-muted-foreground ml-1">
                (${status.burns.totalBurnedUsd.toFixed(2)})
              </span>
            )}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">Completed burns</span>
          <span className="font-medium">{status.burns?.completedCount ?? 0}</span>
        </div>
      </div>

      {/* Activation telemetry — surfaces stuck PROVISIONING configs + retry */}
      {statusLabel === "PROVISIONING" && (
        <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs space-y-2">
          <p className="font-semibold text-amber-800">
            ⚠ Activation pending
          </p>
          <p className="text-amber-700 leading-relaxed">
            The buyback wallet was provisioned and is set as a Doppler
            beneficiary on-chain, but Phase 2 (policy attach) has not yet
            completed. Fees will land in the wallet but cannot be processed
            until this is resolved. The worker retries automatically; you can
            also retry manually below.
          </p>
          {status.config?.lastActivationError && (
            <p className="text-amber-700 break-all">
              <span className="font-semibold">Last error:</span>{" "}
              <code className="text-[10px]">
                {status.config.lastActivationError}
              </code>
            </p>
          )}
          {typeof status.config?.activationAttempts === "number" && (
            <p className="text-amber-700">
              Auto-retry attempts so far:{" "}
              <span className="font-medium">
                {status.config.activationAttempts}
              </span>
            </p>
          )}
          <button
            onClick={retryActivation}
            disabled={retrying}
            className="mt-1 px-3 py-1.5 bg-amber-700 text-white text-xs font-medium rounded-full hover:bg-amber-800 disabled:opacity-50 transition-colors"
          >
            {retrying ? "Retrying…" : "Retry activation now"}
          </button>
          {retryMessage && (
            <p className="text-amber-700 mt-1">{retryMessage}</p>
          )}
        </div>
      )}

      {last?.burnHash && (
        <a
          href={`https://basescan.org/tx/${last.burnHash}`}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 w-full bg-primary text-white font-medium py-2.5 rounded-full hover:bg-green-700 flex items-center justify-center gap-2 transition-colors text-sm"
        >
          <LuFlame size={14} /> View last burn on Basescan
        </a>
      )}

      {status.live === false && status.error && (
        <p className="text-xs text-amber-600 mt-2">
          Live status unavailable: {status.error}
        </p>
      )}
    </AdminCard>
  );
}
