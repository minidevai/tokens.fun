import Link from "next/link";
import { IoArrowBack } from "react-icons/io5";
import CoinDetailsPage from "@/components/coin/CoinDetailsPage";
import Navbar from "@/components/layout/NavBar";
import { notFound } from "next/navigation";
import { FiArrowUpRight } from "react-icons/fi";
import TokenViewSection from "@/components/coin/TokenViewSection";
import { type TokenAppSummary } from "@/components/TokenAppsGallery";
import type { TokenDetails } from "@/components/coin/CoinDetailsPage";
import { Metadata } from "next";
import { DOPPLER_CONTRACTS } from "@/lib/contracts/dopplerContracts";
import { getSocialProfileByIds } from "@/lib/social-profile";
import {
  getCachedMarketSnapshot,
  getCachedRevenueUsd,
  getTokenWithUserByAddress,
} from "@/lib/server/token-read-model";
import { getSplitRevenueUsd } from "@/lib/server/x402-revenue";
import { db } from "@/db";
import { agents, tokenApps } from "@/db/schema";
import { sql } from "drizzle-orm";
import { ipfsToHttp } from "@/lib/ipfs/upload";

export const revalidate = 60;

/**
 * The agent page mirrors the coin page but is agent-first: it resolves the
 * `agents` row by the agent's coin (token_address) and sources the "apps built
 * by the agent" list from `agent_apps` instead of `token_apps`. The token row
 * still drives market data + the chart.
 *
 * Revenue = the agent's combined earnings:
 *   token revenue (Doppler LP fees, cached dopplerCollectedRevenueUsd) +
 *   x402 revenue (total USDC into the agent's split, getSplitRevenueUsd).
 * No Dune. The hero leads with this combined Revenue number.
 *
 * Apps note: since an agent IS its coin (1:1), the agent's apps are the
 * token_apps for that token — which the existing build pipeline already
 * populates. We read those directly rather than maintaining a parallel
 * agent_apps table for now.
 */
async function getAgentByToken(tokenAddress: string) {
  try {
    const [row] = await db
      .select()
      .from(agents)
      .where(sql`lower(${agents.tokenAddress}) = ${tokenAddress.toLowerCase()}`)
      .limit(1);
    return row ?? null;
  } catch (err) {
    console.warn("[agent page] agents query failed (table missing?):", err);
    return null;
  }
}

/** Apps built under this agent's coin — read from token_apps by token address. */
async function fetchTokenApps(address: string): Promise<TokenAppSummary[]> {
  try {
    const rows = await db
      .select({
        id: tokenApps.id,
        source: tokenApps.source,
        name: tokenApps.name,
        description: tokenApps.description,
        imageUrl: tokenApps.imageUrl,
        url: tokenApps.url,
        minidevPreviewUrl: tokenApps.minidevPreviewUrl,
        minidevBuildStatus: tokenApps.minidevBuildStatus,
        isPrimary: tokenApps.isPrimary,
        sortOrder: tokenApps.sortOrder,
      })
      .from(tokenApps)
      .where(sql`lower(${tokenApps.tokenAddress}) = ${address.toLowerCase()}`)
      .orderBy(
        sql`${tokenApps.isPrimary} DESC`,
        sql`${tokenApps.sortOrder} ASC`,
        sql`${tokenApps.createdAt} ASC`,
      );
    return rows;
  } catch (error) {
    console.warn("[agent page] token_apps query failed:", error);
    return [];
  }
}

const formatMoney = (n: number) => {
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}m`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(2)}k`;
  if (n > 0) return `$${n.toFixed(2)}`;
  return "$0";
};

type ParamsPromise = Promise<{ id: string }>;
type Props = { params: ParamsPromise };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const row = await getTokenWithUserByAddress(id);
  if (!row) return { title: "Agent Not Found" };

  const { token } = row;
  const agent = await getAgentByToken(id);
  const market = getCachedMarketSnapshot(token);
  const revenueUsd =
    getCachedRevenueUsd(token) + (await getSplitRevenueUsd(agent?.splitAddress));
  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://tokens.fun";
  const ogUrl = new URL(`${baseUrl}/api/dynamic-token-meta-image`);

  ogUrl.searchParams.set("name", agent?.name || token.name || "");
  ogUrl.searchParams.set("symbol", token.symbol || "");
  ogUrl.searchParams.set("mcap", formatMoney(market.marketCap));
  ogUrl.searchParams.set("volume", formatMoney(market.volume24h));
  ogUrl.searchParams.set(
    "change",
    `${market.priceChange24h > 0 ? "+" : ""}${market.priceChange24h.toFixed(2)}%`,
  );
  ogUrl.searchParams.set("revenue", formatMoney(revenueUsd));
  const heroImage = agent?.imageUrl || token.imageUrl;
  if (heroImage) ogUrl.searchParams.set("image", ipfsToHttp(heroImage));

  return {
    title: `${agent?.name || token.name} (${token.symbol}) — Agent`,
    openGraph: {
      images: [
        { url: ogUrl.toString(), width: 1200, height: 630, type: "image/png" },
      ],
    },
    twitter: { card: "summary_large_image", images: [ogUrl.toString()] },
  };
}

export default async function AgentPage({ params }: Props) {
  const { id } = await params;
  const row = await getTokenWithUserByAddress(id);
  if (!row) notFound();

  const { token, user } = row;
  const agent = await getAgentByToken(id);
  const market = getCachedMarketSnapshot(token);

  const [x402RevenueUsd, social, apps] = await Promise.all([
    getSplitRevenueUsd(agent?.splitAddress),
    getSocialProfileByIds({
      farcasterFid:
        agent?.creatorFarcasterFid ?? token.creatorFarcasterFid,
      farcasterUsername:
        agent?.creatorFarcasterUsername || token.creatorFarcasterUsername,
      twitterSubject:
        agent?.creatorTwitterUserId || token.creatorTwitterUserId,
      twitterHandle:
        agent?.creatorTwitterHandle || token.creatorTwitterHandle,
    }),
    fetchTokenApps(id),
  ]);
  // Combined agent revenue: token Doppler LP fees + x402 split earnings.
  const revenueUsd = getCachedRevenueUsd(token) + x402RevenueUsd;

  // Agent identity wins over the raw token fields where present.
  const displayName = agent?.name || token.name;
  const displayImage = agent?.imageUrl || token.imageUrl || undefined;
  const displayDescription =
    agent?.description || token.description || `${token.symbol} agent`;

  const primaryApp = apps.find((a) => a.isPrimary) ?? null;
  const heroAppUrl = primaryApp?.url || token.appUrl || undefined;
  const heroPreviewUrl =
    primaryApp?.minidevBuildStatus === "building"
      ? undefined
      : (primaryApp?.url ?? token.minidevPreviewUrl ?? undefined);
  const heroBuildStatus =
    primaryApp?.minidevBuildStatus || token.minidevBuildStatus || undefined;

  const formatNumber = (num: number) => {
    if (num >= 1_000_000) return `$${(num / 1_000_000).toFixed(2)}M`;
    if (num >= 1_000) return `$${(num / 1_000).toFixed(2)}k`;
    return `$${num.toFixed(2)}`;
  };

  // Match the profile page exactly: the stored users.avatar_url wins, and a
  // live social avatar is only a fallback. Both network chips render this same
  // resolved image so the agent page never shows a worse-looking avatar than
  // the creator's profile page.
  let creatorAvatar =
    user?.avatarUrl ||
    social?.farcaster?.avatarUrl ||
    social?.twitter?.avatarUrl ||
    undefined;
  if (creatorAvatar?.includes("twimg.com"))
    creatorAvatar = creatorAvatar.replace("_normal.", "_400x400.");
  const farcasterAvatar = creatorAvatar;
  const twitterAvatar = creatorAvatar;
  const displayHandle =
    agent?.creatorFarcasterUsername ||
    agent?.creatorTwitterHandle ||
    token.creatorFarcasterUsername ||
    token.creatorTwitterHandle ||
    user?.displayName ||
    "";

  // Revenue leads — it's the headline number. "Apps built" lives in the feed
  // below, never as the top stat (keeps the agent page out of the appcoin frame).
  const stats = [
    { id: "revenue", label: "Revenue", value: formatNumber(revenueUsd) },
    {
      id: "mktcap",
      label: "Market Cap",
      value: market.marketCap > 0 ? formatNumber(market.marketCap) : "—",
    },
    {
      id: "24h",
      label: "24h Volume",
      value: market.volume24h > 0 ? formatNumber(market.volume24h) : "—",
    },
    {
      id: "24hâ–³",
      label: "24h Change",
      value: `${market.priceChange24h > 0 ? "+" : ""}${market.priceChange24h.toFixed(2)}%`,
    },
  ];

  const data = {
    id: token.tokenAddress,
    position: 1,
    appName: displayName,
    symbol: token.symbol,
    tokenImage: displayImage,
    authorHandle: displayHandle,
    authorAvatar: creatorAvatar,
    category: token.category || undefined,
    description: displayDescription,
    stats,
    creatorFarcasterUsername:
      agent?.creatorFarcasterUsername ||
      token.creatorFarcasterUsername ||
      undefined,
    creatorTwitterHandle:
      agent?.creatorTwitterHandle || token.creatorTwitterHandle || undefined,
    creatorAvatar,
    farcasterAvatarUrl: farcasterAvatar,
    twitterAvatarUrl: twitterAvatar,
  };

  const tokenDetails: TokenDetails = {
    contractAddress: token.tokenAddress,
    poolAddress: token.poolId || "",
    chainId: 8453,
    symbol: token.symbol,
    pair: "WETH",
    supply: token.totalSupply || "100000000000000000000000000000",
    deployedAt: (token.deployedAt || token.createdAt).toISOString(),
    devBuyEthAmount: token.devBuyEthAmount,
    vaultPercentage:
      token.vaultPercentage !== null && token.vaultPercentage !== undefined
        ? String(token.vaultPercentage)
        : null,
    vaultLockupDays:
      token.vaultLockupSeconds !== null &&
      token.vaultLockupSeconds !== undefined
        ? String(Math.floor(token.vaultLockupSeconds / 86400))
        : null,
    deployerAddress: token.deployerAddress,
    tokenAdmin: token.tokenAdmin,
    poolHook: token.poolHook,
    locker: token.locker,
    feeType: token.feeType,
    socialLinks: token.socialMediaUrls?.map((item) => ({
      name: item.platform,
      link: item.url,
    })),
    user:
      user || creatorAvatar
        ? {
            pfp_url: creatorAvatar,
            username: displayHandle || undefined,
            display_name: user?.displayName || undefined,
          }
        : undefined,
    market: {
      marketCap: market.marketCap,
      volume24h: market.volume24h,
      priceChangePercent24h: market.priceChange24h,
    },
  };

  return (
    <div className="min-h-screen lg:h-screen w-full flex flex-col overflow-auto lg:overflow-hidden">
      <Navbar authMode="context" />

      <div className="flex justify-between px-2.5 md:px-5 pt-3 flex-shrink-0">
        <Link href="/">
          <button className="font-normal text-foreground bg-background border border-border rounded-full w-[6rem] md:w-[7rem] h-[6vh] inline-flex items-center justify-center gap-1 pr-1 leading-none hover:border-border-hover cursor-pointer">
            <IoArrowBack /> Back
          </button>
        </Link>
        {id.toLowerCase() !== DOPPLER_CONTRACTS.MINI.toLowerCase() && (
          <Link href={`/agent/${id}/admin`}>
            <button className="font-normal text-foreground bg-background border border-border rounded-full w-[6rem] md:w-[7rem] h-[6vh] inline-flex items-center justify-center gap-1 leading-none mr-2 hover:border-border-hover cursor-pointer">
              Admin <FiArrowUpRight />
            </button>
          </Link>
        )}
      </div>

      <main className="grid grid-cols-1 lg:grid-cols-[1fr_480px] gap-6 w-full p-2.5 md:p-5 pt-4 flex-1 lg:overflow-hidden">
        <aside className="order-1 lg:order-2 h-fit lg:h-full lg:overflow-y-auto pr-1 scrollbar-hide">
          <CoinDetailsPage data={data} tokenDetails={tokenDetails} />
        </aside>

        <section className="order-2 lg:order-1 h-fit lg:h-full lg:overflow-y-auto pr-2 scrollbar-hide">
          <TokenViewSection
            poolAddress={token.poolId || null}
            chainId={8453}
            contractAddress={token.tokenAddress}
            appUrl={heroAppUrl}
            minidevIdeaId={token.minidevIdeaId || undefined}
            minidevBuildStatus={heroBuildStatus}
            minidevPreviewUrl={heroPreviewUrl}
            tokenSource={token.tokenSource}
            tokenAdmin={token.tokenAdmin}
            deployerAddress={token.deployerAddress}
            apps={apps}
            variant="agent"
            buybackConfigured={
              !!agent?.buybackEnabled && (agent?.buybackPercent ?? 0) > 0
            }
          />
        </section>
      </main>
    </div>
  );
}
