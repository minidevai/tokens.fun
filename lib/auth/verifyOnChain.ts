import { createPublicClient, http, decodeEventLog, keccak256, encodeAbiParameters, type Hex } from "viem";
import { base } from "viem/chains";
import { getAddresses } from "@whetstone-research/doppler-sdk/evm";
import { DOPPLER_CONTRACTS } from "@/lib/contracts/dopplerContracts";

// Server-only RPC for on-chain verification
const RPC_URL = process.env.BASE_RPC_URL
  || (process.env.ALCHEMY_API_KEY ? `https://base-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}` : null)
  || "https://base.publicnode.com";

const publicClient = createPublicClient({
  chain: base,
  transport: http(RPC_URL),
});

const addresses = getAddresses(8453);
const AIRLOCK_ADDRESS = addresses.airlock.toLowerCase();

const AIRLOCK_CREATE_EVENT = {
  type: "event",
  name: "Create",
  inputs: [
    { name: "asset", type: "address", indexed: false },
    { name: "numeraire", type: "address", indexed: true },
    { name: "initializer", type: "address", indexed: false },
    { name: "poolOrHook", type: "address", indexed: false },
  ],
} as const;

const ERC20_ABI = [
  { name: "name", type: "function", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
  { name: "symbol", type: "function", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
  { name: "vestingDuration", type: "function", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { name: "vestingStart", type: "function", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { name: "totalSupply", type: "function", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { name: "getVestingDataOf", type: "function", stateMutability: "view", inputs: [{ name: "account", type: "address" }], outputs: [{ name: "totalAmount", type: "uint256" }, { name: "releasedAmount", type: "uint256" }] },
] as const;

export interface OnChainBeneficiary {
  address: string;
  shares: bigint;
  sharePercent: number; // human-readable % of beneficiary portion
}

export interface OnChainFeeDistribution {
  buybackPercentWad: bigint;
  beneficiaryPercentWad: bigint;
}

export interface OnChainDeployment {
  tokenAddress: string;
  tokenAdmin: string;
  msgSender: string;
  tokenName: string;
  tokenSymbol: string;
  tokenImage: string;
  poolHook: string;
  poolId: string;
  pairedToken: string;
  locker: string;
  mevModule: string;
  buybackDst: string;
  beneficiaries: OnChainBeneficiary[];
  feeDistribution: OnChainFeeDistribution | null;
  rewardRecipients: string[];
  rewardBps: number[];
  vesting: {
    vestingDurationSeconds: number;
    vestingPercentage: number; // % of total supply vested
    recipient: string | null;
    vestedAmount: bigint;
  } | null;
}

/**
 * Verify a Doppler token deployment by reading the tx receipt on-chain.
 * Everything is sourced from chain — nothing from the client body.
 *
 * 1. Finds the Airlock Create event → gets token address + hook address
 * 2. Reads name() and symbol() from the deployed DERC20 contract
 * 3. Computes poolId from the pool key (token, WETH, hook, fee, tickSpacing)
 *
 * `allowedDeployers` is the set of wallets the caller has proven this user controls
 * (typically all Privy-linked Ethereum wallets, or a single explicitly-chosen one).
 * The on-chain tx.from MUST equal one of them or verification fails.
 */
export async function verifyDeploymentOnChain(
  txHash: Hex,
  allowedDeployers: string[],
  additionalAddressesToVerify?: string[],
): Promise<OnChainDeployment | { error: string }> {
  try {
    // Defense-in-depth: reject any malformed input rather than silently filtering.
    // Callers should only ever pass real EVM addresses; anything else is a bug
    // we want to surface, not swallow.
    const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;
    const normalized: string[] = [];
    for (const a of allowedDeployers) {
      if (typeof a !== "string" || !ADDRESS_RE.test(a)) {
        return { error: "Invalid deployer wallet format passed to on-chain verification" };
      }
      normalized.push(a.toLowerCase());
    }
    const allowed = new Set(normalized);
    if (allowed.size === 0) {
      return { error: "No verified deployer wallets provided" };
    }

    const receipt = await publicClient.getTransactionReceipt({ hash: txHash });

    if (!receipt || receipt.status !== "success") {
      return { error: "Transaction failed or not found" };
    }

    // Verify the tx was sent by one of the cryptographically-linked wallets
    const tx = await publicClient.getTransaction({ hash: txHash });
    const txFrom = tx.from.toLowerCase();
    if (!allowed.has(txFrom)) {
      return {
        error: `Transaction sender ${tx.from} is not a wallet linked to this user's Privy account`,
      };
    }

    // Find Create event from the Doppler Airlock
    let createLog: any = null;
    for (const log of receipt.logs) {
      if (log.address.toLowerCase() !== AIRLOCK_ADDRESS) continue;
      try {
        const decoded = decodeEventLog({
          abi: [AIRLOCK_CREATE_EVENT],
          data: log.data,
          topics: log.topics,
        });
        if (decoded.eventName === "Create") {
          createLog = decoded.args;
          break;
        }
      } catch {
        continue;
      }
    }

    if (!createLog) {
      return { error: "Doppler Create event not found in transaction" };
    }

    const tokenAddress = (createLog.asset as string).toLowerCase();
    const hookAddress = (createLog.poolOrHook as string).toLowerCase();
    const pairedToken = (createLog.numeraire as string).toLowerCase();

    // Read name and symbol from the deployed token contract on-chain
    let tokenName = "";
    let tokenSymbol = "";
    try {
      const [name, symbol] = await Promise.all([
        publicClient.readContract({ address: tokenAddress as `0x${string}`, abi: ERC20_ABI, functionName: "name" }),
        publicClient.readContract({ address: tokenAddress as `0x${string}`, abi: ERC20_ABI, functionName: "symbol" }),
      ]);
      tokenName = name as string;
      tokenSymbol = symbol as string;
    } catch (err) {
      console.warn("[verifyOnChain] Could not read name/symbol from token contract:", err);
    }

    // Compute poolId by trying known hook + fee combos
    // The Create event's poolOrHook may be the token address (not the V4 hook).
    // The actual V4 hook for Rehype pools is dopplerHookInitializer.
    const c0 = tokenAddress < pairedToken ? tokenAddress : pairedToken;
    const c1 = tokenAddress < pairedToken ? pairedToken : tokenAddress;

    const STATE_VIEW = DOPPLER_CONTRACTS.StateView as `0x${string}`;
    const stateViewAbi = [{ name: "getSlot0", type: "function", stateMutability: "view", inputs: [{ name: "poolId", type: "bytes32" }], outputs: [{ name: "sqrtPriceX96", type: "uint160" }, { name: "tick", type: "int24" }, { name: "protocolFee", type: "uint24" }, { name: "lpFee", type: "uint24" }] }] as const;

    const hooksToTry = [
      addresses.dopplerHookInitializer!, // Rehype pools
      hookAddress,                        // From the Create event
    ].filter(Boolean);

    const feeCombos = [
      { fee: 0x800000, ts: 200 },  // Rehype (dynamic fee)
      { fee: 10000, ts: 200 },     // Standard Multicurve (1% static)
    ];

    let poolId = "";
    let resolvedHook = hookAddress;

    for (const hook of hooksToTry) {
      for (const { fee, ts } of feeCombos) {
        const encoded = encodeAbiParameters(
          [{ type: "address" }, { type: "address" }, { type: "uint24" }, { type: "int24" }, { type: "address" }],
          [c0 as `0x${string}`, c1 as `0x${string}`, fee, ts, hook as `0x${string}`]
        );
        const computed = keccak256(encoded);

        try {
          const slot0 = await publicClient.readContract({
            address: STATE_VIEW,
            abi: stateViewAbi,
            functionName: "getSlot0",
            args: [computed],
          });
          if (slot0[0] > BigInt(0)) {
            poolId = computed;
            resolvedHook = hook;
            break;
          }
        } catch {
          continue;
        }
      }
      if (poolId) break;
    }

    if (!poolId) {
      console.warn("[verifyOnChain] Could not compute poolId — pool may not be initialized yet");
    }

    // Read buybackDst (treasury) from RehypeDopplerHookInitializer
    const REHYPE_INITIALIZER = addresses.rehypeDopplerHookInitializer as `0x${string}`;
    let buybackDst = "";
    if (poolId) {
      try {
        const poolInfo = await publicClient.readContract({
          address: REHYPE_INITIALIZER,
          abi: [{ name: "getPoolInfo", type: "function", stateMutability: "view", inputs: [{ name: "poolId", type: "bytes32" }], outputs: [{ name: "asset", type: "address" }, { name: "numeraire", type: "address" }, { name: "buybackDst", type: "address" }] }],
          functionName: "getPoolInfo",
          args: [poolId as `0x${string}`],
        });
        buybackDst = (poolInfo[2] as string).toLowerCase();
      } catch {
        console.warn("[verifyOnChain] Could not read buybackDst from RehypeDopplerHookInitializer");
      }
    }

    // Read fee distribution from RehypeDopplerHookInitializer
    let feeDistribution: OnChainFeeDistribution | null = null;
    if (poolId) {
      try {
        const feeDist = await publicClient.readContract({
          address: REHYPE_INITIALIZER,
          abi: [{ name: "getFeeDistributionInfo", type: "function", stateMutability: "view", inputs: [{ name: "poolId", type: "bytes32" }], outputs: [{ name: "assetFeesToAssetBuybackWad", type: "uint256" }, { name: "assetFeesToNumeraireBuybackWad", type: "uint256" }, { name: "assetFeesToBeneficiaryWad", type: "uint256" }, { name: "assetFeesToLpWad", type: "uint256" }, { name: "numeraireFeesToAssetBuybackWad", type: "uint256" }, { name: "numeraireFeesToNumeraireBuybackWad", type: "uint256" }, { name: "numeraireFeesToBeneficiaryWad", type: "uint256" }, { name: "numeraireFeesToLpWad", type: "uint256" }] }],
          functionName: "getFeeDistributionInfo",
          args: [poolId as `0x${string}`],
        });
        feeDistribution = {
          buybackPercentWad: (feeDist[1] as bigint), // assetFeesToNumeraireBuybackWad
          beneficiaryPercentWad: (feeDist[2] as bigint), // assetFeesToBeneficiaryWad
        };
      } catch {
        console.warn("[verifyOnChain] Could not read fee distribution");
      }
    }

    // Verify beneficiary shares on-chain by checking claimed addresses
    // We query getShares for the deployer + known platform addresses
    const onChainBeneficiaries: OnChainBeneficiary[] = [];
    if (poolId) {
      const SHARES_ABI = [{ name: "getShares", type: "function", stateMutability: "view", inputs: [{ name: "poolId", type: "bytes32" }, { name: "beneficiary", type: "address" }], outputs: [{ type: "uint256" }] }];

      // Check these addresses for shares: deployer, known wallets, airlock owner
      const airlockOwnerAddr = (await publicClient.readContract({
        address: addresses.airlock as `0x${string}`,
        abi: [{ name: "owner", type: "function", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] }],
        functionName: "owner",
      }) as string).toLowerCase();

      // Check all known addresses + any additional ones the caller wants verified
      const BUYBACK_WALLET = (process.env.NEXT_PUBLIC_BUYBACK_WALLET || "").toLowerCase();
      const addressesToCheck = new Set([
        tx.from.toLowerCase(), // deployer
        airlockOwnerAddr, // Doppler protocol
        ...(BUYBACK_WALLET ? [BUYBACK_WALLET] : []),
        ...(additionalAddressesToVerify?.map(a => a.toLowerCase()) || []),
      ]);

      for (const addr of addressesToCheck) {
        try {
          // Shares are on dopplerHookInitializer (the V4 hook), not rehypeDopplerHookInitializer
          const hookAddr = (resolvedHook || addresses.dopplerHookInitializer) as `0x${string}`;
          const shares = await publicClient.readContract({
            address: hookAddr,
            abi: SHARES_ABI,
            functionName: "getShares",
            args: [poolId as `0x${string}`, addr as `0x${string}`],
          });
          const sharesBI = shares as bigint;
          if (sharesBI > BigInt(0)) {
            onChainBeneficiaries.push({
              address: addr,
              shares: sharesBI,
              sharePercent: Number((sharesBI * BigInt(10000)) / BigInt("1000000000000000000")) / 100,
            });
          }
        } catch {
          // Not a beneficiary or function doesn't exist
        }
      }
    }

    // Read vesting data from the DERC20 token contract
    let vestingInfo: OnChainDeployment["vesting"] = null;
    try {
      const [vestingDuration, totalSupply] = await Promise.all([
        publicClient.readContract({ address: tokenAddress as `0x${string}`, abi: ERC20_ABI, functionName: "vestingDuration" }),
        publicClient.readContract({ address: tokenAddress as `0x${string}`, abi: ERC20_ABI, functionName: "totalSupply" }),
      ]);

      const vestDuration = vestingDuration as bigint;
      const supply = totalSupply as bigint;

      if (vestDuration > BigInt(0)) {
        // Check deployer + any additional addresses for vesting allocation
        const addressesToCheck = new Set([
          tx.from.toLowerCase(),
          ...(additionalAddressesToVerify?.map(a => a.toLowerCase()) || []),
        ]);

        let foundRecipient: string | null = null;
        let foundAmount = BigInt(0);

        const vestingResults = await Promise.all(
          Array.from(addressesToCheck).map(async (addr) => {
            try {
              const vestingData = await publicClient.readContract({
                address: tokenAddress as `0x${string}`,
                abi: ERC20_ABI,
                functionName: "getVestingDataOf",
                args: [addr as `0x${string}`],
              });
              return { addr, totalAmount: (vestingData as [bigint, bigint])[0] };
            } catch {
              return { addr, totalAmount: BigInt(0) };
            }
          })
        );

        for (const { addr, totalAmount } of vestingResults) {
          if (totalAmount > foundAmount) {
            foundAmount = totalAmount;
            foundRecipient = addr;
          }
        }

        const vestingPct = supply > BigInt(0)
          ? Number((foundAmount * BigInt(10000)) / supply) / 100
          : 0;

        vestingInfo = {
          vestingDurationSeconds: Number(vestDuration),
          vestingPercentage: vestingPct,
          recipient: foundRecipient,
          vestedAmount: foundAmount,
        };
      }
    } catch {
      console.warn("[verifyOnChain] Could not read vesting data from DERC20 — may not support vesting");
    }

    return {
      tokenAddress,
      tokenAdmin: tx.from.toLowerCase(),
      msgSender: tx.from.toLowerCase(),
      tokenName,
      tokenSymbol,
      tokenImage: "",
      poolHook: resolvedHook,
      poolId,
      pairedToken,
      locker: "",
      mevModule: "",
      buybackDst,
      beneficiaries: onChainBeneficiaries,
      feeDistribution,
      rewardRecipients: [],
      rewardBps: [],
      vesting: vestingInfo,
    };
  } catch (err) {
    console.error("[verifyOnChain] Error:", err);
    return { error: err instanceof Error ? err.message : "On-chain verification failed" };
  }
}
