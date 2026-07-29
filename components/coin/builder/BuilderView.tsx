"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import type { AgentActivityData } from "@/components/coin/AgentActivityPanel";
import type { AgentDashboardData } from "@/components/coin/DashboardPanel";
import BuilderHeader from "./BuilderHeader";
import BuilderOverview from "./BuilderOverview";
import type { BuilderTokenInfo } from "./BuilderActions";

const GeckoTerminal = dynamic(
  () => import("@/components/coin/GeckoTerminal"),
  {
    ssr: false,
    loading: () => (
      <div className="h-[60vh] lg:h-[65vh] flex items-center justify-center text-muted-foreground rounded-2xl border border-border">
        Loading chart…
      </div>
    ),
  },
);

export interface BuilderViewProps {
  name: string;
  imageUrl?: string | null;
  description: string;
  symbol: string;
  chainId: number;
  contractAddress: string;
  poolAddress: string | null;
  tokenImage?: string | null;
  creatorHandle?: string | null;
  creatorAddress?: string | null;
  agentActivity?: AgentActivityData;
  dashboard?: AgentDashboardData;
  buybackConfigured: boolean;
}

/**
 * Builder's public token view: exactly two top-level tabs (Overview | Market),
 * under a Builder identity header. Rendered ONLY for the Builder token (gated by
 * isBuilderToken in the page); every other token keeps TokenViewSection.
 */
export default function BuilderView(props: BuilderViewProps) {
  const [tab, setTab] = useState<"overview" | "market">("overview");

  const tokenInfo: BuilderTokenInfo = {
    address: props.contractAddress,
    symbol: props.symbol,
    name: props.name,
    imageUrl: props.tokenImage ?? undefined,
    poolAddress: props.poolAddress ?? undefined,
    chainId: props.chainId,
  };

  // Last active = newest timestamp across the merged activity, when available.
  // Public-log posts are excluded when the moderation kill switch is off, so a
  // suppressed post can't leak its timing through the header's "Active …" line.
  const publicLogOn = process.env.NEXT_PUBLIC_AGENT_PUBLIC_LOG !== "off";
  const times = [
    ...(props.agentActivity?.activity ?? []).map((e) => e.at),
    ...(publicLogOn
      ? (props.agentActivity?.publicLog ?? []).map((p) => p.at)
      : []),
  ]
    .map((t) => new Date(t).getTime())
    .filter((n) => Number.isFinite(n));
  const lastActiveIso = times.length
    ? new Date(Math.max(...times)).toISOString()
    : null;

  const tabs = [
    { id: "overview" as const, label: "Overview" },
    { id: "market" as const, label: "Market" },
  ];

  return (
    <div>
      <BuilderHeader
        name={props.name}
        imageUrl={props.imageUrl}
        description={props.description}
        chainId={props.chainId}
        contractAddress={props.contractAddress}
        creatorHandle={props.creatorHandle}
        creatorAddress={props.creatorAddress}
        tokenInfo={tokenInfo}
        lastActiveIso={lastActiveIso}
      />

      <div
        role="tablist"
        aria-label="Builder views"
        className="flex gap-2 mb-4"
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`px-4 py-2 rounded-full border text-sm font-medium transition-colors cursor-pointer ${
              tab === t.id
                ? "bg-background border-border text-foreground"
                : "bg-gray-100 border-border text-gray-400 hover:bg-gray-200"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "overview" ? (
        <BuilderOverview
          tokenInfo={tokenInfo}
          contractAddress={props.contractAddress}
          chainId={props.chainId}
          agentActivity={props.agentActivity}
          dashboard={props.dashboard}
          buybackConfigured={props.buybackConfigured}
        />
      ) : props.poolAddress ? (
        <GeckoTerminal
          poolAddress={props.poolAddress}
          chainId={props.chainId}
        />
      ) : (
        <div className="h-[40vh] flex items-center justify-center text-muted-foreground rounded-2xl border border-border">
          Chart not available yet.
        </div>
      )}
    </div>
  );
}
