/**
 * On-chain metadata lookup for imported tokens.
 *
 * Uses Alchemy's Enhanced API to resolve the information DexScreener
 * doesn't give us: deployer address, decimals, creation tx hash, and
 * creation block number. Falls back gracefully on any failure — the
 * import flow stays usable even if Alchemy rate-limits or returns an
 * empty response.
 *
 * Deployer resolution strategy:
 *   1. alchemy_getAssetTransfers to find the first ERC-20 Transfer
 *      where `from = 0x0` (the initial mint). This is almost always
 *      in the same tx as the contract's constructor.
 *   2. eth_getTransactionByHash on that tx — `from` is the signing EOA.
 *   3. When `to` is the ERC-4337 EntryPoint
 *      (0x0000000071727de22e5e9d8baf0edac6f37da032), the returned
 *      `deployer` is a bundler, not the real user. We flag this so the
 *      caller can decide to hide it from the UI. Decoding the actual
 *      UserOp sender is possible but adds code we don't need yet.
 */

// Known ERC-4337 EntryPoint addresses on Base. When tx.to matches one of
// these, the actual user is the UserOp's `sender`, not tx.from (which is
// the bundler). We decode it from the UserOperationEvent log emitted by
// the EntryPoint.
const ENTRY_POINTS = new Set<string>([
  "0x0000000071727de22e5e9d8baf0edac6f37da032", // v0.7
  "0x5ff137d4b0fdcd49dca30c7cf57e578a026d2789", // v0.6
]);

// keccak256("UserOperationEvent(bytes32,address,address,uint256,bool,uint256,uint256)")
// Same signature across 0.6 and 0.7. topic[2] is the `sender` (indexed).
const USER_OPERATION_EVENT_TOPIC =
  "0x49628fd1471006c1482da88028e9ce4dbb080b815c9b0344d39e5a8e6ec1419f";

function topicToAddress(topic: string): string | null {
  // Indexed address topics are left-padded to 32 bytes. Take the last 20.
  if (typeof topic !== "string" || topic.length !== 66) return null;
  return "0x" + topic.slice(-40).toLowerCase();
}

function rpcUrl(): string | null {
  const key = process.env.ALCHEMY_API_KEY;
  if (process.env.RPC_URL) return process.env.RPC_URL;
  if (key) return `https://base-mainnet.g.alchemy.com/v2/${key}`;
  return null;
}

async function rpc<T>(method: string, params: unknown[]): Promise<T | null> {
  const url = rpcUrl();
  if (!url) return null;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      // short revalidate — on-chain creation info never changes, cache it.
      next: { revalidate: 60 * 60 * 24 },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { result?: T; error?: unknown };
    return data.result ?? null;
  } catch {
    return null;
  }
}

export interface OnChainTokenInfo {
  /** EOA that signed the creation tx. For ERC-4337 deploys this will be
      a bundler; see `isErc4337Bundler`. */
  deployerAddress: string | null;
  /** true when the creation tx targeted the ERC-4337 EntryPoint, meaning
      `deployerAddress` is a bundler rather than the user's wallet. */
  isErc4337Bundler: boolean;
  /** Recipient of the initial mint. Often the creator's admin address
      or the LP — useful as a secondary signal when the deployer is a
      bundler. */
  firstMintRecipient: string | null;
  /** Block number of the creation tx (as bigint — Drizzle stores it as
      bigint on deployed_tokens.block_number). */
  blockNumber: bigint | null;
  /** Hash of the creation tx. */
  txHash: string | null;
  /** ERC-20 decimals reported by the Transfer log's raw contract. 18
      for the vast majority of tokens; fall back to 18 if unknown. */
  decimals: number | null;
}

export async function fetchOnChainTokenInfo(
  tokenAddress: string,
): Promise<OnChainTokenInfo> {
  const addr = tokenAddress.toLowerCase();
  const empty: OnChainTokenInfo = {
    deployerAddress: null,
    isErc4337Bundler: false,
    firstMintRecipient: null,
    blockNumber: null,
    txHash: null,
    decimals: null,
  };

  // 1. First mint transfer — from 0x0.
  const transfers = await rpc<{
    transfers?: Array<{
      hash?: string;
      to?: string;
      blockNum?: string;
      rawContract?: { decimal?: string };
    }>;
  }>("alchemy_getAssetTransfers", [
    {
      fromBlock: "0x0",
      toBlock: "latest",
      contractAddresses: [addr],
      category: ["erc20"],
      fromAddress: "0x0000000000000000000000000000000000000000",
      order: "asc",
      maxCount: "0x1",
      withMetadata: false,
    },
  ]);
  const firstMint = transfers?.transfers?.[0];
  if (!firstMint?.hash) return empty;

  const hexBlock = firstMint.blockNum ?? null;
  const decimalsHex = firstMint.rawContract?.decimal ?? null;

  // 2. Pull the creation tx to get the signer EOA.
  const tx = await rpc<{
    from?: string;
    to?: string | null;
    blockNumber?: string;
  }>("eth_getTransactionByHash", [firstMint.hash]);
  if (!tx) {
    // We have hash + block from the transfer result, but no sender info.
    return {
      ...empty,
      txHash: firstMint.hash,
      blockNumber: hexBlock ? BigInt(hexBlock) : null,
      firstMintRecipient: firstMint.to?.toLowerCase() ?? null,
      decimals: decimalsHex ? parseInt(decimalsHex, 16) : null,
    };
  }

  const txFrom = tx.from?.toLowerCase() ?? null;
  const txTo = typeof tx.to === "string" ? tx.to.toLowerCase() : null;
  const isBundler = !!txTo && ENTRY_POINTS.has(txTo);

  // 3. ERC-4337 case: tx.from is a bundler. Pull the receipt and
  //    extract the UserOperationEvent's `sender` (indexed topic 2) —
  //    that's the user's smart account, which is what viewers (and
  //    e.g. CoinGecko) call "the deployer".
  let smartAccountSender: string | null = null;
  if (isBundler) {
    const receipt = await rpc<{
      logs?: Array<{ address?: string; topics?: string[] }>;
    }>("eth_getTransactionReceipt", [firstMint.hash]);
    const uopLog = (receipt?.logs ?? []).find(
      (l) =>
        (l.topics?.[0] ?? "").toLowerCase() === USER_OPERATION_EVENT_TOPIC &&
        (l.address ?? "").toLowerCase() === txTo,
    );
    if (uopLog && uopLog.topics && uopLog.topics.length >= 3) {
      smartAccountSender = topicToAddress(uopLog.topics[2]);
    }
  }

  return {
    // Prefer the decoded smart-account sender over the bundler EOA when
    // we have it. For non-ERC-4337 deploys, tx.from is the real deployer.
    deployerAddress: smartAccountSender ?? txFrom,
    isErc4337Bundler: isBundler,
    firstMintRecipient: firstMint.to?.toLowerCase() ?? null,
    blockNumber: hexBlock ? BigInt(hexBlock) : null,
    txHash: firstMint.hash,
    decimals: decimalsHex ? parseInt(decimalsHex, 16) : null,
  };
}
