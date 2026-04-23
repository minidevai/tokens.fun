import Link from "next/link";
import { IoArrowBack } from "react-icons/io5";
import CoinDetailsPage from "@/components/CoinDetailsPage";
import Navbar from "@/components/NavBar";
import { notFound } from "next/navigation";
import { FiArrowUpRight } from "react-icons/fi";
import TokenViewSection from "@/components/TokenViewSection";
import { type TokenAppSummary } from "@/components/TokenAppsGallery";
import type { TokenDetails } from "@/components/CoinDetailsPage";
import { Metadata } from "next";
import { DOPPLER_CONTRACTS } from "@/lib/contracts/dopplerContracts";
import { getSocialProfile } from "@/lib/social-profile";
import {
  getCachedMarketSnapshot,
  getCachedRevenueUsd,
} from "@/lib/server/token-read-model";
import { db } from "@/db";
import { deployedTokens, tokenApps, users } from "@/db/schema";
import { eq, sql } from "drizzle-orm";

export const revalidate = 60;

/**
 * /app/[appId] — app-focused coin page.
 *
 * Routing model: each app has its own URL. The hero shows ONLY that app's
 * iframe (no chip switcher to other apps on the same token). Sidebar keeps
 * trading widget + GeckoTerminal for the linked token, which is a supporting
 * asset here, not the subject.
 *
 * Why a separate route from /coin/[tokenAddress]?
 *   - "All apps have different listings" (user intent): every card on the
 *     homepage should deep-link to a stable per-app URL so the app is the
 *     first-class entity.
 *   - Two apps on the same token should open two distinct pages; the
 *     legacy /coin/[tokenAddress] URL continues to work as a token overview
 *     with chip switcher, but cards from landing/featured/leaderboard now
 *     go through /app/[appId].
 */

type ParamsPromise = Promise<{ appId: string }>;
type Props = { params: ParamsPromise };

const formatMoney = (n: number) => {
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}m`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(2)}k`;
  if (n > 0) return `$${n.toFixed(2)}`;
  return "$0";
};

async function fetchAppWithToken(appId: string) {
  const [row] = await db
    .select({
      app: tokenApps,
      token: deployedTokens,
      user: users,
    })
    .from(tokenApps)
    .innerJoin(
      deployedTokens,
      sql`lower(${deployedTokens.tokenAddress}) = lower(${tokenApps.tokenAddress})`,
    )
    .leftJoin(users, eq(deployedTokens.userId, users.id))
    .where(eq(tokenApps.id, appId))
    .limit(1);
  return row ?? null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { appId } = await params;
  const row = await fetchAppWithToken(appId);
  if (!row) return { title: "App not found" };

  const { app, token } = row;
  const market = getCachedMarketSnapshot(token);
  const revenueUsd = getCachedRevenueUsd(token);
  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://tokens.fun";
  const ogUrl = new URL(`${baseUrl}/api/dynamic-token-meta-image`);

  ogUrl.searchParams.set("name", app.name);
  ogUrl.searchParams.set("symbol", token.symbol || "");
  ogUrl.searchParams.set("mcap", formatMoney(market.marketCap));
  ogUrl.searchParams.set("volume", formatMoney(market.volume24h));
  ogUrl.searchParams.set(
    "change",
    `${market.priceChange24h > 0 ? "+" : ""}${market.priceChange24h.toFixed(2)}%`,
  );
  ogUrl.searchParams.set("revenue", formatMoney(revenueUsd));

  const heroImage = app.imageUrl || token.imageUrl;
  if (heroImage) ogUrl.searchParams.set("image", heroImage);

  return {
    title: `${app.name} (on ${token.symbol})`,
    openGraph: {
      images: [{ url: ogUrl.toString(), width: 1200, height: 630 }],
    },
    twitter: {
      card: "summary_large_image",
      images: [ogUrl.toString()],
    },
  };
}

export default async function AppFocusPage({ params }: Props) {
  const { appId } = await params;
  const row = await fetchAppWithToken(appId);
  if (!row) notFound();

  const { app, token, user } = row;
  const market = getCachedMarketSnapshot(token);
  const revenueUsd = getCachedRevenueUsd(token);
  const social = await getSocialProfile(
    token.creatorFarcasterUsername,
    token.creatorTwitterHandle,
  );

  const formatNumber = (num: number) => {
    if (num >= 1_000_000) return `$${(num / 1_000_000).toFixed(2)}M`;
    if (num >= 1_000) return `$${(num / 1_000).toFixed(2)}k`;
    return `$${num.toFixed(2)}`;
  };

  const description =
    app.description || token.description || `${token.symbol} token`;
  const creatorAvatar =
    social?.avatarUrl || user?.avatarUrl || token.imageUrl || undefined;
  const farcasterAvatar = social?.farcaster?.avatarUrl || creatorAvatar;
  const twitterAvatar = social?.twitter?.avatarUrl || creatorAvatar;
  const displayHandle =
    token.creatorFarcasterUsername ||
    token.creatorTwitterHandle ||
    user?.displayName ||
    "";

  const stats = [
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
      id: "24h△",
      label: "24h Change",
      value: `${market.priceChange24h > 0 ? "+" : ""}${market.priceChange24h.toFixed(2)}%`,
    },
    {
      id: "revenue",
      label: "Revenue",
      value: formatNumber(revenueUsd),
    },
  ];

  const data = {
    id: token.tokenAddress,
    position: 1,
    // App-centric: the name shown in the sidebar is the app's name.
    appName: app.name,
    symbol: token.symbol,
    // Image prefers the app's own image; falls back to the token's.
    tokenImage: app.imageUrl || token.imageUrl || undefined,
    authorHandle: displayHandle,
    authorAvatar: creatorAvatar,
    category: token.category || undefined,
    description,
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

  // Synthesize a one-element apps list so TokenViewSection renders the
  // correct iframe via its multi-app code path (using the app's url, not
  // the token's legacy appUrl), but doesn't render a chip switcher since
  // length === 1. If we passed more than one app here, chips would appear
  // — which is deliberately not what we want on /app/[appId]. The token
  // overview at /coin/[tokenAddress] is where the full chip switcher lives.
  const apps: TokenAppSummary[] = [
    {
      id: app.id,
      source: app.source as "external" | "minidev" | string,
      name: app.name,
      description: app.description,
      imageUrl: app.imageUrl,
      url: app.url,
      minidevBuildStatus: app.minidevBuildStatus,
      isPrimary: true,
      sortOrder: app.sortOrder,
    },
  ];

  const heroBuildStatus = app.minidevBuildStatus || undefined;
  const heroPreviewUrl =
    heroBuildStatus === "building"
      ? undefined
      : app.url || token.minidevPreviewUrl || undefined;

  return (
    <div className="min-h-screen lg:h-screen w-full flex flex-col overflow-auto lg:overflow-hidden">
      <Navbar authMode="context" />

      <div className="flex justify-between px-2.5 md:px-5 pt-3 flex-shrink-0">
        <Link href="/">
          <button className="font-normal text-text bg-bg border rounded-full w-[6rem] md:w-[7rem] h-[6vh] inline-flex items-center justify-center gap-1 pr-1 leading-none hover:border-gray-400">
            <IoArrowBack /> Back
          </button>
        </Link>
        {/* Admin button gated the same way as /coin/[id] — MINI token has
            no admin page exposed to creators. */}
        {token.tokenAddress.toLowerCase() !==
        DOPPLER_CONTRACTS.MINI.toLowerCase() ? (
          <Link href={`/coin/${token.tokenAddress}/admin`}>
            <button className="font-normal text-text bg-bg border rounded-full w-[6rem] md:w-[7rem] h-[6vh] inline-flex items-center justify-center gap-1 leading-none mr-2 hover:border-gray-400">
              Admin <FiArrowUpRight />
            </button>
          </Link>
        ) : null}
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
            appUrl={app.url || undefined}
            // Wire the APP's own minidev project id here, not the token's
            // primary. If we passed token.minidevIdeaId, the build-status
            // polling + preview-mode banner would fire against the wrong
            // project and the Go Live CTA would send creators to the
            // token-primary go-live flow rather than this app's.
            minidevIdeaId={app.minidevProjectId || undefined}
            minidevBuildStatus={heroBuildStatus}
            minidevPreviewUrl={heroPreviewUrl}
            tokenSource={token.tokenSource}
            tokenAdmin={token.tokenAdmin}
            volume24h={market.volume24h}
            apps={apps}
            // Override the preview-mode banner's Go Live link so it routes
            // to this app's go-live page, not the token-primary one.
            goLiveHref={`/app/${app.id}/go-live`}
          />
        </section>
      </main>
    </div>
  );
}
