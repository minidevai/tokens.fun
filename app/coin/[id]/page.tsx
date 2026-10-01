import Link from "next/link";
import { IoArrowBack } from "react-icons/io5";
import CoinDetailsPage from "@/components/coin/CoinDetailsPage";
import Navbar from "@/components/layout/NavBar";
import { notFound, redirect } from "next/navigation";
import { FiArrowUpRight } from "react-icons/fi";
import TokenViewSection from "@/components/coin/TokenViewSection";
import { type TokenAppSummary } from "@/components/TokenAppsGallery";
import type { TokenDetails } from "@/components/coin/CoinDetailsPage";
import { Metadata } from "next";
import { clankerAdminUrl, hasClankerAdmin } from "@/lib/clanker/clankerTokenUrl";
import { chartPoolIdFor } from "@/lib/launch/poolId";
import { getSocialProfileByIds, pickCreatorAvatar } from "@/lib/social-profile";
import {
  getCachedMarketSnapshot,
  getCachedRevenueUsd,
  getTokenWithUserByAddress,
  resolveDisplayRevenueUsd,
} from "@/lib/server/token-read-model";
import { db } from "@/db";
import { tokenApps, agents } from "@/db/schema";
import { sql } from "drizzle-orm";
import { ipfsToHttp } from "@/lib/ipfs/upload";

// 15 min ISR: lets the Neon compute scale to zero between visits (was 60s, which kept it awake under any traffic).
export const revalidate = 900;

/**
 * Load the multi-app list for a token. Returns [] for tokens that have no
 * token_apps rows yet, and also returns [] silently if the table doesn't
 * exist (e.g. during a failed migration rollout). Coin pages must keep
 * rendering through either case; the legacy single-app render path in
 * TokenViewSection covers the empty-apps case.
 */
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
    console.warn(
      "[coin page] token_apps query failed (table missing?):",
      error,
    );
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

  if (!row) {
    return { title: "Token Not Found" };
  }

  const { token } = row;
  const market = getCachedMarketSnapshot(token);
  const revenueUsd = getCachedRevenueUsd(token);
  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://tokens.fun";
  const ogUrl = new URL(`${baseUrl}/api/dynamic-token-meta-image`);

  ogUrl.searchParams.set("name", token.name || "");
  ogUrl.searchParams.set("symbol", token.symbol || "");
  ogUrl.searchParams.set("mcap", formatMoney(market.marketCap));
  ogUrl.searchParams.set("volume", formatMoney(market.volume24h));
  ogUrl.searchParams.set(
    "change",
    `${market.priceChange24h > 0 ? "+" : ""}${market.priceChange24h.toFixed(2)}%`,
  );
  ogUrl.searchParams.set("revenue", formatMoney(revenueUsd));

  if (token.imageUrl) {
    ogUrl.searchParams.set("image", ipfsToHttp(token.imageUrl));
  }

  return {
    title: `${token.name} (${token.symbol})`,
    openGraph: {
      images: [
        { url: ogUrl.toString(), width: 1200, height: 630, type: "image/png" },
      ],
    },
    twitter: {
      card: "summary_large_image",
      images: [ogUrl.toString()],
    },
  };
}

export default async function CoinPage({ params }: Props) {
  const { id } = await params;
  const row = await getTokenWithUserByAddress(id);

  if (!row) notFound();

  // Agent coins live on /agent/[id], not here. Redirect so the same coin never
  // renders on both surfaces.
  const agentRow = await db
    .select({ id: agents.id })
    .from(agents)
    .where(sql`lower(${agents.tokenAddress}) = ${id.toLowerCase()}`)
    .limit(1);
  if (agentRow.length > 0) redirect(`/agent/${id}`);

  const { token, user } = row;
  const market = getCachedMarketSnapshot(token);
  // Use resolveDisplayRevenueUsd (async) so MINI gets the platform-total
  // (Doppler) value instead of $0 from the per-row cache. Fires in parallel
  // with the social + apps fetches to keep page TTFB flat.
  const [revenueUsd, social, apps] = await Promise.all([
    resolveDisplayRevenueUsd(token),
    getSocialProfileByIds({
      farcasterFid: token.creatorFarcasterFid,
      farcasterUsername: token.creatorFarcasterUsername,
      twitterSubject: token.creatorTwitterUserId,
      twitterHandle: token.creatorTwitterHandle,
    }),
    fetchTokenApps(id),
  ]);

  // Resolve the primary app to drive TokenViewSection's hero iframe. When a
  // token has a token_apps row marked primary, its url/status override the
  // legacy 1:1 fields on deployed_tokens. When there's no row yet, we fall
  // back to the legacy fields so every coin page without multi-app data
  // renders identically to before.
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

  const tokenDescription = token.description || `${token.symbol} token`;
  // Persisted users.avatar_url wins over a live social fetch — a transient
  // unavatar.io HEAD-probe failure no longer falls all the way through and
  // also can't ever fall through to a token image, since that's not in the
  // chain at all. Per-network props below intentionally still try the live
  // result first (Warpcast CDN is stable; for X they resolve to the same
  // unavatar URL we backfilled, so the rendered pixel matches either way).
  // Single source of truth (same as the profile page and every card): stored
  // users.avatar_url wins, then the live social avatar. Both network chips
  // render this one resolved image.
  const creatorAvatar = pickCreatorAvatar(user?.avatarUrl, social);
  const farcasterAvatar = creatorAvatar;
  const twitterAvatar = creatorAvatar;
  const displayHandle =
    token.creatorFarcasterUsername ||
    token.creatorTwitterHandle ||
    user?.displayName ||
    "";

  // Revenue leads the hero — it's the headline number, not market cap.
  // "Apps built" and other activity stay below in the feed, never up here.
  const stats = [
    {
      id: "revenue",
      label: "Fees",
      value: formatNumber(revenueUsd),
    },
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
    appName: token.name,
    symbol: token.symbol,
    tokenImage: token.imageUrl || undefined,
    authorHandle: displayHandle,
    authorAvatar: creatorAvatar,
    category: token.category || undefined,
    description: tokenDescription,
    stats,
    creatorFarcasterUsername: token.creatorFarcasterUsername || undefined,
    creatorTwitterHandle: token.creatorTwitterHandle || undefined,
    creatorAvatar,
    farcasterAvatarUrl: farcasterAvatar,
    twitterAvatarUrl: twitterAvatar,
  };

  const tokenDetails: TokenDetails = {
    contractAddress: token.tokenAddress,
    poolAddress: token.poolId || "",
    chainId: token.chainId ?? 8453,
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
    protocol: token.protocol,
    pairedToken: token.pairedToken,
    startingMarketCap: token.startingMarketCapEth
      ? parseFloat(token.startingMarketCapEth)
      : undefined,
    socialLinks: token.socialMediaUrls?.map((item) => ({
      name: item.platform,
      link: item.url,
    })),
    user:
      user || creatorAvatar
        ? {
            pfp_url: creatorAvatar,
            username:
              token.creatorFarcasterUsername ||
              token.creatorTwitterHandle ||
              user?.displayName ||
              undefined,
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
        {/* Advanced changes live on clanker.world now (reward recipients, vault,
            etc.) — this links straight to the token's admin sub-route, one click
            deeper than the plain token page. Claiming fees moved onto the coin
            page's right panel. Shown for every Clanker token; hidden only for
            non-Clanker (Doppler/external) tokens, which have no clanker.world page. */}
        {hasClankerAdmin(token.protocol) && (
          <a href={clankerAdminUrl(id)} target="_blank" rel="noopener noreferrer">
            <button className="font-normal text-foreground bg-background border border-border rounded-full w-[6rem] md:w-[7rem] h-[6vh] inline-flex items-center justify-center gap-1 leading-none mr-2 hover:border-border-hover cursor-pointer">
              Admin <FiArrowUpRight />
            </button>
          </a>
        )}
      </div>

      <main className="grid grid-cols-1 lg:grid-cols-[1fr_480px] gap-6 w-full p-2.5 md:p-5 pt-4 flex-1 lg:overflow-hidden">
        <aside className="order-1 lg:order-2 h-fit lg:h-full lg:overflow-y-auto pr-1 scrollbar-hide">
          <CoinDetailsPage data={data} tokenDetails={tokenDetails} />
        </aside>

        <section className="order-2 lg:order-1 h-fit lg:h-full lg:overflow-y-auto pr-2 scrollbar-hide">
          <TokenViewSection
            poolAddress={chartPoolIdFor(token, token.chainId ?? 8453)}
            chainId={token.chainId ?? 8453}
            contractAddress={token.tokenAddress}
            appUrl={heroAppUrl}
            minidevIdeaId={token.minidevIdeaId || undefined}
            minidevBuildStatus={heroBuildStatus}
            minidevPreviewUrl={heroPreviewUrl}
            tokenSource={token.tokenSource}
            tokenAdmin={token.tokenAdmin}
            deployerAddress={token.deployerAddress}
            apps={apps}
            // Show the App Preview tab only for coin-page tokens that connected a
            // live app URL (e.g. ELEVEN → eleven.tokens.fun). Plain tokens with no
            // app stay chart-only.
            showAppPreview={!!heroAppUrl}
          />
        </section>
      </main>
    </div>
  );
}
