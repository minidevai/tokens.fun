import Link from "next/link";
import { IoArrowBack } from "react-icons/io5";
import CoinDetailsPage from "@/components/CoinDetailsPage";
import Navbar from "@/components/NavBar";
import { notFound } from "next/navigation";
import { FiArrowUpRight } from "react-icons/fi";
import TokenViewSection from "@/components/TokenViewSection";
import type { TokenDetails } from "@/components/CoinDetailsPage";
import { Metadata } from "next";
import { getRevenueByWallet } from "@/lib/dune-revenue";
import { DOPPLER_CONTRACTS } from "@/lib/contracts/dopplerContracts";
import { getRevenueSnapshot } from "@/lib/revenue-snapshot";

const formatMoney = (n: number) => {
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}m`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(2)}k`;
  if (n > 0) return `$${n.toFixed(2)}`;
  return "$0";
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;

  const token = await fetchOurToken(id);
  if (!token) return { title: "Token Not Found" };

  const [marketData, revenueUsd] = await Promise.all([
    fetchMarketData(id),
    resolveRevenueUsd(token),
  ]);

  const mcap =
    marketData?.marketCap ?? parseFloat(token.cachedMarketCap || "0");
  const volume =
    marketData?.volume?.h24 ?? parseFloat(token.cachedVolume24h || "0");
  const change =
    marketData?.priceChange?.h24 ??
    parseFloat(token.cachedPriceChange24h || "0");

  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://tokens.fun";
  const ogUrl = new URL(`${baseUrl}/api/dynamic-token-meta-image`);

  ogUrl.searchParams.set("name", token.name || "");
  ogUrl.searchParams.set("symbol", token.symbol || "");
  ogUrl.searchParams.set("mcap", formatMoney(mcap));
  ogUrl.searchParams.set("volume", formatMoney(volume));
  ogUrl.searchParams.set("change", `${change.toFixed(2)}%`);
  ogUrl.searchParams.set("revenue", formatMoney(revenueUsd));

  if (token.imageUrl) {
    ogUrl.searchParams.set("image", token.imageUrl);
  }

  return {
    title: `${token.name} (${token.symbol})`,
    openGraph: {
      images: [{ url: ogUrl.toString(), width: 1200, height: 630 }],
    },
    twitter: {
      card: "summary_large_image",
      images: [ogUrl.toString()],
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
  poolId?: string | null;
  poolHook?: string | null;
  locker?: string | null;
  feeType?: string | null;
  tokenAdmin?: string | null;
  creatorFarcasterFid?: number | null;
  creatorFarcasterUsername?: string | null;
  creatorTwitterHandle?: string | null;
  appUrl?: string | null;
  category?: string | null;
  minidevIdeaId?: string | null;
  minidevBuildStatus?: string | null;
  minidevPreviewUrl?: string | null;
  tokenSource?: string | null;
  duneQueryIds?: string[] | null;
  duneRevenueColumn?: string | null;
  duneRevenueCached?: string | null;
  cachedMarketCap?: string | null;
  cachedVolume24h?: string | null;
  cachedPriceChange24h?: string | null;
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

async function fetchTokenDuneRevenue(
  queryId: string,
  revenueColumn: string,
): Promise<number | null> {
  // Validate inputs
  if (!/^\d+$/.test(queryId.trim())) return null;
  if (!revenueColumn.trim()) return null;

  try {
    const res = await fetch(
      `https://api.dune.com/api/v1/query/${queryId.trim()}/results`,
      {
        headers: { "X-Dune-API-Key": process.env.DUNE_API_KEY! },
        next: { revalidate: 1800 }, // 30 min cache
      },
    );
    if (!res.ok) return null;
    const data = await res.json();
    const rows: unknown[] = data?.result?.rows;
    if (!Array.isArray(rows) || rows.length === 0) return null;

    let total = 0;
    for (const row of rows) {
      if (typeof row !== "object" || row === null) continue;
      const raw = (row as Record<string, unknown>)[revenueColumn.trim()];
      const val = Number(raw);
      if (Number.isFinite(val) && val >= 0) total += val;
    }
    return total > 0 ? total : null;
  } catch (error) {
    console.error("Failed to fetch per-token Dune revenue:", error);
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

async function resolveRevenueUsd(token: OurTokenData): Promise<number> {
  if (token.poolId) {
    const revenue = await getRevenueSnapshot(token.tokenAddress);
    return revenue?.gross?.total?.revenueUsd ?? revenue?.total?.revenueUsd ?? 0;
  }

  const queryId = token.duneQueryIds?.[0];
  const revenueColumn = token.duneRevenueColumn;
  const duneRevenueFromApi =
    queryId && revenueColumn
      ? await fetchTokenDuneRevenue(queryId, revenueColumn)
      : !queryId && token.tokenAdmin
        ? await fetchDuneRevenue(token.tokenAdmin)
        : null;

  return duneRevenueFromApi ??
    (token.duneRevenueCached ? parseFloat(token.duneRevenueCached) : 0);
}

export default async function CoinPage({ params }: Props) {
  const { id } = await params;

  const token = await fetchOurToken(id);
  if (!token) notFound();

  const [marketData, socialProfile, revenueUsd] = await Promise.all([
    fetchMarketData(id),
    fetchSocialProfile(
      token.creatorFarcasterUsername,
      token.creatorTwitterHandle,
    ),
    resolveRevenueUsd(token),
  ]);

  console.log("[CoinPage] Token data:", token);
  console.log("[CoinPage] Market data:", marketData);
  console.log("[CoinPage] Social profile:", socialProfile);

  const formatNumber = (num: number) => {
    if (num >= 1_000_000) return `$${(num / 1_000_000).toFixed(2)}M`;
    if (num >= 1_000) return `$${(num / 1_000).toFixed(2)}k`;
    return `$${num.toFixed(2)}`;
  };

  const contractAddress = token.tokenAddress;
  const tokenName = token.name;
  const tokenSymbol = token.symbol;
  const tokenDescription = token.description || `${tokenSymbol} token`;
  const tokenImage = token.imageUrl || undefined;

  const displayHandle =
    token.creatorFarcasterUsername || token.creatorTwitterHandle || "";

  const marketCap = marketData?.marketCap || 0;
  const volume24h = marketData?.volume?.h24 || 0;
  const priceChange24h = marketData?.priceChange?.h24 || 0;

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

  stats.push({
    id: "revenue",
    label: "Revenue",
    value: formatNumber(revenueUsd),
  });

  const data = {
    id: contractAddress,
    position: 1,
    appName: tokenName,
    symbol: tokenSymbol,
    authorHandle: displayHandle,
    authorAvatar: tokenImage,
    category: token.category || undefined,
    description: tokenDescription,
    stats,
    creatorFarcasterUsername: token.creatorFarcasterUsername || undefined,
    creatorTwitterHandle: token.creatorTwitterHandle || undefined,
    creatorAvatar: socialProfile?.avatarUrl || undefined,
    farcasterAvatarUrl: socialProfile?.farcaster?.avatarUrl || undefined,
    twitterAvatarUrl: socialProfile?.twitter?.avatarUrl || undefined,
  };

  const tokenDetails = {
    contractAddress: contractAddress,
    poolAddress: token.poolId || null,
    chainId: 8453,
    symbol: tokenSymbol,
    pair: "WETH",
    supply: "100000000000000000000000000000",
    deployedAt: token.deployedAt,
    devBuyEthAmount: token.devBuyEthAmount,
    vaultPercentage: token.vaultPercentage,
    vaultLockupDays: token.vaultLockupDays,
    deployerAddress: token.deployerAddress,
    tokenAdmin: token.tokenAdmin,
    poolHook: token.poolHook,
    locker: token.locker,
    feeType: token.feeType,
  };

  console.log("[CoinPage] tokenDetails:", tokenDetails);

  return (
    <div className="min-h-screen lg:h-screen w-full flex flex-col overflow-auto lg:overflow-hidden">
      <Navbar />

      <div className="flex justify-between px-2.5 md:px-5 pt-3 flex-shrink-0">
        <Link href="/">
          <button className="font-normal text-text bg-bg border rounded-full w-[6rem] md:w-[7rem] h-[6vh] inline-flex items-center justify-center gap-1 pr-1 leading-none hover:border-gray-400">
            <IoArrowBack /> Back
          </button>
        </Link>
        {id.toLowerCase() !== DOPPLER_CONTRACTS.MINI.toLowerCase() && (
          <Link href={`/coin/${id}/admin`}>
            <button className="font-normal text-text bg-bg border rounded-full w-[6rem] md:w-[7rem] h-[6vh] inline-flex items-center justify-center gap-1 leading-none mr-2 hover:border-gray-400">
              Admin <FiArrowUpRight />
            </button>
          </Link>
        )}
      </div>

      <main className="grid grid-cols-1 lg:grid-cols-[1fr_480px] gap-6 w-full p-2.5 md:p-5 pt-4 flex-1 lg:overflow-hidden">
        <aside className="order-1 lg:order-2 h-fit lg:h-full lg:overflow-y-auto pr-1 scrollbar-hide">
          <CoinDetailsPage data={data} tokenDetails={tokenDetails as TokenDetails} />
        </aside>

        <section className="order-2 lg:order-1 h-fit lg:h-full lg:overflow-y-auto pr-2 scrollbar-hide">
          <TokenViewSection
            poolAddress={token.poolId || null}
            chainId={8453}
            contractAddress={token.tokenAddress}
            appUrl={token.appUrl || undefined}
            minidevIdeaId={token.minidevIdeaId || undefined}
            minidevBuildStatus={token.minidevBuildStatus || undefined}
            minidevPreviewUrl={token.minidevPreviewUrl || undefined}
            tokenSource={token.tokenSource}
            tokenAdmin={token.tokenAdmin}
            volume24h={volume24h}
          />
        </section>
      </main>
    </div>
  );
}
