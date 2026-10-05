"use client";

import { useState } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { IoCopyOutline } from "react-icons/io5";
import { LuSend, LuWallet, LuExternalLink } from "react-icons/lu";
import { SiFarcaster } from "react-icons/si";
import { BsTwitterX } from "react-icons/bs";
import { FiGlobe } from "react-icons/fi";
import { ethers } from "ethers";
import AdminCard from "@/components/admin/AdminCard";
import BuybackStatusCard from "@/components/admin/BuybackStatusCard";
import { formatNumeraireFeeAmount } from "@/lib/launch/numeraireCopy";
import { useDopplerAdmin } from "@/hooks/useDopplerAdmin";
import { useClankerAdmin } from "@/hooks/useClankerAdmin";
import ClankerAdminPanel from "@/components/admin/ClankerAdminPanel";
import ChainBadge from "@/components/ChainBadge";
import { getChain } from "@/lib/chains/registry";
import { clankerRewardRoleLabel } from "@/lib/launch/clankerRewards";
import ClankerRewardManager from "@/components/admin/ClankerRewardManager";
import ClankerVaultCard from "@/components/admin/ClankerVaultCard";

interface TokenData {
  name: string;
  symbol: string;
  imageUrl?: string;
  creatorHandle?: string;
  creatorAvatar?: string;
  websiteUrl?: string;
  twitterUrl?: string;
  farcasterUrl?: string;
  telegramUrl?: string;
  isOurToken?: boolean;
  tokenAdmin?: string;
  deployerAddress?: string;
  poolId?: string;
  poolHook?: string;
  locker?: string;
  feeType?: string;
  txHash?: string;
  description?: string;
  rewardRecipients?: { recipient: string; admin: string; bps: number }[];
  protocol?: string;
  chainId?: number;
  /** deployed_tokens.paired_token — the coin's numeraire (fees accrue in it). */
  pairedToken?: string;
  /** deployed_tokens.source (e.g. "earnkit", "api", "minidev") — drives reward-slot labels. */
  source?: string;
}

interface AdminPageClientProps {
  tokenAddress: string;
  tokenData: TokenData;
}

function formatAddress(address: string): string {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function formatTokenAmount(amount: bigint, decimals: number): string {
  const formatted = ethers.utils.formatUnits(amount, decimals);
  const num = parseFloat(formatted);
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(2)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(2)}k`;
  return num.toFixed(4);
}

function copyToClipboard(text: string) {
  navigator.clipboard.writeText(text);
}

/**
 * Revenue USD is null when the pool's numeraire has no usable price (e.g. a MINI
 * TWAP that fails closed). Rendering that as "$0.00" would read as "this coin
 * earned nothing" rather than "we could not price it" — a materially different
 * claim on a money surface.
 */
function formatUsd(v: number | null | undefined) {
  return typeof v === "number" ? `$${v.toFixed(2)}` : "—";
}

function resolveAvatar(tokenData: TokenData, tokenAddress: string) {
  // Priority: Farcaster -> Twitter -> Database Avatar -> Dicebear Fallback
  let rawAvatar = tokenData.farcasterUrl
    ? tokenData.creatorAvatar // Assume creatorAvatar holds the social pfp
    : tokenData.creatorAvatar ||
      `https://api.dicebear.com/9.x/avataaars/svg?seed=${tokenData.creatorHandle || tokenAddress}`;

  // Fix blurry Twitter images if applicable
  if (rawAvatar?.includes("twimg.com")) {
    return rawAvatar.replace("_normal.", "_400x400.");
  }

  return rawAvatar;
}

export default function AdminPageClient({
  tokenAddress,
  tokenData,
}: AdminPageClientProps) {
  const { login } = usePrivy();

  // Pass isOurToken and locker to use correct contracts
  const {
    isConnected,
    walletAddress,
    rewardInfo,
    vaultInfo,
    totalClaimableFees,
    hasPendingFees,
    revenue,
    tokenBalance,
    tokenSymbol,
    tokenDecimals,
    loading,
    txPending,
    txHash,
    txError,
    claimAllFees,
    updateRewardRecipient,
    claimVaultTokens,
    isRewardAdmin,
    isVaultAdmin,
  } = useDopplerAdmin(
    tokenAddress,
    tokenData.poolId,
    tokenData.rewardRecipients,
    tokenData.poolHook,
    tokenData.locker,
    tokenData.feeType,
    tokenData.protocol !== "clanker", // enabled=false for Clanker (uses ClankerAdminPanel)
  );

  // Clanker tokens use the Clanker admin cards (claim fees, reward management,
  // vault); the Doppler management cards don't apply. One shared hook feeds all
  // Clanker cards so they read a single source of truth.
  const isClanker = tokenData.protocol === "clanker";
  const clanker = useClankerAdmin(
    tokenAddress,
    isClanker,
    tokenData.chainId ?? 8453,
    tokenData.pairedToken,
  );

  // Local state for form inputs
  const [selectedRecipientIndices, setSelectedRecipientIndices] = useState<
    number[]
  >([]);
  const [newRecipientAddress, setNewRecipientAddress] = useState("");
  const [selectedFeeToken] = useState<"token" | "weth">("weth");
  const [checkingRevenue, setCheckingRevenue] = useState(false);
  const [revenueData, setRevenueData] = useState<{
    collectedSource: string;
    // The snapshot has always shipped what the non-token side actually IS and
    // how wide it is (revenue-snapshot.ts:217). This card ignored both and
    // rendered `raw / 1e18` under a hardcoded "WETH" label, which is only right
    // while every numeraire happens to be 18 decimals. USDG is 6.
    prices?: {
      numeraire?: {
        symbol: string | null;
        decimals: number | null;
        priceUnavailable?: boolean;
      } | null;
    } | null;
    collected: {
      tokenFeesRaw: string;
      wethFeesRaw: string;
      // null when the pool's numeraire has no usable price — a MINI pool with a
      // stale/unavailable TWAP reports "price unavailable", never a fake $0.
      revenueUsd: number | null;
      collectCount: number;
      lastCollectedAt: string | null;
      lastFetchedAt: string | null;
    };
    pending: {
      tokenFeesRaw: string;
      wethFeesRaw: string;
      revenueUsd: number | null;
      contractAddress: string | null;
    };
    total: {
      tokenFeesRaw: string;
      wethFeesRaw: string;
      revenueUsd: number | null;
    };
  } | null>(null);
  const [revenueError, setRevenueError] = useState<string | null>(null);

  // What the fee side of this pool actually is. Falls back to the label only —
  // never to a decimals guess, because a wrong width prints a wrong number.
  const numeraireSymbol = revenueData?.prices?.numeraire?.symbol ?? "WETH";
  const numeraireDecimals = revenueData?.prices?.numeraire?.decimals ?? null;

  const shortAddress = formatAddress(tokenAddress);
  const { name, symbol, imageUrl } = tokenData;

  // Toggle selection for reward recipient
  const toggleRecipientSelection = (index: number) => {
    setSelectedRecipientIndices((prev) =>
      prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index],
    );
  };

  // Handle update recipients
  const handleUpdateRecipients = async () => {
    if (selectedRecipientIndices.length === 0 || !newRecipientAddress) return;

    for (const index of selectedRecipientIndices) {
      await updateRewardRecipient(index, newRecipientAddress);
    }
    setSelectedRecipientIndices([]);
    setNewRecipientAddress("");
  };

  // Check if user can claim (is a reward recipient) - kept for UI display purposes
  const isRecipient = rewardInfo.some(
    (r) => r.recipient.toLowerCase() === walletAddress?.toLowerCase(),
  );

  const handleCheckRevenue = async () => {
    setCheckingRevenue(true);
    setRevenueError(null);
    try {
      const res = await fetch(`/api/revenue?contractAddress=${tokenAddress}`);
      const data = await res.json();
      if (!res.ok) {
        setRevenueError(data.error || "Failed to fetch revenue");
        setRevenueData(null);
        return;
      }
      setRevenueData(data);
    } catch {
      setRevenueError("Network error");
      setRevenueData(null);
    } finally {
      setCheckingRevenue(false);
    }
  };

  return (
    <div className="relative w-full max-w-[1600px] mx-auto">
      {/* This page is open to anyone — it shows only public on-chain data.
          There is no ownership wall. Claiming fees is permissionless, and every
          write is gated on-chain by the position/vault admin, so the connected
          wallet may or may not be the creator. Each card adapts to the wallet's
          role (isRewardAdmin / isVaultAdmin); the header badge reflects it. */}

      <div className="flex flex-col md:grid md:grid-cols-3 gap-6 p-5 w-full items-stretch">
        {/* --- COLUMN 1 --- */}
        <div className="flex flex-col w-full h-full">
          {/* Card 1: Token Info Header */}
          <div className={`relative ${!isConnected ? "" : ""}`}>
            <AdminCard>
              {/* User Header */}
              <div className="flex justify-between items-center mb-2">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-full bg-purple-200 overflow-hidden border border-border/90">
                    <img
                      src={resolveAvatar(tokenData, tokenAddress)}
                      alt="avatar"
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src =
                          `https://api.dicebear.com/9.x/avataaars/svg?seed=${tokenAddress}`;
                      }}
                    />
                  </div>
                  <div className="text-sm font-medium text-muted-foreground">
                    {tokenData.creatorHandle
                      ? `@${tokenData.creatorHandle}`
                      : formatAddress(tokenData.deployerAddress || "")}
                  </div>
                </div>

                <span className="text-xs font-medium px-3 py-1 bg-info-50 text-info rounded-full border border-info-100">
                  {isRewardAdmin(0) || isVaultAdmin() ? "Admin" : "Connected"}
                </span>
              </div>

              {/* Token Branding */}
              <div className="flex items-start gap-4">
                <div className="w-20 h-20 bg-background rounded-3xl flex items-center justify-center text-foreground font-bold text-2xl overflow-hidden shrink-0">
                  {imageUrl ? (
                    <img
                      src={imageUrl}
                      alt={name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span>{symbol ? symbol[0] : "?"}</span>
                  )}
                </div>
                <div>
                  <h1 className="font-title font-bold text-3xl text-foreground">
                    {name}
                  </h1>
                  <span className="text-muted-foreground font-medium text-lg">
                    ${symbol}
                  </span>
                </div>
              </div>

              {/* Social Buttons - only show if links exist */}
              <div className="flex gap-3 mt-2">
                {/* BaseScan - always show */}
                <a
                  href={getChain(tokenData.chainId ?? 8453).explorerTokenUrl(tokenAddress)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-10 h-10 flex items-center justify-center rounded-2xl border border-border hover:border-border-hover text-muted-foreground"
                  title="View on BaseScan"
                >
                  <FiGlobe size={20} />
                </a>
                {/* Website - only show if link exists */}
                {tokenData.websiteUrl && (
                  <a
                    href={tokenData.websiteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-10 h-10 flex items-center justify-center rounded-2xl border border-border hover:border-border-hover text-muted-foreground"
                    title="Website"
                  >
                    <LuExternalLink size={20} />
                  </a>
                )}
                {/* Twitter - only show if link exists */}
                {tokenData.twitterUrl && (
                  <a
                    href={tokenData.twitterUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-10 h-10 flex items-center justify-center rounded-2xl border border-border hover:border-border-hover text-muted-foreground"
                    title="Twitter/X"
                  >
                    <BsTwitterX size={20} />
                  </a>
                )}
                {/* Farcaster - only show if link exists */}
                {tokenData.farcasterUrl && (
                  <a
                    href={tokenData.farcasterUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-10 h-10 flex items-center justify-center rounded-2xl border border-border hover:border-border-hover text-muted-foreground"
                    title="Farcaster"
                  >
                    <SiFarcaster size={20} />
                  </a>
                )}
              </div>
            </AdminCard>
          </div>

          {/* Card 2: Contract / Base Info */}
          <AdminCard className="!p-4 !rounded-[1.5rem]">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1 font-bold">
                  <ChainBadge chainId={tokenData.chainId ?? 8453} withLabel size={20} />
                </div>

                {/* Address Pill */}
                <div className="flex items-center gap-2 bg-gray-100 px-3 py-1 rounded text-[12.5px] text-muted-foreground border border-border">
                  <span>{shortAddress}</span>
                  <IoCopyOutline
                    className="cursor-pointer hover:text-black"
                    onClick={() => copyToClipboard(tokenAddress)}
                  />
                </div>

                {/* V4 Badge */}
                <span className="px-2 py-1 bg-gray-100 rounded text-xs font-bold text-muted-foreground border border-border">
                  V4
                </span>
              </div>
            </div>
          </AdminCard>

          {/* Card 3: Claim Rewards (Clanker tokens use the Clanker fee panel) */}
          {isClanker ? (
            <AdminCard fillSpace={true} className="!mb-0 relative">
              <ClankerAdminPanel clanker={clanker} />
            </AdminCard>
          ) : (
          <AdminCard fillSpace={true} className="!mb-0 relative">
            <div className="flex-1 flex flex-col justify-center items-center gap-4">
              <h2 className="font-title font-bold text-2xl text-foreground">
                Claim Rewards
              </h2>

              {!isConnected ? (
                <div className="text-center py-4">
                  <p className="text-sm text-muted-foreground mb-4">
                    Connect your wallet to claim fees for all recipients.
                  </p>
                </div>
              ) : loading ? (
                <div className="text-muted-foreground">Loading...</div>
              ) : (
                <div className="w-full">
                  {/* Info banner */}
                  <div className="bg-primary/5 border border-primary/20 rounded-lg p-3 mb-4">
                    <p className="text-xs text-foreground-muted">
                      {hasPendingFees
                        ? "Fees available to collect"
                        : "No pending fees"}
                    </p>
                    {revenue && (
                      <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                        <div>
                          <p className="text-[10px] text-foreground-muted">
                            Pending
                          </p>
                          <p className="text-sm font-semibold text-foreground">
                            {formatUsd(revenue.pendingUsd)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] text-foreground-muted">
                            Collected
                          </p>
                          <p className="text-sm font-semibold text-foreground">
                            {formatUsd(revenue.collectedUsd)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] text-foreground-muted">
                            Total
                          </p>
                          <p className="text-sm font-semibold text-foreground">
                            {formatUsd(revenue.totalUsd)}
                          </p>
                        </div>
                      </div>
                    )}
                    <p className="text-[10px] text-foreground-muted mt-2">
                      Collecting harvests fees for all beneficiaries on-chain;
                      each receives their share (WETH + token) directly to their
                      wallet.
                    </p>
                  </div>

                  {/* Show recipients that will receive fees */}
                  {totalClaimableFees.perRecipient.length > 0 && (
                    <div className="text-xs text-muted-foreground mb-4 bg-gray-50 rounded-lg p-3">
                      <span className="font-medium">
                        Recipients ({totalClaimableFees.perRecipient.length}):
                      </span>
                      <div className="mt-1 space-y-1">
                        {totalClaimableFees.perRecipient.map((r, i) => (
                          <div key={i} className="flex justify-between">
                            <span>{formatAddress(r.recipient)}</span>
                            <span>
                              {selectedFeeToken === "weth"
                                ? `${formatTokenAmount(r.wethFees, 18)} WETH`
                                : `${formatTokenAmount(r.tokenFees, tokenDecimals)} ${tokenSymbol}`}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Connected wallet info */}
                  <div className="text-xs text-muted-foreground mb-4">
                    Connected: {formatAddress(walletAddress || "")}
                    {isRecipient && (
                      <span className="ml-2 text-green-600">
                        (You are a recipient)
                      </span>
                    )}
                  </div>

                  <button
                    onClick={() => claimAllFees(selectedFeeToken)}
                    disabled={txPending || !hasPendingFees}
                    className="w-full px-6 py-3 bg-primary text-white font-semibold rounded-full text-sm hover:bg-green-700 transition-colors disabled:bg-gray-300 disabled:text-muted-foreground disabled:cursor-not-allowed"
                  >
                    {txPending
                      ? "Collecting..."
                      : hasPendingFees
                        ? "Collect Fees"
                        : "No fees to collect"}
                  </button>

                  {/*
                  {tokenData.poolId && (
                    <button
                      onClick={handleCheckRevenue}
                      disabled={checkingRevenue}
                      className="w-full px-6 py-3 mt-2 border border-gray-300 text-muted-foreground font-semibold rounded-full text-sm hover:border-border-hover hover:bg-gray-50 transition-colors disabled:bg-gray-100 disabled:text-gray-400 disabled:cursor-not-allowed"
                    >
                      {checkingRevenue ? "Checking..." : "Check Revenue"}
                    </button>
                  )}

                  {revenueError && (
                    <p className="mt-2 text-xs text-red-500 text-center">
                      {revenueError}
                    </p>
                  )}

                  {revenueData && (
                    <div className="mt-3 bg-gray-100 rounded-xl p-4 text-sm">
                      <div className="flex justify-between items-center mb-3">
                        <span className="text-muted-foreground">Total Revenue</span>
                        <span className="font-bold text-foreground">
                          {formatUsd(revenueData.total.revenueUsd)}
                        </span>
                      </div>

                      <div className="space-y-3">
                        <div className="bg-white rounded-lg p-3 border border-border">
                          <div className="flex justify-between mb-2">
                            <span className="text-muted-foreground">Collected</span>
                            <span className="font-medium">
                              {formatUsd(revenueData.collected.revenueUsd)}
                            </span>
                          </div>
                          <div className="flex justify-between text-xs text-muted-foreground">
                            <span>{tokenSymbol}</span>
                            <span>
                              {formatNumeraireFeeAmount(revenueData.collected.tokenFeesRaw, 18, 4)}
                            </span>
                          </div>
                          <div className="flex justify-between text-xs text-muted-foreground mt-1">
                            <span>{numeraireSymbol}</span>
                            <span>
                              {formatNumeraireFeeAmount(
                                revenueData.collected.wethFeesRaw,
                                numeraireDecimals,
                              )}
                            </span>
                          </div>
                        </div>

                        <div className="bg-white rounded-lg p-3 border border-border">
                          <div className="flex justify-between mb-2">
                            <span className="text-muted-foreground">Pending</span>
                            <span className="font-medium">
                              {formatUsd(revenueData.pending.revenueUsd)}
                            </span>
                          </div>
                          <div className="flex justify-between text-xs text-muted-foreground">
                            <span>{tokenSymbol}</span>
                            <span>
                              {formatNumeraireFeeAmount(revenueData.pending.tokenFeesRaw, 18, 4)}
                            </span>
                          </div>
                          <div className="flex justify-between text-xs text-muted-foreground mt-1">
                            <span>{numeraireSymbol}</span>
                            <span>
                              {formatNumeraireFeeAmount(
                                revenueData.pending.wethFeesRaw,
                                numeraireDecimals,
                              )}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="mt-3 pt-3 border-t border-border text-xs text-muted-foreground space-y-1">
                        <p>
                          Collections indexed: {revenueData.collected.collectCount}
                        </p>
                        {revenueData.collected.lastCollectedAt && (
                          <p>
                            Last collected:{" "}
                            {new Date(revenueData.collected.lastCollectedAt).toLocaleString()}
                          </p>
                        )}
                        {revenueData.collected.lastFetchedAt && (
                          <p>
                            Last refreshed:{" "}
                            {new Date(revenueData.collected.lastFetchedAt).toLocaleString()}
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                  */}

                  {txHash && (
                    <div className="mt-3 p-3 bg-green-50 border border-green-200 rounded-lg">
                      <p className="text-xs text-green-700 font-medium mb-1">
                        Transaction Submitted!
                      </p>
                      <div className="flex items-center gap-2 bg-white p-2 rounded border border-green-100">
                        <code className="text-xs text-muted-foreground flex-1 truncate">
                          {txHash}
                        </code>
                        <button
                          onClick={() => {
                            copyToClipboard(txHash);
                          }}
                          className="p-1 hover:bg-gray-100 rounded"
                          title="Copy transaction hash"
                        >
                          <IoCopyOutline
                            size={14}
                            className="text-muted-foreground"
                          />
                        </button>
                      </div>
                      <a
                        href={getChain(tokenData.chainId ?? 8453).explorerTxUrl(txHash)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-2 text-xs text-primary flex items-center gap-1 justify-center hover:underline"
                      >
                        View on BaseScan <LuExternalLink size={12} />
                      </a>
                    </div>
                  )}

                  {txError && (
                    <p className="mt-2 text-xs text-red-500 text-center">
                      {txError}
                    </p>
                  )}
                </div>
              )}
            </div>
          </AdminCard>
          )}
        </div>

        {/* --- COLUMN 2 --- */}
        <div className="flex flex-col w-full h-full">
          {/* Clanker: reward-position management (update recipient/admin). */}
          {isClanker && (
            <AdminCard fillSpace={true} className="!mb-0">
              <ClankerRewardManager clanker={clanker} source={tokenData.source} />
            </AdminCard>
          )}
          {/* Doppler-only management card; Clanker uses the panel in column 1. */}
          {!isClanker && (
          <AdminCard title="Update reward recipient">
            <p className="text-sm text-muted-foreground mb-4">
              {isConnected
                ? "Select reward positions you manage to update their recipient."
                : "Connect your wallet to manage reward positions."}
            </p>

            {isConnected && rewardInfo.length > 0 ? (
              <>
                <div className="border border-border-hover rounded-[2.5rem] p-6 bg-white">
                  <h4 className="font-bold text-sm mb-3 text-black px-2">
                    Reward Recipients
                  </h4>
                  {rewardInfo.map((reward, idx) => (
                    <div
                      key={idx}
                      className={`border rounded-[1.5rem] p-4 flex items-start gap-3 mb-2 ${
                        isRewardAdmin(idx)
                          ? "border-border-hover bg-gray-50"
                          : "border-border bg-gray-100 opacity-60"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={selectedRecipientIndices.includes(idx)}
                        onChange={() => toggleRecipientSelection(idx)}
                        disabled={!isRewardAdmin(idx)}
                        className="mt-1 w-4 h-4 rounded border-gray-300 text-foreground focus:ring-slate-500"
                      />
                      <div className="flex flex-col text-sm">
                        <span className="font-bold text-foreground">
                          {clankerRewardRoleLabel(idx)}
                        </span>
                        <span className="text-muted-foreground text-xs">
                          {(reward.bps / 100).toFixed(2)}% • Recipient:{" "}
                          {formatAddress(reward.recipient)}
                        </span>
                        {!isRewardAdmin(idx) && (
                          <span className="text-xs text-amber-600 mt-1">
                            Not admin for this position
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-2">
                  <label className="font-bold text-sm text-black block mb-1">
                    New Recipient Address
                  </label>
                  <input
                    type="text"
                    placeholder="0x..."
                    value={newRecipientAddress}
                    onChange={(e) => setNewRecipientAddress(e.target.value)}
                    disabled={selectedRecipientIndices.length === 0}
                    className="w-full p-3 bg-gray-50 border border-border rounded-lg focus:outline-none focus:ring-1 focus:ring-gray-300 font-body text-sm disabled:opacity-50"
                  />
                </div>

                <button
                  onClick={handleUpdateRecipients}
                  disabled={
                    txPending ||
                    selectedRecipientIndices.length === 0 ||
                    !newRecipientAddress
                  }
                  className="mt-2 px-4 py-2 bg-primary text-white font-medium text-sm rounded-full hover:bg-green-700 transition-colors disabled:bg-gray-300 disabled:text-muted-foreground disabled:cursor-not-allowed"
                >
                  {txPending ? "Updating..." : "Update Recipients"}
                </button>
              </>
            ) : isConnected ? (
              <div className="text-center py-4 text-muted-foreground text-sm">
                No reward positions found for this token
              </div>
            ) : (
              <div className="text-center py-4 text-muted-foreground text-sm">
                Connect your wallet to update reward recipients.
              </div>
            )}
          </AdminCard>
          )}
        </div>

        {/* --- COLUMN 3 --- */}
        <div className="flex flex-col w-full h-full">
          {/* Clanker: vault (claim vaulted tokens). */}
          {isClanker && (
            <AdminCard className="!mb-6">
              <ClankerVaultCard clanker={clanker} symbol={tokenSymbol || symbol} />
            </AdminCard>
          )}
          {/* Cards: Claim Vaulted Tokens + per-token Buyback (Doppler only) */}
          {!isClanker && (
          <>
          <AdminCard title="Claim Vaulted Tokens">
            {!isConnected ? (
              <div className="text-center py-4">
                <p className="text-sm text-muted-foreground mb-4">
                  Connect your wallet to check vaulted tokens.
                </p>
              </div>
            ) : loading ? (
              <div className="text-muted-foreground text-center py-4">
                Loading...
              </div>
            ) : vaultInfo ? (
              <>
                <div className="bg-gray-100 rounded-xl p-4 text-sm">
                  <div className="flex justify-between mb-2">
                    <span className="text-muted-foreground">
                      Total Vaulted:
                    </span>
                    <span className="font-medium">
                      {formatTokenAmount(vaultInfo.totalAmount, tokenDecimals)}{" "}
                      {tokenSymbol}
                    </span>
                  </div>
                  <div className="flex justify-between mb-2">
                    <span className="text-muted-foreground">
                      Already Claimed:
                    </span>
                    <span className="font-medium">
                      {formatTokenAmount(
                        vaultInfo.claimedAmount,
                        tokenDecimals,
                      )}{" "}
                      {tokenSymbol}
                    </span>
                  </div>
                  <div className="flex justify-between mb-2">
                    <span className="text-muted-foreground">
                      Available Now:
                    </span>
                    <span className="font-medium text-primary">
                      {formatTokenAmount(
                        vaultInfo.availableToClaim,
                        tokenDecimals,
                      )}{" "}
                      {tokenSymbol}
                    </span>
                  </div>
                  <div className="flex justify-between mb-2">
                    <span className="text-muted-foreground">Lockup Ends:</span>
                    <span className="font-medium">
                      {vaultInfo.lockupEnd > 0
                        ? new Date(
                            vaultInfo.lockupEnd * 1000,
                          ).toLocaleDateString()
                        : "N/A"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Vesting Ends:</span>
                    <span className="font-medium">
                      {vaultInfo.vestingEnd > 0
                        ? new Date(
                            vaultInfo.vestingEnd * 1000,
                          ).toLocaleDateString()
                        : "N/A"}
                    </span>
                  </div>
                </div>

                {isVaultAdmin() ? (
                  <button
                    onClick={claimVaultTokens}
                    disabled={
                      txPending || vaultInfo.availableToClaim === BigInt(0)
                    }
                    className="w-full bg-primary text-white font-medium py-3 rounded-full mt-2 hover:bg-green-700 transition-colors disabled:bg-gray-300 disabled:text-muted-foreground disabled:cursor-not-allowed"
                  >
                    {txPending ? "Claiming..." : "Claim Vault Tokens"}
                  </button>
                ) : (
                  <div className="text-center py-2 text-amber-600 text-sm">
                    Only vault admin ({formatAddress(vaultInfo.admin)}) can
                    claim
                  </div>
                )}
              </>
            ) : (
              <div className="bg-gray-100 rounded-xl py-5 text-center text-sm text-muted-foreground">
                No vault configured for this token
              </div>
            )}
          </AdminCard>

          {/* Card: Per-token Buyback & Burn */}
          <BuybackStatusCard
            tokenAddress={tokenAddress}
            tokenSymbol={tokenSymbol || symbol}
          />
          </>
          )}

        </div>
      </div>
    </div>
  );
}
