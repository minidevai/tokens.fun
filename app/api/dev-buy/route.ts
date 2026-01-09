import { NextRequest, NextResponse } from "next/server";
import { ethers } from "ethers";

const BASE_RPC_URL = process.env.BASE_RPC_URL || "https://mainnet.base.org";
const BASESCAN_API_KEY = process.env.BASESCAN_API_KEY;

// Clanker Factory addresses that deploy tokens
const CLANKER_FACTORIES = [
  "0xE85A59c628F7d27878ACeB4bf3b35733630083a9", // ClankerFactory v4
  "0x2A787b2362021cC3eE1D298Af5E41B6528d8F1e5", // Older factory
].map(a => a.toLowerCase());

/**
 * Get the dev buy amount for a token by analyzing the deployment transaction
 * Dev buy is the ETH value sent in the deployment transaction
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const tokenAddress = searchParams.get("tokenAddress");
    const txHash = searchParams.get("txHash");

    if (!tokenAddress && !txHash) {
      return NextResponse.json(
        { error: "tokenAddress or txHash is required" },
        { status: 400 }
      );
    }

    const provider = new ethers.providers.JsonRpcProvider(BASE_RPC_URL);

    let deployTxHash = txHash;

    // If we don't have the tx hash, try to find it from Basescan
    if (!deployTxHash && tokenAddress) {
      // Try to get the contract creation transaction
      if (BASESCAN_API_KEY) {
        try {
          const res = await fetch(
            `https://api.basescan.org/api?module=contract&action=getcontractcreation&contractaddresses=${tokenAddress}&apikey=${BASESCAN_API_KEY}`
          );
          const data = await res.json();
          if (data.status === "1" && data.result?.[0]?.txHash) {
            deployTxHash = data.result[0].txHash;
          }
        } catch (e) {
          console.warn("Failed to get contract creation tx from Basescan:", e);
        }
      }

      // Fallback: Try to get first transaction to the token address
      if (!deployTxHash && BASESCAN_API_KEY) {
        try {
          const res = await fetch(
            `https://api.basescan.org/api?module=account&action=txlist&address=${tokenAddress}&startblock=0&endblock=99999999&page=1&offset=1&sort=asc&apikey=${BASESCAN_API_KEY}`
          );
          const data = await res.json();
          if (data.status === "1" && data.result?.[0]?.hash) {
            deployTxHash = data.result[0].hash;
          }
        } catch (e) {
          console.warn("Failed to get first tx from Basescan:", e);
        }
      }
    }

    if (!deployTxHash) {
      return NextResponse.json({
        success: true,
        data: {
          devBuyEth: null,
          devBuyWei: null,
          message: "Could not find deployment transaction",
        },
      });
    }

    // Get the transaction details
    const tx = await provider.getTransaction(deployTxHash);
    
    if (!tx) {
      return NextResponse.json({
        success: true,
        data: {
          devBuyEth: null,
          devBuyWei: null,
          message: "Transaction not found",
        },
      });
    }

    // The dev buy is the ETH value sent with the deployment transaction
    const devBuyWei = tx.value.toString();
    const devBuyEth = ethers.utils.formatEther(tx.value);

    return NextResponse.json({
      success: true,
      data: {
        devBuyEth: parseFloat(devBuyEth),
        devBuyWei,
        txHash: deployTxHash,
        from: tx.from,
        to: tx.to,
      },
    });
  } catch (error) {
    console.error("Failed to fetch dev buy:", error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Failed to fetch dev buy",
      },
      { status: 500 }
    );
  }
}
