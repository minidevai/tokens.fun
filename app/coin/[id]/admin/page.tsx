import Link from "next/link";
import { IoArrowBack } from "react-icons/io5";
import { LuRefreshCw } from "react-icons/lu";
import Navbar from "@/components/NavBar";
import { notFound } from "next/navigation";
import Footer from "@/components/Footer";
import AdminPageClient from "@/components/AdminPageClient";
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
    social?.farcaster?.avatarUrl ||
    social?.twitter?.avatarUrl ||
    user?.avatarUrl ||
    undefined;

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
    creatorHandle,
    farcasterUsername: token.creatorFarcasterUsername,
    twitterHandle: token.creatorTwitterHandle,
    creatorAvatar: creatorAvatar || token.imageUrl || undefined,
    isOurToken: true,
  };

  return (
    <div className="min-h-screen w-full font-title bg-bg text-slate-800 pb-10">
      <Navbar authMode="context" />

      <div className="flex justify-between px-5 pt-3">
        <Link href={`/coin/${id}`}>
          <button
            className="font-normal text-text bg-bg border rounded-full w-[7rem] h-[6vh]
        inline-flex items-center justify-center gap-1 pr-1 leading-none hover:border-gray-400"
          >
            <IoArrowBack /> Back
          </button>
        </Link>

        <button
          className="font-normal text-text bg-bg border rounded-full w-[7rem] h-[6vh]
      inline-flex items-center justify-center gap-1 leading-none mr-2 hover:border-gray-400"
        >
          Refresh <LuRefreshCw />
        </button>
      </div>

      <AdminPageClient tokenAddress={id} tokenData={tokenData} />

      <ManageAppsSection tokenAddress={id} />

      <footer className="mt-5">
        <Footer />
      </footer>
    </div>
  );
}
