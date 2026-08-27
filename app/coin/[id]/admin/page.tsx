import Link from "next/link";
import { IoArrowBack } from "react-icons/io5";
import { LuRefreshCw, LuExternalLink } from "react-icons/lu";
import {
  clankerTokenUrl,
  hasClankerAdmin,
} from "@/lib/clanker/clankerTokenUrl";
import Navbar from "@/components/layout/NavBar";
import { notFound } from "next/navigation";
import Footer from "@/components/layout/Footer";
import AdminPageClient from "@/components/admin/AdminPageClient";
import BuybackStatusCard from "@/components/admin/BuybackStatusCard";
import ManageAppsSection from "@/components/admin/ManageAppsSection";
import { Metadata } from "next";
import {
  getCachedMarketSnapshot,
  getCachedRevenueUsd,
  getTokenWithUserByAddress,
} from "@/lib/server/token-read-model";
import { getSocialProfileByIds, pickCreatorAvatar } from "@/lib/social-profile";
import { ipfsToHttp } from "@/lib/ipfs/upload";

type ParamsPromise = Promise<{ id: string }>;
type Props = { params: ParamsPromise };

const formatMoney = (n: number) => {
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}m`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(2)}k`;
  if (n > 0) return `$${n.toFixed(2)}`;
  return "$0";
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const row = await getTokenWithUserByAddress(id);

  if (!row) {
    return { title: "Token Admin" };
  }

  const { token } = row;
  const title = `${token.name} admin | Tokens`;
  const description = `Manage settings and configuration for ${token.name} on Tokens.`;

  // Reuse the same rich card as the public coin page so admin links unfurl with
  // a proper 1200x630 PNG instead of the raw (possibly ipfs://, possibly square)
  // token image.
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
    title,
    description,
    openGraph: {
      title,
      description,
      images: [
        { url: ogUrl.toString(), width: 1200, height: 630, type: "image/png" },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      images: [ogUrl.toString()],
    },
  };
}

export default async function AdminPage({ params }: Props) {
  const { id } = await params;
  const row = await getTokenWithUserByAddress(id);

  if (!id || !row) {
    notFound();
  }

  const { token, user } = row;

  const social = await getSocialProfileByIds({
    farcasterFid: token.creatorFarcasterFid,
    farcasterUsername: token.creatorFarcasterUsername,
    twitterSubject: token.creatorTwitterUserId,
    twitterHandle: token.creatorTwitterHandle,
  });

  const creatorHandle =
    token.creatorFarcasterUsername ||
    token.creatorTwitterHandle ||
    user?.displayName ||
    undefined;

  const creatorAvatar = pickCreatorAvatar(user?.avatarUrl, social);

  const tokenData = {
    name: token.name || "Unknown Token",
    symbol: token.symbol || "TOKEN",
    imageUrl: token.imageUrl || undefined,
    description: token.description || undefined,
    tokenAdmin: token.tokenAdmin || undefined,
    deployerAddress: token.deployerAddress || undefined,
    poolId: token.poolId || undefined,
    poolHook: token.poolHook || undefined,
    locker: token.locker || token.poolId || undefined,
    feeType: token.feeType || undefined,
    txHash: token.txHash || undefined,
    rewardRecipients: token.rewardRecipients || undefined,
    protocol: token.protocol || undefined,
    chainId: token.chainId ?? 8453,
    pairedToken: token.pairedToken || undefined,
    creatorHandle,
    farcasterUsername: token.creatorFarcasterUsername,
    twitterHandle: token.creatorTwitterHandle,
    creatorAvatar: creatorAvatar || undefined,
    isOurToken: true,
  };

  return (
    <div className="min-h-screen w-full font-title bg-background text-foreground pb-10">
      <Navbar authMode="context" />

      <div className="flex justify-between px-5 pt-3">
        <Link href={`/coin/${id}`}>
          <button
            className="font-normal text-foreground bg-background border border-border rounded-full w-[7rem] h-[6vh]
        inline-flex items-center justify-center gap-1 pr-1 leading-none hover:border-border-hover cursor-pointer"
          >
            <IoArrowBack /> Back
          </button>
        </Link>

        <button
          className="font-normal text-foreground bg-background border border-border rounded-full w-[7rem] h-[6vh]
      inline-flex items-center justify-center gap-1 leading-none mr-2 hover:border-border-hover cursor-pointer"
        >
          Refresh <LuRefreshCw />
        </button>
      </div>

      {/* External tokens (imported via /tokens/import, or seeded like
          MINI) weren't deployed through the tokens.fun Clanker pipeline,
          so they don't have poolHook / rewardRecipients / vault — the
          Doppler admin UI rendered by AdminPageClient would just show
          empty/broken state and push ManageAppsSection below the fold.
          Render a trimmed admin for them: header + app management, with a
          note that Clanker admin features aren't available here. Native
          tokens.fun tokens get the full AdminPageClient. */}
      {/* No wallet gate here: the coin admin shows only public on-chain data
          (fees, reward positions, vault). Claiming fees is permissionless, and
          every write (update recipient/admin, claim vault) is gated on-chain by
          the position/vault admin. So anyone can open this page; the cards adapt
          to the connected wallet's role (badge shows Admin vs Connected). The
          agent admin keeps its gate — it exposes API keys and withdrawals. */}
      <>
        {token.tokenSource === "external" ? (
          <div className="w-full max-w-3xl mx-auto mt-10 px-4">
          <div className="rounded-3xl border border-border bg-background p-6 mb-4">
            <div className="flex items-center gap-4">
              {token.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={token.imageUrl}
                  alt={token.name}
                  className="w-14 h-14 rounded-2xl object-cover border border-border"
                />
              ) : null}
              <div className="min-w-0">
                <h1 className="text-xl font-bold text-foreground truncate">
                  {token.name}{" "}
                  <span className="text-sm text-muted-foreground font-medium">
                    ({token.symbol})
                  </span>
                </h1>
                <p className="text-xs text-muted-foreground mt-1">
                  Imported external token — Clanker admin (fee claims, reward
                  recipients, vault) is managed on the source platform, not
                  here. You can add and manage apps under this token below.
                </p>
              </div>
            </div>
          </div>
          <div className="mt-4">
            <BuybackStatusCard tokenAddress={id} tokenSymbol={token.symbol} />
          </div>
        </div>
        ) : (
          <AdminPageClient tokenAddress={id} tokenData={tokenData} />
        )}

        {/* "Apps on this coin" section hidden per product decision. */}
        {/* <ManageAppsSection tokenAddress={id} /> */}

        {/* Escape hatch to Clanker's own admin. This page stays the primary
            surface; the link is here so an owner can still claim fees and
            manage reward positions if anything here misbehaves.

            Clanker-only: of 58 deployed tokens, 49 are indexed on
            clanker.world (every Robinhood and Arbitrum token included), and
            the ones missing are the agent tokens launched on the Doppler
            hook — so linking those out would be a dead link. */}
        {hasClankerAdmin(token.protocol) && (
          <div className="w-full max-w-3xl mx-auto mt-6 px-4">
            <a
              href={clankerTokenUrl(id)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-background px-5 py-4 hover:border-border-hover transition-colors"
            >
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-foreground">
                  View on Clanker
                </span>
                <span className="block text-xs text-muted-foreground mt-0.5">
                  Claim fees and manage reward positions on clanker.world if
                  something here isn&apos;t working.
                </span>
              </span>
              <LuExternalLink className="w-4 h-4 flex-shrink-0 text-muted-foreground" />
            </a>
          </div>
        )}
      </>

      <footer className="mt-5">
        <Footer />
      </footer>
    </div>
  );
}
