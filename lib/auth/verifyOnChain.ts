import { createPublicClient, http, decodeEventLog, type Hex, type Log } from "viem";
import { base } from "viem/chains";

const RPC_URL = process.env.NEXT_PUBLIC_BASE_RPC_URL || "https://base.publicnode.com";

const publicClient = createPublicClient({
  chain: base,
  transport: http(RPC_URL),
});

// Clanker Factory TokenCreated event ABI
const TOKEN_CREATED_EVENT = {
  type: "event" as const,
  name: "TokenCreated",
  inputs: [
    { name: "msgSender", type: "address", indexed: false },
    { name: "tokenAddress", type: "address", indexed: true },
    { name: "tokenAdmin", type: "address", indexed: true },
    { name: "tokenImage", type: "string", indexed: false },
    { name: "tokenName", type: "string", indexed: false },
    { name: "tokenSymbol", type: "string", indexed: false },
    { name: "tokenMetadata", type: "string", indexed: false },
    { name: "tokenContext", type: "string", indexed: false },
    { name: "startingTick", type: "int24", indexed: false },
    { name: "poolHook", type: "address", indexed: false },
    { name: "poolId", type: "bytes32", indexed: false },
    { name: "pairedToken", type: "address", indexed: false },
    { name: "locker", type: "address", indexed: false },
    { name: "mevModule", type: "address", indexed: false },
    { name: "extensionsSupply", type: "uint256", indexed: false },
    { name: "extensions", type: "address[]", indexed: false },
  ],
} as const;

// Locker TokenRewardAdded event ABI
const TOKEN_REWARD_ADDED_EVENT = {
  type: "event" as const,
  name: "TokenRewardAdded",
  inputs: [
    { name: "token", type: "address", indexed: true },
    { name: "poolKey", type: "tuple", indexed: false, components: [
      { name: "currency0", type: "address" },
      { name: "currency1", type: "address" },
      { name: "fee", type: "uint24" },
      { name: "tickSpacing", type: "int24" },
      { name: "hooks", type: "address" },
    ]},
    { name: "poolSupply", type: "uint256", indexed: false },
    { name: "positionId", type: "uint256", indexed: false },
    { name: "numPositions", type: "uint256", indexed: false },
    { name: "rewardBps", type: "uint16[]", indexed: false },
    { name: "rewardAdmins", type: "address[]", indexed: false },
    { name: "rewardRecipients", type: "address[]", indexed: false },
    { name: "tickLower", type: "int24[]", indexed: false },
    { name: "tickUpper", type: "int24[]", indexed: false },
    { name: "positionBps", type: "uint16[]", indexed: false },
  ],
} as const;

const FACTORY_ADDRESS = "0x1525fE6d64235e2E27396748eccDF9BA4b0512aB".toLowerCase();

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
  rewardRecipients: string[];
  rewardBps: number[];
}

/**
 * Verify a token deployment by reading the tx receipt on-chain.
 * Extracts all deployment data from event logs — no body data trusted.
 */
export async function verifyDeploymentOnChain(
  txHash: Hex,
  expectedDeployer: string,
): Promise<OnChainDeployment | { error: string }> {
  try {
    const receipt = await publicClient.getTransactionReceipt({ hash: txHash });

    if (!receipt || receipt.status !== "success") {
      return { error: "Transaction failed or not found" };
    }

    // Verify the tx was sent by the expected deployer
    const tx = await publicClient.getTransaction({ hash: txHash });
    if (tx.from.toLowerCase() !== expectedDeployer.toLowerCase()) {
      return { error: `Transaction sender ${tx.from} does not match verified wallet ${expectedDeployer}` };
    }

    // Find TokenCreated event from the factory
    let tokenCreatedLog: any = null;
    for (const log of receipt.logs) {
      if (log.address.toLowerCase() !== FACTORY_ADDRESS) continue;
      try {
        const decoded = decodeEventLog({
          abi: [TOKEN_CREATED_EVENT],
          data: log.data,
          topics: log.topics,
        });
        if (decoded.eventName === "TokenCreated") {
          tokenCreatedLog = decoded.args;
          break;
        }
      } catch {
        // Not this event, continue
      }
    }

    if (!tokenCreatedLog) {
      return { error: "TokenCreated event not found in transaction — was this deployed via the Clanker factory?" };
    }

    // Find TokenRewardAdded event from the locker
    let rewardRecipients: string[] = [];
    let rewardBps: number[] = [];
    for (const log of receipt.logs) {
      try {
        const decoded = decodeEventLog({
          abi: [TOKEN_REWARD_ADDED_EVENT],
          data: log.data,
          topics: log.topics,
        });
        if (decoded.eventName === "TokenRewardAdded") {
          rewardRecipients = (decoded.args as any).rewardRecipients.map((a: string) => a.toLowerCase());
          rewardBps = (decoded.args as any).rewardBps.map((b: any) => Number(b));
          break;
        }
      } catch {
        // Not this event, continue
      }
    }

    return {
      tokenAddress: (tokenCreatedLog.tokenAddress as string).toLowerCase(),
      tokenAdmin: (tokenCreatedLog.tokenAdmin as string).toLowerCase(),
      msgSender: (tokenCreatedLog.msgSender as string).toLowerCase(),
      tokenName: tokenCreatedLog.tokenName as string,
      tokenSymbol: tokenCreatedLog.tokenSymbol as string,
      tokenImage: tokenCreatedLog.tokenImage as string,
      poolHook: (tokenCreatedLog.poolHook as string).toLowerCase(),
      poolId: tokenCreatedLog.poolId as string,
      pairedToken: (tokenCreatedLog.pairedToken as string).toLowerCase(),
      locker: (tokenCreatedLog.locker as string).toLowerCase(),
      mevModule: (tokenCreatedLog.mevModule as string).toLowerCase(),
      rewardRecipients,
      rewardBps,
    };
  } catch (err) {
    console.error("[verifyOnChain] Error:", err);
    return { error: err instanceof Error ? err.message : "On-chain verification failed" };
  }
}
