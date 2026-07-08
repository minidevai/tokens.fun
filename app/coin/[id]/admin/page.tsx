import Link from "next/link";
import { IoArrowBack } from "react-icons/io5";
import { LuRefreshCw } from "react-icons/lu";
import Navbar from "@/components/layout/NavBar";
import { notFound } from "next/navigation";
import Footer from "@/components/layout/Footer";
import AdminPageClient from "@/components/admin/AdminPageClient";
import BuybackStatusCard from "@/components/admin/BuybackStatusCard";
import ManageAppsSection from "@/components/admin/ManageAppsSection";
import { Metadata } from "next";
import { getTokenWithUserByAddress } from "@/lib/server/token-read-model";
import { getSocialProfile } from "@/lib/social-profile";

type ParamsPromise = Promise<{ id: string }>;
type Props = { params: ParamsPromise };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const row = await getTokenWithUserByAddress(id);

  if (!row) {
    return { title: "Token Admin" };
  }

  const title = `${row.token.name} admin | Tokens`;

  return {
    title,
    description: `Manage settings and configuration for ${row.token.name} on Tokens.`,
    openGraph: {
      title,
      description: `Manage settings and configuration for ${row.token.name} on Tokens.`,
      images: [row.token.imageUrl || "https://tokens.fun/og-image.png"],
    },
    twitter: {
      card: "summary_large_image",
      title,
      images: [row.token.imageUrl || "https://tokens.fun/og-image.png"],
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

  const social = await getSocialProfile(
    token.creatorFarcasterUsername,
    token.creatorTwitterHandle,
  );

  const creatorHandle =
    token.creatorFarcasterUsername ||
    token.creatorTwitterHandle ||
    user?.displayName ||
    undefined;

  const creatorAvatar =
    user?.avatarUrl ||
    social?.farcaster?.avatarUrl ||
    social?.twitter?.avatarUrl ||
    undefined;

  const tokenData = {
    name: token.name || "Unknown Token",
    symbol: token.symbol || "TOKEN",
    imageUrl: token.imageUrl || undefined,
    description: token.description || undefined,
    chainId: token.chainId ?? 8453,
    tokenAdmin: token.tokenAdmin || undefined,
    deployerAddress: token.deployerAddress || undefined,
    poolId: token.poolId || undefined,
    poolHook: token.poolHook || undefined,
    locker: token.locker || token.poolId || undefined,
    feeType: token.feeType || undefined,
    txHash: token.txHash || undefined,
    rewardRecipients: token.rewardRecipients || undefined,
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

      <ManageAppsSection tokenAddress={id} />

      <footer className="mt-5">
        <Footer />
      </footer>
    </div>
  );
}
