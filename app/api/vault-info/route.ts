import { NextRequest, NextResponse } from "next/server";
import { ethers } from "ethers";
import { DOPPLER_CONTRACTS, ERC20_ABI } from "@/lib/contracts/dopplerContracts";

const BASE_RPC_URL = process.env.BASE_RPC_URL || "https://mainnet.base.org";

// DERC20 vesting ABI (Doppler's token-level vesting, replaces Clanker Vault)
const DERC20_VESTING_ABI = [
  {
    name: "getVestingDuration",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    name: "getVestingStart",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    name: "getVestingData",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [
      { name: "totalAmount", type: "uint256" },
      { name: "releasedAmount", type: "uint256" },
    ],
  },
  {
    name: "getAvailableVestedAmount",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
] as const;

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

    const provider = new ethers.providers.JsonRpcProvider(BASE_RPC_URL);

    const tokenContract = new ethers.Contract(
      tokenAddress,
      [...ERC20_ABI, ...DERC20_VESTING_ABI],
      provider
    );

    const deployerAddress = searchParams.get("deployerAddress");

    // Check if this token has vesting by reading vestingDuration
    const vestingDuration = await tokenContract.getVestingDuration().catch(() => BigInt(0));

    if (!vestingDuration || vestingDuration.toString() === "0") {
      return NextResponse.json({
        success: true,
        hasVault: false,
        data: null,
      });
    }

    // Fetch vesting data in parallel
    const [vestingStart, totalSupply, decimals, vestingData, availableToRelease, deployerBalance] =
      await Promise.all([
        tokenContract.getVestingStart().catch(() => BigInt(0)),
        tokenContract.totalSupply().catch(() => BigInt(0)),
        tokenContract.decimals().catch(() => 18),
        deployerAddress && ethers.utils.isAddress(deployerAddress)
          ? tokenContract.getVestingData(deployerAddress).catch(() => ({ totalAmount: BigInt(0), releasedAmount: BigInt(0) }))
          : Promise.resolve({ totalAmount: BigInt(0), releasedAmount: BigInt(0) }),
        deployerAddress && ethers.utils.isAddress(deployerAddress)
          ? tokenContract.getAvailableVestedAmount(deployerAddress).catch(() => BigInt(0))
          : Promise.resolve(BigInt(0)),
        deployerAddress && ethers.utils.isAddress(deployerAddress)
          ? tokenContract.balanceOf(deployerAddress).catch(() => BigInt(0))
          : Promise.resolve(BigInt(0)),
      ]);

    const start = Number(vestingStart.toString());
    const duration = Number(vestingDuration.toString());
    const vestingEnd = start + duration;
    const totalAmount = BigInt(vestingData.totalAmount.toString());
    const releasedAmount = BigInt(vestingData.releasedAmount.toString());
    const available = BigInt(availableToRelease.toString());
    const supply = BigInt(totalSupply.toString());
    const remainingLocked = totalAmount - releasedAmount;

    const vaultedPercentage =
      supply > BigInt(0) ? Number((remainingLocked * BigInt(10000)) / supply) / 100 : 0;

    const deployerHoldingPercentage =
      deployerAddress && supply > BigInt(0) && deployerBalance > BigInt(0)
        ? Number((BigInt(deployerBalance.toString()) * BigInt(10000)) / supply) / 100
        : 0;

    const now = Math.floor(Date.now() / 1000);
    const isLocked = now < start;
    const isVesting = now >= start && now < vestingEnd;
    const isFullyVested = now >= vestingEnd;

    return NextResponse.json({
      success: true,
      hasVault: true,
      data: {
        admin: deployerAddress || null,
        totalAmount: totalAmount.toString(),
        claimedAmount: releasedAmount.toString(),
        remainingLocked: remainingLocked.toString(),
        availableToClaim: available.toString(),
        lockupEnd: start, // vesting start = lockup end in Doppler model
        vestingEnd,
        isLocked,
        isVesting,
        isFullyVested,
        vaultedPercentage: vaultedPercentage.toFixed(2),
        totalSupply: supply.toString(),
        decimals,
        deployerBalance: deployerBalance.toString(),
        deployerHoldingPercentage:
          deployerHoldingPercentage > 0 ? deployerHoldingPercentage.toFixed(2) : null,
      },
    });
  } catch (error) {
    console.error("Failed to fetch vault/vesting info:", error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Failed to fetch vault info",
      },
      { status: 500 }
    );
  }
}
