/**
 * Server-side verification of a Clanker-on-Arbitrum deploy.
 *
 * Trust boundary (financial product): the client may CLAIM chainId/protocol/token,
 * but we re-derive everything from the actual Arbitrum tx — the deploy must have
 * called the real Clanker factory, been signed by the user, and created the
 * claimed token. chainId=42161 / protocol="clanker" are CONCLUSIONS of this
 * verification, never inputs trusted from the request body.
 *
 * Read logic ported from the verified scripts (econ-and-poolkey.mjs / verify-token.mjs).
 */
import {
  createPublicClient,
  http,
  decodeEventLog,
  parseAbiItem,
  getAddress,
  erc20Abi,
  type Hex,
  type Address,
} from "viem";
import { arbitrum } from "viem/chains";
import { CLANKER_ARBITRUM } from "@/lib/launch/clankerFees";

export interface ClankerOnChainDeployment {
  chainId: 42161;
  protocol: "clanker";
  tokenAddress: Address;
  msgSender: Address;
  name: string;
  symbol: string;
  poolId: Hex;
  pairedToken: Address;
  poolHook: Address;
  locker: Address;
}

const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;

function arbitrumClient() {
  const rpc =
    process.env.ARBITRUM_RPC_URL ||
    (process.env.ALCHEMY_API_KEY
      ? `https://arb-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}`
      : "https://arb1.arbitrum.io/rpc");
  return createPublicClient({ chain: arbitrum, transport: http(rpc) });
}

const initializeEvent = parseAbiItem(
  "event Initialize(bytes32 indexed id, address indexed currency0, address indexed currency1, uint24 fee, int24 tickSpacing, address hooks, uint160 sqrtPriceX96, int24 tick)",
);

export async function verifyClankerDeploymentOnChain(
  txHash: Hex,
  allowedDeployers: string[],
  claimedToken: string,
): Promise<ClankerOnChainDeployment | { error: string }> {
  try {
    if (!ADDRESS_RE.test(claimedToken)) return { error: "Invalid token address" };
    const allowed = new Set<string>();
    for (const a of allowedDeployers) {
      if (typeof a === "string" && ADDRESS_RE.test(a)) allowed.add(a.toLowerCase());
    }
    if (allowed.size === 0) return { error: "No verified deployer wallets provided" };

    const client = arbitrumClient();
    const receipt = await client.getTransactionReceipt({ hash: txHash });
    if (!receipt || receipt.status !== "success") {
      return { error: "Transaction failed or not found on Arbitrum" };
    }

    const tx = await client.getTransaction({ hash: txHash });

    // 1) Signed by the user.
    const from = tx.from.toLowerCase();
    if (!allowed.has(from)) {
      return { error: `Transaction sender ${tx.from} is not a wallet linked to this user.` };
    }

    // 2) Went to the real Clanker factory → this is genuinely a Clanker deploy.
    if (!tx.to || tx.to.toLowerCase() !== CLANKER_ARBITRUM.factory.toLowerCase()) {
      return { error: "Transaction did not call the Clanker factory on Arbitrum." };
    }

    // 3) The claimed token's pool was initialized in this tx (proves the token).
    const claimed = claimedToken.toLowerCase();
    let poolId: Hex | undefined;
    let pairedToken: Address | undefined;
    let poolHook: Address | undefined;
    for (const log of receipt.logs) {
      try {
        const d = decodeEventLog({ abi: [initializeEvent], data: log.data, topics: log.topics });
        if (d.eventName !== "Initialize") continue;
        const c0 = (d.args.currency0 as string).toLowerCase();
        const c1 = (d.args.currency1 as string).toLowerCase();
        if (c0 === claimed || c1 === claimed) {
          poolId = d.args.id as Hex;
          pairedToken = getAddress(c0 === claimed ? c1 : c0);
          poolHook = getAddress(d.args.hooks as string);
          break;
        }
      } catch {
        // not an Initialize log
      }
    }
    if (!poolId || !pairedToken || !poolHook) {
      return { error: "Claimed token's pool was not initialized in this transaction." };
    }

    // 4) Read the live token metadata.
    const token = getAddress(claimedToken);
    const [name, symbol] = await Promise.all([
      client.readContract({ address: token, abi: erc20Abi, functionName: "name" }),
      client.readContract({ address: token, abi: erc20Abi, functionName: "symbol" }),
    ]);

    // Return addresses LOWERCASED to match the rest of the app's convention
    // (Base path lowercases; all reads use LOWER(token_address)). Storing
    // checksummed here would defeat the tokenAddress UNIQUE guard and break FKs.
    return {
      chainId: 42161,
      protocol: "clanker",
      tokenAddress: token.toLowerCase() as Address,
      msgSender: from.toLowerCase() as Address,
      name: name as string,
      symbol: symbol as string,
      poolId,
      pairedToken: pairedToken.toLowerCase() as Address,
      poolHook: poolHook.toLowerCase() as Address,
      locker: CLANKER_ARBITRUM.lpLocker.toLowerCase() as Address,
    };
  } catch (e) {
    return { error: `Clanker verification failed: ${e instanceof Error ? e.message : String(e)}` };
  }
}
