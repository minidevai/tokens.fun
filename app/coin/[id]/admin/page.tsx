import Link from "next/link";
import { IoArrowBack } from "react-icons/io5";
import { LuRefreshCw } from "react-icons/lu";
import Navbar from "@/components/NavBar";
import { notFound } from "next/navigation";
import Footer from "@/components/Footer";
import AdminPageClient from "@/components/AdminPageClient";
import { Metadata } from "next";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const token = await getOurTokenData(id);

  // If token is missing, let the page component handle the 404
  if (!token) {
    return { title: "Token Admin" };
  }

  const title = `${token.name} admin | Tokens`;

  return {
    title: title,
    description: `Manage settings and configuration for ${token.name} on Tokens.`,
    openGraph: {
      title: title,
      description: `Manage settings and configuration for ${token.name} on Tokens.`,
      images: [token.imageUrl || "https://tokens.fun/og-image.png"],
    },
    twitter: {
      card: "summary_large_image",
      title: title,
      images: [token.imageUrl || "https://tokens.fun/og-image.png"],
    },
  };
}

type ParamsPromise = Promise<{ id: string }>;
type Props = { params: ParamsPromise };

async function fetchSocialProfile(
  farcasterUsername?: string | null,
  twitterHandle?: string | null,
) {
  if (!farcasterUsername && !twitterHandle) return null;
  const params = new URLSearchParams();
  if (farcasterUsername) params.set("farcasterUsername", farcasterUsername);
  if (twitterHandle) params.set("twitterHandle", twitterHandle);

  const res = await fetch(
    `${process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000"}/api/social-profile?${params.toString()}`,
    { next: { revalidate: 3600 } },
  );
  if (!res.ok) return null;
  const json = await res.json();
  return json.success ? json.data : null;
}

// Fetch token data from our database first (for ClankerV4 tokens)
async function getOurTokenData(tokenAddress: string) {
  try {
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000"}/api/our-token?contractAddress=${tokenAddress}`,
      { next: { revalidate: 60 } },
    );

    if (!res.ok) return null;

    const json = await res.json();
    if (!json.success || !json.data) return null;

    const token = json.data;

    const handle = token.creatorFarcasterUsername || token.creatorTwitterHandle;
    const avatar = token.imageUrl;

    // Parse social media URLs if available
    let websiteUrl, twitterUrl, farcasterUrl, telegramUrl;
    // Social URLs might be stored in the description or as separate fields

    const socialProfile = await fetchSocialProfile(
      token.creatorFarcasterUsername,
      token.creatorTwitterHandle,
    );

    return {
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
      creatorHandle: handle || null,
      farcasterUsername: token.creatorFarcasterUsername,
      twitterHandle: token.creatorTwitterHandle,
      creatorAvatar:
        socialProfile?.avatarUrl ||
        socialProfile?.farcaster?.avatarUrl ||
        socialProfile?.twitter?.avatarUrl ||
        token.imageUrl ||
        undefined,
      isOurToken: true,
    };
  } catch (error) {
    console.error("Failed to fetch token from our database:", error);
    return null;
  }
}

export default async function AdminPage({ params }: Props) {
  const { id } = await params;

  if (!id) notFound();

  // Fetch token data from our database
  const tokenData = await getOurTokenData(id);

  // If token not found in our database, show not found
  if (!tokenData) {
    notFound();
  }

  console.log("[AdminPage] Token data:", tokenData);

  return (
    <div className="min-h-screen w-full font-title bg-bg text-slate-800 pb-10">
      <Navbar />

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

      <footer className="mt-5">
        <Footer />
      </footer>
    </div>
  );
}
