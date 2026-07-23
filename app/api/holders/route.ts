import { NextRequest, NextResponse } from "next/server";
import { DOPPLER_CONTRACTS } from "@/lib/contracts/dopplerContracts";
import { getChain, isSupportedChain } from "@/lib/chains/registry";
import { fetchBlockscoutHolders } from "@/lib/server/blockscoutHolders";

const MORALIS_API_KEY = process.env.MORALIS_API_KEY;

interface MoralisHolder {
  balance: string;
  balance_formatted: string;
  is_contract: boolean;
  owner_address: string;
  owner_address_label: string | null;
  entity: string | null;
  entity_logo: string | null;
  usd_value: string | null;
  percentage_relative_to_total_supply: number;
}

interface MoralisResponse {
  cursor: string | null;
  totalSupply: string;
  page: number;
  page_size: number;
  result: MoralisHolder[];
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const tokenAddress = searchParams.get("tokenAddress");
    const chainId = searchParams.get("chainId") || "8453";

    if (!tokenAddress || !/^0x[0-9a-fA-F]{40}$/.test(tokenAddress)) {
      return NextResponse.json(
        { error: "Valid tokenAddress is required" },
        { status: 400 }
      );
    }

    // Holder-data source is per-chain (see the registry). Robinhood isn't indexed
    // by Moralis, so it reads holders from its Blockscout explorer instead.
    const chainNum = Number(chainId);
    const chain = isSupportedChain(chainNum) ? getChain(chainNum) : null;

    if (chain?.blockscoutApiBase) {
      try {
        const data = await fetchBlockscoutHolders(tokenAddress, chain.blockscoutApiBase);
        return NextResponse.json({ success: true, data });
      } catch (e) {
        console.error("Blockscout holders error:", e);
        return NextResponse.json(
          { error: "Failed to fetch holder data from Blockscout" },
          { status: 502 }
        );
      }
    }

    // Moralis chain name comes from the registry (Base → "base"). We do NOT fall
    // back to "base" for an unknown chain — that silently returns Base holders
    // mislabeled as another chain's. A chain must declare a provider explicitly.
    const chainName = chain?.moralisChain;
    if (!chainName) {
      return NextResponse.json(
        { error: `Holder data is not available for chainId ${chainId}` },
        { status: 400 }
      );
    }

    if (!MORALIS_API_KEY) {
      return NextResponse.json(
        { error: "Moralis API key not configured" },
        { status: 500 }
      );
    }

    // Fetch holder stats (for total count) and holder list in parallel
    const [statsRes, holdersRes] = await Promise.all([
      fetch(
        `https://deep-index.moralis.io/api/v2.2/erc20/${tokenAddress}/holders?chain=${chainName}`,
        {
          headers: { "X-API-Key": MORALIS_API_KEY },
          next: { revalidate: 60 },
        }
      ),
      fetch(
        `https://deep-index.moralis.io/api/v2.2/erc20/${tokenAddress}/owners?chain=${chainName}&limit=100`,
        {
          headers: { "X-API-Key": MORALIS_API_KEY },
          next: { revalidate: 60 },
        }
      ),
    ]);

    if (!holdersRes.ok) {
      const errorText = await holdersRes.text();
      console.error("Moralis API error:", errorText);
      return NextResponse.json(
        { error: "Failed to fetch holder data from Moralis" },
        { status: holdersRes.status }
      );
    }

    const data: MoralisResponse = await holdersRes.json();

    // Get total holder count from stats endpoint (more accurate)
    let totalHolders = data.result?.length || 0;
    try {
      if (statsRes.ok) {
        const statsData = await statsRes.json();
        // Moralis holders endpoint returns total_holders or holderCount
        if (statsData.totalHolders) {
          totalHolders = statsData.totalHolders;
        } else if (statsData.holder_count) {
          totalHolders = statsData.holder_count;
        } else if (statsData.total) {
          totalHolders = statsData.total;
        }
      }
    } catch (e) {
      console.warn("Failed to get holder stats, using list length:", e);
    }

    // Process holders
    const holders = data.result || [];

    // Find vault/locker holder (Doppler: StreamableFeesLockerV2 holds locked LP positions)
    const vaultAddress = DOPPLER_CONTRACTS.StreamableFeesLockerV2.toLowerCase();
    const vaultHolder = holders.find(
      (h) => h.owner_address.toLowerCase() === vaultAddress
    );

    // Calculate top 10 holders percentage (ALL holders, same as Clanker)
    // Sort by percentage descending and take top 10
    const sortedHolders = [...holders].sort(
      (a, b) => (b.percentage_relative_to_total_supply || 0) - (a.percentage_relative_to_total_supply || 0)
    );
    const top10Holders = sortedHolders.slice(0, 10);
    const top10Percentage = top10Holders.reduce(
      (sum, h) => sum + (h.percentage_relative_to_total_supply || 0),
      0
    );

    // Prepare holder list for display
    const holderList = holders.slice(0, 20).map((h) => ({
      address: h.owner_address,
      balance: h.balance_formatted,
      percentage: h.percentage_relative_to_total_supply,
      isContract: h.is_contract,
      label: h.owner_address_label || h.entity || null,
      isVault: h.owner_address.toLowerCase() === vaultAddress,
    }));

    return NextResponse.json({
      success: true,
      data: {
        totalHolders,
        totalSupply: data.totalSupply,
        
        // Vault info
        hasVault: !!vaultHolder,
        vaultPercentage: vaultHolder?.percentage_relative_to_total_supply || 0,
        vaultBalance: vaultHolder?.balance_formatted || "0",
        
        // Top holders
        top10HoldersPercentage: top10Percentage.toFixed(2),
        
        // Holder list
        holders: holderList,
      },
    });
  } catch (error) {
    console.error("Failed to fetch holders:", error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Failed to fetch holders",
      },
      { status: 500 }
    );
  }
}


