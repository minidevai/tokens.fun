import { NextRequest, NextResponse } from "next/server";
import { ethers } from "ethers";
import { ERC20_ABI } from "@/lib/contracts/dopplerContracts";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { sql } from "drizzle-orm";
import { getChain, isSupportedChain, DEFAULT_CHAIN_ID } from "@/lib/chains/registry";

// ClankerVault is the same contract on every chain but at a chain-specific address
// (registry.clankerVault). It holds per-token creator allocations for Clanker tokens.
const CLANKER_VAULT_ABI = [
  {
    name: "allocation",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "token", type: "address" }],
    outputs: [
      { name: "tokenAddress", type: "address" },
      { name: "amountTotal", type: "uint256" },
      { name: "amountClaimed", type: "uint256" },
      { name: "lockupEndTime", type: "uint256" },
      { name: "vestingEndTime", type: "uint256" },
      { name: "admin", type: "address" },
    ],
  },
  {
    name: "amountAvailableToClaim",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "token", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
] as const;

// DERC20 vesting ABI (Doppler's token-level vesting, replaces Clanker Vault)
const DERC20_VESTING_ABI = [
  {
    name: "vestingDuration",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    name: "vestingStart",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    name: "getVestingDataOf",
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

    // Resolve the token's chain (RPC + ClankerVault address are per-chain). A
    // Robinhood token read against Base's vault would always report hasVault:false.
    const chainId = Number(searchParams.get("chainId") ?? DEFAULT_CHAIN_ID);
    const chain = getChain(isSupportedChain(chainId) ? chainId : DEFAULT_CHAIN_ID);

    // Resolve the launch protocol. Clanker tokens use the ClankerVault contract,
    // NOT Doppler's DERC20 token-level vesting — never read Doppler data for them.
    const row = await db
      .select({ protocol: deployedTokens.protocol })
      .from(deployedTokens)
      .where(sql`LOWER(${deployedTokens.tokenAddress}) = LOWER(${tokenAddress})`)
      .limit(1);
    const protocol = row[0]?.protocol ?? "doppler";

    if (protocol === "clanker") {
      return await getClankerVaultInfo(tokenAddress, chain);
    }

    // Doppler's token-level vesting is a Base-only protocol; read on the token's chain.
    const provider = new ethers.providers.JsonRpcProvider(chain.rpcUrl);

    const tokenContract = new ethers.Contract(
      tokenAddress,
      [...ERC20_ABI, ...DERC20_VESTING_ABI],
      provider
    );

    const deployerAddress = searchParams.get("deployerAddress");

    // Check if this token has vesting by reading vestingDuration
    const vestingDuration = await tokenContract.vestingDuration().catch(() => BigInt(0));

    if (!vestingDuration || vestingDuration.toString() === "0") {
      return NextResponse.json({
        success: true,
        hasVault: false,
        data: null,
      });
    }

    // Fetch vesting data in parallel
    // Total vested = token's self-balance (DERC20 holds vested tokens in its own address)
    const [vestingStart, totalSupply, decimals, vestedBalance, vestingData, deployerBalance] =
      await Promise.all([
        tokenContract.vestingStart().catch(() => BigInt(0)),
        tokenContract.totalSupply().catch(() => BigInt(0)),
        tokenContract.decimals().catch(() => 18),
        tokenContract.balanceOf(tokenAddress).catch(() => BigInt(0)),
        deployerAddress && ethers.utils.isAddress(deployerAddress)
          ? tokenContract.getVestingDataOf(deployerAddress).catch(() => ({ totalAmount: BigInt(0), releasedAmount: BigInt(0) }))
          : Promise.resolve({ totalAmount: BigInt(0), releasedAmount: BigInt(0) }),
        deployerAddress && ethers.utils.isAddress(deployerAddress)
          ? tokenContract.balanceOf(deployerAddress).catch(() => BigInt(0))
          : Promise.resolve(BigInt(0)),
      ]);

    const start = Number(vestingStart.toString());
    const duration = Number(vestingDuration.toString());
    const vestingEnd = start + duration;
    const totalVested = BigInt(vestedBalance.toString());
    const deployerVestingTotal = BigInt(vestingData.totalAmount.toString());
    const deployerVestingReleased = BigInt(vestingData.releasedAmount.toString());
    const supply = BigInt(totalSupply.toString());

    const vaultedPercentage =
      supply > BigInt(0) ? Number((totalVested * BigInt(10000)) / supply) / 100 : 0;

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
        totalAmount: totalVested.toString(),
        claimedAmount: deployerVestingReleased.toString(),
        remainingLocked: totalVested.toString(),
        availableToClaim: (deployerVestingTotal - deployerVestingReleased).toString(),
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

/**
 * Clanker vault/vesting from the ClankerVault contract (never the Doppler DERC20
 * path). Returns the same response shape as the Doppler branch so consumers are
 * protocol-agnostic. hasVault=false when no allocation exists (the common,
 * opt-in-off case).
 */
async function getClankerVaultInfo(
  tokenAddress: string,
  chain: ReturnType<typeof getChain>,
) {
  const provider = new ethers.providers.JsonRpcProvider(chain.rpcUrl);
  const vault = new ethers.Contract(chain.clankerVault, CLANKER_VAULT_ABI, provider);
  const token = new ethers.Contract(tokenAddress, ERC20_ABI, provider);

  const [alloc, available, totalSupply, decimals] = await Promise.all([
    vault.allocation(tokenAddress).catch(() => null),
    vault.amountAvailableToClaim(tokenAddress).catch(() => ethers.BigNumber.from(0)),
    token.totalSupply().catch(() => ethers.BigNumber.from(0)),
    token.decimals().catch(() => 18),
  ]);

  const amountTotal = alloc ? BigInt(alloc.amountTotal.toString()) : BigInt(0);
  if (!alloc || amountTotal === BigInt(0)) {
    return NextResponse.json({ success: true, hasVault: false, protocol: "clanker", data: null });
  }

  const amountClaimed = BigInt(alloc.amountClaimed.toString());
  const lockupEnd = Number(alloc.lockupEndTime.toString());
  const vestingEnd = Number(alloc.vestingEndTime.toString());
  const supply = BigInt(totalSupply.toString());
  const availableToClaim = BigInt(available.toString());

  const vaultedPercentage =
    supply > BigInt(0) ? Number((amountTotal * BigInt(10000)) / supply) / 100 : 0;

  const now = Math.floor(Date.now() / 1000);

  return NextResponse.json({
    success: true,
    hasVault: true,
    protocol: "clanker",
    data: {
      admin: alloc.admin as string,
      totalAmount: amountTotal.toString(),
      claimedAmount: amountClaimed.toString(),
      remainingLocked: (amountTotal - amountClaimed).toString(),
      availableToClaim: availableToClaim.toString(),
      lockupEnd,
      vestingEnd,
      isLocked: now < lockupEnd,
      isVesting: now >= lockupEnd && now < vestingEnd,
      isFullyVested: now >= vestingEnd,
      vaultedPercentage: vaultedPercentage.toFixed(2),
      totalSupply: supply.toString(),
      decimals,
      deployerBalance: null,
      deployerHoldingPercentage: null,
    },
  });
}
