import Link from "next/link";
import { IoArrowBack } from "react-icons/io5";
import CoinDetailsPage from "@/components/CoinDetailsPage";
import GeckoTerminal from "@/components/GeckoTerminal";
import Navbar from "@/components/NavBar";
import { notFound } from "next/navigation";
import { FiArrowUpRight } from "react-icons/fi";

type ParamsPromise = Promise<{ id: string }>;
type Props = { params: ParamsPromise };

interface ClankerApiToken {
  contract_address: string;
  pool_address: string;
  name: string;
  symbol: string;
  description: string;
  img_url: string | null;
  chain_id: number;
  deployed_at: string;
  pair: string;
  supply: string;
  starting_market_cap?: number;
  priceUsd?: number;
  socialLinks?: Array<{ name: string; link: string }>;
  creator_address?: string;
  msg_sender?: string;  // The wallet that deployed the token
  admin?: string;       // Token admin address
  extensions?: {
    vault?: {
      amount: string;
      lockup: {
        startedAt: number;
        lockDuration: number;
        vestDuration: number;
      };
    };
    fees?: {
      recipients?: Array<{
        bps: number;
        admin: string;
        recipient: string;
      }>;
    };
  };
  related?: {
    user?: { pfp_url?: string; username?: string; display_name?: string; fid?: number };
    market?: {
      marketCap?: number;
      volume24h?: number;
      priceChangePercent24h?: number;
      priceChangePercent1h?: number;
      priceChangePercent6h?: number;
    };
  };
}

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
}

async function fetchToken(address: string): Promise<ClankerApiToken | null> {
  const res = await fetch(
    `https://www.clanker.world/api/tokens?q=${address}&includeMarket=true&includeUser=true`,
    { next: { revalidate: 60 } }
  );
  if (!res.ok) return null;
  const json = await res.json();
  return json.data?.find(
    (t: ClankerApiToken) => t.contract_address.toLowerCase() === address.toLowerCase()
  ) ?? null;
}

async function fetchOurToken(address: string): Promise<OurTokenData | null> {
  try {
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000'}/api/our-token?contractAddress=${address}`,
      { next: { revalidate: 60 } }
    );
    if (!res.ok) return null;
    const json = await res.json();
    return json.success ? json.data : null;
  } catch (error) {
    console.error("Failed to fetch token from our database:", error);
    return null;
  }
}

export default async function CoinPage({ params }: Props) {
  const { id } = await params;

  const token = await fetchToken(id);
  if (!token) notFound();
  
  // Debug: Log full Clanker API response to see available fields
  console.log("[CoinPage] Full Clanker token data:", JSON.stringify(token, null, 2));

  // Fetch tokenomics from our database
  const ourToken = await fetchOurToken(id);
  
  // Debug logs for deployer address
  console.log("[CoinPage] Token ID:", id);
  console.log("[CoinPage] ourToken data:", ourToken);
  console.log("[CoinPage] ourToken.deployerAddress:", ourToken?.deployerAddress);
  console.log("[CoinPage] token.msg_sender (from Clanker):", token.msg_sender);

  const market = token.related?.market;
  const user = token.related?.user;

  // Format market cap
  const formatNumber = (num: number) => {
    if (num >= 1_000_000) return `$${(num / 1_000_000).toFixed(2)}M`;
    if (num >= 1_000) return `$${(num / 1_000).toFixed(2)}k`;
    return `$${num.toFixed(2)}`;
  };

  const marketCap = market?.marketCap ?? 0;
  const volume24h = market?.volume24h ?? 0;
  const priceChange24h = market?.priceChangePercent24h ?? 0;

  // Use creator address for display, fallback to contract address
  const creatorAddress = token.creator_address || token.contract_address;
  const displayHandle = user?.username || user?.display_name || `${creatorAddress.slice(0, 6)}...${creatorAddress.slice(-4)}`;

  const data = {
    id: token.contract_address,
    position: 1,
    appName: token.name,
    authorHandle: displayHandle,
    authorAvatar: user?.pfp_url ?? token.img_url ?? undefined,
    description: token.description || `${token.symbol} token`,
    stats: [
      { id: "mktcap", label: "Market Cap", value: marketCap > 0 ? formatNumber(marketCap) : "—" },
      { id: "24h", label: "24h Volume", value: volume24h > 0 ? formatNumber(volume24h) : "—" },
      { id: "24h△", label: "24h Change", value: priceChange24h.toFixed(2) },
    ],
  };

  // Calculate vault percentage from Clanker data if available
  const clankerVaultPercentage = token.extensions?.vault?.amount && token.supply
    ? ((BigInt(token.extensions.vault.amount) * BigInt(10000)) / BigInt(token.supply)).toString()
    : null;
  
  // Calculate lockup end and vesting end from Clanker data
  const clankerLockupEnd = token.extensions?.vault?.lockup
    ? token.extensions.vault.lockup.startedAt + token.extensions.vault.lockup.lockDuration
    : null;
  const clankerVestingEnd = token.extensions?.vault?.lockup
    ? token.extensions.vault.lockup.startedAt + token.extensions.vault.lockup.lockDuration + token.extensions.vault.lockup.vestDuration
    : null;

  // Token details for the details tab
  const tokenDetails = {
    contractAddress: token.contract_address,
    poolAddress: token.pool_address,
    chainId: token.chain_id,
    symbol: token.symbol,
    pair: token.pair,
    supply: token.supply,
    deployedAt: token.deployed_at,
    startingMarketCap: token.starting_market_cap,
    priceUsd: token.priceUsd,
    socialLinks: token.socialLinks,
    market: market,
    user: user,
    // Add our tokenomics data (fallback to Clanker data for external tokens)
    devBuyEthAmount: ourToken?.devBuyEthAmount,
    vaultPercentage: ourToken?.vaultPercentage,
    vaultLockupDays: ourToken?.vaultLockupDays,
    // Clanker vault data for external tokens
    clankerVaultPercentage: clankerVaultPercentage ? (Number(clankerVaultPercentage) / 100).toFixed(2) : null,
    clankerLockupEnd,
    clankerVestingEnd,
    // Deployer info from our database or Clanker API (msg_sender is the deployer wallet)
    deployerAddress: ourToken?.deployerAddress || token.msg_sender,
    // Extract admin (highest bps) and creator (second highest bps) from fee recipients
    adminAddress: (() => {
      const recipients = token.extensions?.fees?.recipients;
      if (!recipients || recipients.length === 0) return null;
      const sorted = [...recipients].sort((a, b) => b.bps - a.bps);
      return sorted[0]?.recipient || null;
    })(),
    creatorAddress: (() => {
      const recipients = token.extensions?.fees?.recipients;
      if (!recipients || recipients.length < 2) return null;
      const sorted = [...recipients].sort((a, b) => b.bps - a.bps);
      return sorted[1]?.recipient || null;
    })(),
  };
  
  console.log("[CoinPage] Final tokenDetails.deployerAddress:", tokenDetails.deployerAddress);

  return (
    <div className="min-h-screen w-full">
      <Navbar />

      <div className="flex justify-between px-5 pt-3">
        <Link href="/">
          <button
            className="font-normal text-text bg-bg border rounded-full w-[7rem] h-[6vh]
      inline-flex items-center justify-center gap-1 pr-1 leading-none hover:border-gray-400"
          >
            <IoArrowBack /> Back
          </button>
        </Link>

        <Link href={`/coin/${id}/admin`}>
          <button
            className="font-normal text-text bg-bg border rounded-full w-[7rem] h-[6vh]
              inline-flex items-center justify-center gap-1 leading-none mr-2 hover:border-gray-400"
          >
            Admin <FiArrowUpRight />
          </button>
        </Link>
      </div>

      {/* 2-column layout */}
      <main className="grid grid-cols-1 md:grid-cols-[1fr_480px] gap-6 w-full p-5 pt-4 md:h-[78vh]">
        {/* LEFT: GeckoTerminal */}
        <section className="">
          <GeckoTerminal poolAddress={token.pool_address} chainId={token.chain_id} />
        </section>

        {/* RIGHT: Coin Details */}
        <aside className="h-[80vh] lg:h-full overflow-hidden flex flex-col">
          <div className="h-full overflow-y-auto pr-1 scrollbar-hide">
            <CoinDetailsPage data={data} tokenDetails={tokenDetails} />
          </div>
        </aside>
      </main>
    </div>
  );
}
