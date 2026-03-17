import Link from "next/link";
import { IoArrowBack } from "react-icons/io5";
import CoinDetailsPage from "@/components/CoinDetailsPage";
import GeckoTerminal from "@/components/GeckoTerminal";
import Navbar from "@/components/NavBar";
import { notFound } from "next/navigation";
import { FiArrowUpRight } from "react-icons/fi";
import TokenViewSection from "@/components/TokenViewSection";
import { Metadata } from "next";
import { getRevenueByWallet } from "@/lib/dune-revenue";
import { CLANKER_CONTRACTS } from "@/lib/contracts/clankerContracts";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const token = await fetchOurToken(id);

  if (!token) {
    return {
      title: "Token Not Found",
    };
  }

  const title = `${token.name} (${token.symbol}) | Tokens`;
  const description =
    token.description || `Trade ${token.name} on Base with Tokens.`;

  return {
    title: title,
    description: description,
    openGraph: {
      title: title,
      description: description,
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

interface OurTokenData {
  tokenAddress: string;
  name: string;
  symbol: string;
  description: string | null;
  imageUrl: string | null;
  devBuyEthAmount: string | null;
  vaultPercentage: string | null;
  vaultLockupDays: string | null;
  deployedAt: string;
  txHash: string;
  deployerAddress: string;
  // Additional ClankerV4 fields
  poolId?: string | null;
  poolHook?: string | null;
  locker?: string | null;
  feeType?: string | null;
  tokenAdmin?: string | null;
  // Creator social fields
  creatorFarcasterFid?: number | null;
  creatorFarcasterUsername?: string | null;
  creatorTwitterHandle?: string | null;
  // External app
  appUrl?: string | null;
  // Token source & Dune revenue
  tokenSource?: string | null;
  duneRevenueCached?: string | null;
}

async function fetchOurToken(address: string): Promise<OurTokenData | null> {
  try {
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000"}/api/our-token?contractAddress=${address}`,
      { next: { revalidate: 60 } },
    );
    if (!res.ok) return null;
    const json = await res.json();
    return json.success ? json.data : null;
  } catch (error) {
    console.error("Failed to fetch token from our database:", error);
    return null;
  }
}

interface MarketData {
  found: boolean;
  priceUsd: string | null;
  marketCap: number | null;
  volume: { h1: number; h6: number; h24: number };
  priceChange: { h1: number; h6: number; h24: number };
  liquidity: number | null;
}

async function fetchMarketData(address: string): Promise<MarketData | null> {
  try {
    // Fetch live data (no cache) for token details page
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000"}/api/market-data?tokenAddress=${address}&live=true`,
      { cache: "no-store" },
    );
    if (!res.ok) return null;
    const json = await res.json();
    return json.success ? json.data : null;
  } catch (error) {
    console.error("Failed to fetch market data:", error);
    return null;
  }
}

interface ProfileData {
  avatarUrl?: string;
  displayName?: string;
  username?: string;
}

interface SocialProfile {
  avatarUrl?: string;
  displayName?: string;
  farcaster?: ProfileData;
  twitter?: ProfileData;
}

async function fetchSocialProfile(
  farcasterUsername?: string | null,
  twitterHandle?: string | null,
): Promise<SocialProfile | null> {
  if (!farcasterUsername && !twitterHandle) return null;

  try {
    const params = new URLSearchParams();
    if (farcasterUsername) params.set("farcasterUsername", farcasterUsername);
    if (twitterHandle) params.set("twitterHandle", twitterHandle);

    const res = await fetch(
      `${process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000"}/api/social-profile?${params.toString()}`,
      { next: { revalidate: 3600 } }, // Cache for 1 hour
    );
    if (!res.ok) return null;
    const json = await res.json();
    return json.success ? json.data : null;
  } catch (error) {
    console.error("Failed to fetch social profile:", error);
    return null;
  }
}

async function fetchDuneRevenue(wallet: string): Promise<number | null> {
  try {
    const revenueMap = await getRevenueByWallet();
    const revenue = revenueMap.get(wallet.toLowerCase());
    return revenue && revenue > 0 ? revenue : null;
  } catch (error) {
    console.error("Failed to fetch Dune revenue:", error);
    return null;
  }
}

export default async function CoinPage({ params }: Props) {
  const { id } = await params;

  // Fetch token first to get social usernames
  const token = await fetchOurToken(id);

  // If token not found, return 404
  if (!token) notFound();

  // Fetch market data, social profile, and Dune revenue in parallel
  const [marketData, socialProfile, duneRevenueFromApi] = await Promise.all([
    fetchMarketData(id),
    fetchSocialProfile(
      token.creatorFarcasterUsername,
      token.creatorTwitterHandle,
    ),
    token.tokenAdmin ? fetchDuneRevenue(token.tokenAdmin) : Promise.resolve(null),
  ]);

  console.log("[CoinPage] Token data:", token);
  console.log("[CoinPage] Market data:", marketData);
  console.log("[CoinPage] Social profile:", socialProfile);

  // Format numbers for display
  const formatNumber = (num: number) => {
    if (num >= 1_000_000) return `$${(num / 1_000_000).toFixed(2)}M`;
    if (num >= 1_000) return `$${(num / 1_000).toFixed(2)}k`;
    return `$${num.toFixed(2)}`;
  };

  // Use data from our database
  const contractAddress = token.tokenAddress;
  const tokenName = token.name;
  const tokenSymbol = token.symbol;
  const tokenDescription = token.description || `${tokenSymbol} token`;
  const tokenImage = token.imageUrl || undefined;

  // Display handle: prefer Farcaster, then Twitter (no address fallback)
  const displayHandle =
    token.creatorFarcasterUsername || token.creatorTwitterHandle || "";

  // Market data from DexScreener (live)
  const marketCap = marketData?.marketCap || 0;
  const volume24h = marketData?.volume?.h24 || 0;
  const priceChange24h = marketData?.priceChange?.h24 || 0;

  // Dune revenue data — prefer live API result, fall back to cached DB value
  const duneRevenue = duneRevenueFromApi ?? (token.duneRevenueCached ? parseFloat(token.duneRevenueCached) : null);

  // Build stats array — only include Revenue if we have Dune data
  const stats = [
    {
      id: "mktcap",
      label: "Market Cap",
      value: marketCap > 0 ? formatNumber(marketCap) : "—",
    },
    {
      id: "24h",
      label: "24h Volume",
      value: volume24h > 0 ? formatNumber(volume24h) : "—",
    },
    {
      id: "24h△",
      label: "24h Change",
      value: `${priceChange24h > 0 ? "+" : ""}${priceChange24h.toFixed(2)}%`,
    },
  ];

  if (duneRevenue !== null) {
    stats.push({
      id: "revenue",
      label: "Revenue",
      value: formatNumber(duneRevenue),
    });
  }

  const data = {
    id: contractAddress,
    position: 1,
    appName: tokenName,
    symbol: tokenSymbol,
    authorHandle: displayHandle,
    authorAvatar: tokenImage,
    description: tokenDescription,
    stats,
    // Creator social fields
    creatorFarcasterUsername: token.creatorFarcasterUsername || undefined,
    creatorTwitterHandle: token.creatorTwitterHandle || undefined,
    creatorAvatar: socialProfile?.avatarUrl || undefined,
    farcasterAvatarUrl: socialProfile?.farcaster?.avatarUrl || undefined,
    twitterAvatarUrl: socialProfile?.twitter?.avatarUrl || undefined,
  };

  // Token details for the details tab
  const tokenDetails = {
    contractAddress: contractAddress,
    poolAddress: token.poolId || null,
    chainId: 8453, // Base mainnet
    symbol: tokenSymbol,
    pair: "WETH",
    supply: "100000000000000000000000000000", // 100B default
    deployedAt: token.deployedAt,
    // Our tokenomics data
    devBuyEthAmount: token.devBuyEthAmount,
    vaultPercentage: token.vaultPercentage,
    vaultLockupDays: token.vaultLockupDays,
    // Deployer info
    deployerAddress: token.deployerAddress,
    tokenAdmin: token.tokenAdmin,
    // ClankerV4 specific
    poolHook: token.poolHook,
    locker: token.locker,
    feeType: token.feeType,
  };

  console.log("[CoinPage] tokenDetails:", tokenDetails);

  return (
    <div className="min-h-screen w-full">
      <Navbar />

      <div className="flex justify-between px-5 pt-3">
        <Link href="/">
          <button className="font-normal text-text bg-bg border rounded-full w-[7rem] h-[6vh] inline-flex items-center justify-center gap-1 pr-1 leading-none hover:border-gray-400">
            <IoArrowBack /> Back
          </button>
        </Link>
        {id.toLowerCase() !== CLANKER_CONTRACTS.MINI.toLowerCase() && (
          <Link href={`/coin/${id}/admin`}>
            <button className="font-normal text-text bg-bg border rounded-full w-[7rem] h-[6vh] inline-flex items-center justify-center gap-1 leading-none mr-2 hover:border-gray-400">
              Admin <FiArrowUpRight />
            </button>
          </Link>
        )}
      </div>

      {/* Volume threshold progress bar for minidev tokens */}
      {token.tokenSource === "minidev" && volume24h < 1 && (
        <div className="mx-5 mt-2 p-4 bg-bg border border-border rounded-2xl">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium text-text">
              App Deploy Progress
            </span>
            <span className="text-xs text-text-muted">
              ${volume24h.toFixed(2)} / $1.00
            </span>
          </div>
          <div className="w-full h-2 bg-bg-secondary rounded-full overflow-hidden">
            <div
              className="h-full bg-primary rounded-full transition-all duration-500"
              style={{ width: `${Math.min(100, (volume24h / 1) * 100)}%` }}
            />
          </div>
          <p className="text-xs text-text-muted mt-2">
            Your app will auto-deploy once 24h trading volume reaches the
            threshold.
          </p>
        </div>
      )}

      {/* 2-column layout */}
      <main className="grid grid-cols-1 md:grid-cols-[1fr_480px] gap-6 w-full p-5 pt-4 md:h-[78vh]">
        {/* LEFT: Section with integrated toggles */}
        <TokenViewSection
          poolAddress={token.poolId || null}
          chainId={8453}
          contractAddress={token.tokenAddress}
          appUrl={token.appUrl || undefined}
        />

        {/* RIGHT: Coin Details */}
        <aside className="h-[80vh] lg:h-full overflow-hidden flex flex-col">
          <div className="h-full overflow-y-auto pr-1 scrollbar-hide">
            <CoinDetailsPage data={data} tokenDetails={tokenDetails as any} />
          </div>
        </aside>
      </main>
    </div>
  );
}
