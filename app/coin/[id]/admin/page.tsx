import Link from "next/link";
import { IoArrowBack } from "react-icons/io5";
import { LuRefreshCw } from "react-icons/lu";
import Navbar from "@/components/NavBar";
import { notFound } from "next/navigation";
import Footer from "@/components/Footer";
import AdminPageClient from "@/components/AdminPageClient";

type ParamsPromise = Promise<{ id: string }>;
type Props = { params: ParamsPromise };

// Fetch token data from Clanker API
async function getTokenData(tokenAddress: string) {
  try {
    const res = await fetch(
      `https://www.clanker.world/api/tokens?q=${tokenAddress.toLowerCase()}&includeUser=true&includeMarket=true`,
      { next: { revalidate: 60 } }
    );

    if (!res.ok) return null;

    const json = await res.json();
    const token = json.data?.find(
      (t: any) => t.contract_address.toLowerCase() === tokenAddress.toLowerCase()
    );

    if (!token) return null;

    return {
      name: token.name || "Unknown Token",
      symbol: token.symbol || "TOKEN",
      imageUrl: token.img_url || undefined,
      creatorHandle: token.related?.user?.username || undefined,
      creatorAvatar: token.related?.user?.pfp_url || undefined,
      // Social links from token metadata
      websiteUrl: token.website_url || undefined,
      twitterUrl: token.twitter_url || undefined,
      farcasterUrl: token.farcaster_url || undefined,
      telegramUrl: token.telegram_url || undefined,
    };
  } catch (error) {
    console.error("Failed to fetch token data:", error);
    return null;
  }
}

export default async function AdminPage({ params }: Props) {
  const { id } = await params;

  if (!id) notFound();

  // Fetch real token data from Clanker API
  const tokenData = await getTokenData(id);

  // Use fetched data or fallback to defaults
  const finalTokenData = tokenData || {
    name: "Unknown Token",
    symbol: "TOKEN",
    imageUrl: undefined,
    creatorHandle: undefined,
    creatorAvatar: undefined,
    websiteUrl: undefined,
    twitterUrl: undefined,
    farcasterUrl: undefined,
    telegramUrl: undefined,
  };

  return (
    <div className="min-h-screen w-full font-body bg-bg text-slate-800 pb-10">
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

      <AdminPageClient tokenAddress={id} tokenData={finalTokenData} />

      <footer className="mt-5">
        <Footer />
      </footer>
    </div>
  );
}
