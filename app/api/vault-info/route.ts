import { NextRequest, NextResponse } from "next/server";
import { ethers } from "ethers";
import { CLANKER_CONTRACTS, CLANKER_VAULT_ABI, ERC20_ABI } from "@/lib/contracts/clankerContracts";

const BASE_RPC_URL = process.env.BASE_RPC_URL || "https://mainnet.base.org";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const tokenAddress = searchParams.get("tokenAddress");

    if (!tokenAddress || !ethers.utils.isAddress(tokenAddress)) {
      return NextResponse.json(
        { error: "Valid tokenAddress is required" },
        { status: 400 }
      );
    }

    // Create provider
    const provider = new ethers.providers.JsonRpcProvider(BASE_RPC_URL);

    // Create contract instances
    const vaultContract = new ethers.Contract(
      CLANKER_CONTRACTS.Vault,
      CLANKER_VAULT_ABI,
      provider
    );

    const tokenContract = new ethers.Contract(
      tokenAddress,
      ERC20_ABI,
      provider
    );

    // Optionally get deployer address to check their balance
    const deployerAddress = searchParams.get("deployerAddress");

    // Fetch data in parallel
    const [vaultInfo, availableToClaim, totalSupply, decimals, deployerBalance] = await Promise.all([
      vaultContract.allocation(tokenAddress).catch(() => null),
      vaultContract.amountAvailableToClaim(tokenAddress).catch(() => BigInt(0)),
      tokenContract.totalSupply().catch(() => BigInt(0)),
      tokenContract.decimals().catch(() => 18),
      deployerAddress && ethers.utils.isAddress(deployerAddress)
        ? tokenContract.balanceOf(deployerAddress).catch(() => BigInt(0))
        : Promise.resolve(BigInt(0)),
    ]);

    // If no vault info or vault is empty, token doesn't have a vault
    if (!vaultInfo || !vaultInfo.amountTotal || vaultInfo.amountTotal.toString() === "0") {
      return NextResponse.json({
        success: true,
        hasVault: false,
        data: null,
      });
    }

    const totalAmount = BigInt(vaultInfo.amountTotal.toString());
    const claimedAmount = BigInt(vaultInfo.amountClaimed.toString());
    const lockupEnd = Number(vaultInfo.lockupEndTime.toString());
    const vestingEnd = Number(vaultInfo.vestingEndTime.toString());
    const available = BigInt(availableToClaim.toString());
    const supply = BigInt(totalSupply.toString());

    // Calculate remaining locked amount
    const remainingLocked = totalAmount - claimedAmount;
    
    // Calculate percentage of total supply that's still vaulted
    const vaultedPercentage = supply > BigInt(0)
      ? Number((remainingLocked * BigInt(10000)) / supply) / 100
      : 0;

    // Calculate deployer's holdings percentage if we have deployer address
    const deployerHoldingPercentage = deployerAddress && supply > BigInt(0) && deployerBalance > BigInt(0)
      ? Number((BigInt(deployerBalance.toString()) * BigInt(10000)) / supply) / 100
      : 0;

    // Check if currently locked
    const now = Math.floor(Date.now() / 1000);
    const isLocked = now < lockupEnd;
    const isVesting = now >= lockupEnd && now < vestingEnd;
    const isFullyVested = now >= vestingEnd;

    return NextResponse.json({
      success: true,
      hasVault: true,
      data: {
        admin: vaultInfo.admin.toString(),
        totalAmount: totalAmount.toString(),
        claimedAmount: claimedAmount.toString(),
        remainingLocked: remainingLocked.toString(),
        availableToClaim: available.toString(),
        lockupEnd: lockupEnd,
        vestingEnd: vestingEnd,
        isLocked: isLocked,
        isVesting: isVesting,
        isFullyVested: isFullyVested,
        vaultedPercentage: vaultedPercentage.toFixed(2),
        totalSupply: supply.toString(),
        decimals: decimals,
        deployerBalance: deployerBalance.toString(),
        deployerHoldingPercentage: deployerHoldingPercentage > 0 ? deployerHoldingPercentage.toFixed(2) : null,
      },
    });
  } catch (error) {
    console.error("Failed to fetch vault info:", error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Failed to fetch vault info",
      },
      { status: 500 }
    );
  }
}

