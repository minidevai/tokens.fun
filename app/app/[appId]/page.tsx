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
import { chartPoolIdFor } from "@/lib/launch/poolId";
import { getSocialProfileByIds } from "@/lib/social-profile";
import {
  getCachedMarketSnapshot,
  getCachedRevenueUsd,
  resolveDisplayRevenueUsd,
} from "@/lib/server/token-read-model";
import { db } from "@/db";
import { deployedTokens, tokenApps, users } from "@/db/schema";
import { eq, or, sql } from "drizzle-orm";
import ContinueBuildingButton from "@/components/build/ContinueBuildingButton";
import { ipfsToHttp } from "@/lib/ipfs/upload";

// 15 min ISR: lets the Neon compute scale to zero between visits (was 60s, which kept it awake under any traffic).
export const revalidate = 900;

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

// Lookup matches EITHER tokens.fun's tokenApps.id OR the minidev-backend's
// project id stored on tokenApps.minidevProjectId. Both columns are unique,
// and Crystals constructs `/app/<id>/build` Links with the minidev project
// id (because that's the ID the rest of the build flow keys on); the
// build-page back button then navigates to `/app/<id>` which has to resolve
// the same row. Without the OR, that back-link 404s on every minidev-flow
// app and Next.js's auto-prefetch fires the 404 even before the user clicks.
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
    .where(or(eq(tokenApps.id, appId), eq(tokenApps.minidevProjectId, appId)))
    .limit(1);
  return row ?? null;
}

/**
 * The wallet that ADDED this app (via save-idea or POST /apps). Distinct
 * from the token's deployer for cases where someone added an external app
 * to a token they don't own. Continue Building gates on this wallet.
 *
 * Same id-format flexibility as fetchAppWithToken — accepts either
 * tokenApps.id or tokenApps.minidevProjectId.
 */
async function fetchAppCreatorWallet(appId: string): Promise<string | null> {
  const [row] = await db
    .select({ wallet: users.walletAddress })
    .from(tokenApps)
    .innerJoin(users, eq(tokenApps.addedByUserId, users.id))
    .where(or(eq(tokenApps.id, appId), eq(tokenApps.minidevProjectId, appId)))
    .limit(1);
  return row?.wallet ?? null;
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
  if (heroImage) ogUrl.searchParams.set("image", ipfsToHttp(heroImage));

  return {
    title: `${app.name} (on ${token.symbol})`,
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

export default async function AppFocusPage({ params }: Props) {
  const { appId } = await params;
  const [row, appCreatorWallet] = await Promise.all([
    fetchAppWithToken(appId),
    fetchAppCreatorWallet(appId),
  ]);
  if (!row) notFound();

  const { app, token, user } = row;
  // MINI is the platform's own token — this app page is curated: fixed
  // tokens.fun social links, the homepage hero subtitle as its description,
  // no announcement feed, and the preview tab relabelled "Agent Activity".
  const isMini =
    token.tokenAddress.toLowerCase() === DOPPLER_CONTRACTS.MINI.toLowerCase();
  const market = getCachedMarketSnapshot(token);
  // MINI-aware revenue: resolveDisplayRevenueUsd substitutes the platform
  // total for the MINI token and falls back to the cached per-row value
  // for everything else. Matches the homepage Featured behavior so /app
  // pages for MINI apps don't silently show $0.
  const [revenueUsd, social] = await Promise.all([
    resolveDisplayRevenueUsd(token),
    getSocialProfileByIds({
      farcasterFid: token.creatorFarcasterFid,
      farcasterUsername: token.creatorFarcasterUsername,
      twitterSubject: token.creatorTwitterUserId,
      twitterHandle: token.creatorTwitterHandle,
    }),
  ]);

  const formatNumber = (num: number) => {
    if (num >= 1_000_000) return `$${(num / 1_000_000).toFixed(2)}M`;
    if (num >= 1_000) return `$${(num / 1_000).toFixed(2)}k`;
    return `$${num.toFixed(2)}`;
  };

  const description =
    app.description || token.description || `${token.symbol} token`;
  // Prefer freshly-resolved Privy avatar/handle; fall back to stored values.
  const creatorAvatar =
    social?.avatarUrl || user?.avatarUrl || undefined;
  const farcasterAvatar = social?.farcaster?.avatarUrl || creatorAvatar;
  const twitterAvatar = social?.twitter?.avatarUrl || creatorAvatar;
  const displayHandle =
    social?.farcaster?.username ||
    social?.twitter?.username ||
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
      label: "Fees",
      value: formatNumber(revenueUsd),
    },
  ];

  const data = {
    id: token.tokenAddress,
    position: 1,
    // App-centric: the name shown in the sidebar is the app's name.
    appName: app.name,
    symbol: token.symbol,
    // The sidebar on /app/[appId] represents the linked TOKEN (trade
    // widget, contract address, ticker). Use the token's image as the
    // token's identity — the app's own image already appears on the app
    // card/chip and in the hero iframe. Using the app image here would
    // make the token logo appear to change when viewing different apps
    // on the same coin, which is not the product intent.
    tokenImage: token.imageUrl || undefined,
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
    protocol: token.protocol,
    startingMarketCap: token.startingMarketCapEth
      ? parseFloat(token.startingMarketCapEth)
      : undefined,
    socialLinks: isMini
      ? [
          { name: "website", link: "https://tokens.fun" },
          { name: "twitter", link: "https://x.com/tokensdotfun" },
        ]
      : token.socialMediaUrls?.map((item) => ({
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

  // Synthesize a one-element apps list for TokenViewSection. Critically we
  // mark this app as `isPrimary: false` so the render branch uses the
  // plain-iframe-in-Safari path, NOT the AppPreview component.
  //
  // Why: AppPreview owns the token-primary build-status polling
  // (/api/build-status?contractAddress=...) AND the Go Live handler
  // (/coin/[token]/go-live) — both contract-address keyed. On a per-app
  // page for a secondary minidev app, those would fire against the wrong
  // project. Skipping AppPreview entirely on /app/[appId] avoids the
  // wrong-project polling class of bugs at the source. The creator manages
  // their app's build state from /coin/[id]/admin (ManageAppsSection);
  // this page is the public-facing focus view.
  const apps: TokenAppSummary[] = [
    {
      id: app.id,
      source: app.source as "external" | "minidev" | string,
      name: app.name,
      description: app.description,
      imageUrl: app.imageUrl,
      url: app.url,
      minidevPreviewUrl: app.minidevPreviewUrl,
      minidevBuildStatus: app.minidevBuildStatus,
      isPrimary: false,
      sortOrder: app.sortOrder,
    },
  ];

  // Pass minidevIdeaId=undefined to TokenViewSection so its own token-
  // scoped polling against /api/our-token short-circuits for this page.
  // Build status / Go Live for this specific app live on the admin page.
  const heroPreviewUrl = app.url || undefined;

  return (
    <div className="min-h-screen lg:h-screen w-full flex flex-col overflow-auto lg:overflow-hidden">
      <Navbar authMode="context" />

      <div className="flex justify-between px-2.5 md:px-5 pt-3 flex-shrink-0">
        <Link href="/">
          <button className="font-normal text-foreground bg-background border rounded-full w-[6rem] md:w-[7rem] h-[6vh] inline-flex items-center justify-center gap-1 pr-1 leading-none hover:border-border-hover cursor-pointer">
            <IoArrowBack /> Back
          </button>
        </Link>
        <div className="flex items-center gap-2">
          {/* Continue Building — creator-only, only for new chat-style apps.
              `keysMissing` shows a notification dot on the button when the
              app is in preview_ready state (running on platform keys; the
              creator hasn't added their own API keys yet). The dot is a
              passive signal — clicking just navigates to the build chat;
              the actual keys editor opens via the banner inside the chat. */}
          <ContinueBuildingButton
            appId={app.id}
            creatorWallet={appCreatorWallet}
            enabled={
              app.source === "minidev" &&
              !!app.minidevProjectId &&
              app.buildExperienceEnabled === true
            }
            keysMissing={app.minidevBuildStatus === "preview_ready"}
          />
          {/* Admin button gated the same way as /coin/[id] — MINI token has
              no admin page exposed to creators. */}
          {!isMini ? (
            <Link href={`/coin/${token.tokenAddress}/admin`}>
              <button className="font-normal text-foreground bg-background border rounded-full w-[6rem] md:w-[7rem] h-[6vh] inline-flex items-center justify-center gap-1 leading-none mr-2 hover:border-border-hover cursor-pointer">
                Admin <FiArrowUpRight />
              </button>
            </Link>
          ) : null}
        </div>
      </div>

      <main className="grid grid-cols-1 lg:grid-cols-[1fr_480px] gap-6 w-full p-2.5 md:p-5 pt-4 flex-1 lg:overflow-hidden">
        <aside className="order-1 lg:order-2 h-fit lg:h-full lg:overflow-y-auto pr-1 scrollbar-hide">
          <CoinDetailsPage data={data} tokenDetails={tokenDetails} />
        </aside>

        <section className="order-2 lg:order-1 h-fit lg:h-full lg:overflow-y-auto pr-2 scrollbar-hide">
          <TokenViewSection
            poolAddress={chartPoolIdFor(token, 8453)}
            chainId={8453}
            contractAddress={token.tokenAddress}
            appUrl={app.url || undefined}
            // minidevIdeaId is DELIBERATELY undefined on /app/[appId]:
            // TokenViewSection's internal /api/our-token polling is
            // token-primary scoped. Passing a value here (even the app's
            // own projectId) would still refresh against the token's
            // primary state on that polling path, because /api/our-token
            // looks up by contract address and returns deployed_tokens'
            // primary fields. Build-state management for this specific
            // app lives on /coin/[id]/admin.
            minidevIdeaId={undefined}
            // Per-app build status is still passed so any consumer of
            // TokenViewSection that wants to render off this signal can.
            // The "Preview mode — using platform keys" banner this used to
            // gate was removed 2026-05-15; the keys-setup affordance now
            // lives in the Continue Building flow (notification dot on the
            // button + chat banner + side panel).
            minidevBuildStatus={app.minidevBuildStatus || undefined}
            minidevPreviewUrl={heroPreviewUrl}
            tokenSource={token.tokenSource}
            tokenAdmin={token.tokenAdmin}
            apps={apps}
            isMini={isMini}
          />
        </section>
      </main>
    </div>
  );
}
