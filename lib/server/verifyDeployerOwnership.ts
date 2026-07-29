/**
 * Server-side proof that the caller actually deployed the token they're trying to
 * save — read from on-chain truth, never trusted from the request body.
 *
 * Why this exists: /api/save-deployment writes the DB "creator" from the caller's
 * own wallet. A token's address and its deploy tx are PUBLIC on-chain, so without
 * this check any authenticated wallet could POST someone else's not-yet-saved
 * ("orphan") coin and be recorded as its creator. This binds the save to the
 * on-chain deploy: the caller must have SENT the deploy tx, and that tx must be
 * the one that created THIS token.
 *
 * The proof is two facts from the deploy transaction's receipt:
 *   1. receipt.from === caller  → the caller sent the deploy tx
 *   2. the token was MINTED in that tx (a `Transfer(from = 0x0)` log emitted by
 *      the token) → that tx actually CREATED this token, not merely interacted
 *      with it. This is the fix for the weaker "any token log" check: an attacker
 *      can `approve()` an orphan token from their own wallet (from = attacker, a
 *      log from the token) but cannot produce its initial mint — the mint only
 *      happens once, in the real creation tx.
 * An attacker fails (1) if they replay the victim's public tx, and fails (2) if
 * they pair the victim's token with any of their own transactions.
 */
import { createPublicClient, http, getAddress } from "viem";
import { getChain } from "@/lib/chains/registry";

/** keccak256("Transfer(address,address,uint256)") — ERC-20/721 Transfer topic0. */
const TRANSFER_TOPIC =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
/** 32-byte zero — the `from` topic of a mint (Transfer from the zero address). */
const ZERO_TOPIC = "0x" + "0".repeat(64);

export interface MinimalReceipt {
  from: string;
  logs: { address: string; topics: readonly string[] }[];
}

export interface OwnershipResult {
  ok: boolean;
  /** The matched deploy-tx sender (lowercased), present when ok=true. This is the
   *  real on-chain deployer/admin and should be persisted as such — it may be a
   *  non-primary linked wallet, not `verifiedUser.walletAddress`. */
  signer?: string;
  /** Present when ok=false: why it failed (for logs, not user-facing). */
  reason?: string;
  /** True when we could NOT determine ownership (RPC read failed) — the caller
   *  should return a retryable status, not a hard 403. */
  retryable?: boolean;
}

/**
 * Pure ownership predicate over a deploy-tx receipt. No I/O — unit tested directly.
 */
export function isDeployerOfToken(
  receipt: MinimalReceipt | null | undefined,
  tokenAddress: string,
  // The set of wallets that count as "the caller" — a Privy user's SIWE-linked
  // wallets. The deploy hook may sign with any of them, not just the primary.
  callers: string[],
): OwnershipResult {
  if (!receipt) return { ok: false, reason: "no deploy-tx receipt" };
  const from = receipt.from?.toLowerCase();
  const allowed = new Set(callers.map((c) => c.toLowerCase()));
  if (!from || !allowed.has(from)) {
    return { ok: false, reason: "caller is not the deploy-tx sender" };
  }
  const token = tokenAddress.toLowerCase();
  // Require the token's INITIAL MINT in this tx (Transfer from 0x0), not merely
  // any log from it — a plain interaction like approve() would emit a log too.
  const mintedHere = (receipt.logs ?? []).some(
    (l) =>
      l.address?.toLowerCase() === token &&
      l.topics?.[0]?.toLowerCase() === TRANSFER_TOPIC &&
      l.topics?.[1]?.toLowerCase() === ZERO_TOPIC,
  );
  if (!mintedHere) {
    return { ok: false, reason: "deploy tx did not mint/create this token" };
  }
  return { ok: true, signer: from };
}

function client(chainId: number) {
  const c = getChain(chainId);
  return createPublicClient({ chain: c.viemChain, transport: http(c.rpcUrl, { timeout: 15_000 }) });
}

/** Default on-chain receipt reader (viem). Overridable in tests. */
async function defaultGetReceipt(txHash: string, chainId: number): Promise<MinimalReceipt> {
  const r = await client(chainId).getTransactionReceipt({ hash: txHash as `0x${string}` });
  return { from: r.from, logs: r.logs.map((l) => ({ address: l.address, topics: l.topics })) };
}

/**
 * Read the deploy tx receipt on-chain and verify the caller owns the token.
 * Returns `{ ok:false, retryable:true }` when the receipt can't be read (RPC error
 * or not-yet-propagated right after deploy) so the caller can return a retryable
 * status instead of a false 403 — the legit save simply retries once the node
 * catches up. A genuine ownership mismatch is `{ ok:false, retryable:false }`.
 */
export async function verifyDeployerOwnership(
  tokenAddress: string,
  txHash: string,
  callers: string[],
  chainId: number,
  // Injectable receipt reader (tests supply a fake). Defaults to a viem RPC read.
  getReceipt: (hash: string, chainId: number) => Promise<MinimalReceipt> = defaultGetReceipt,
): Promise<OwnershipResult> {
  if (!callers || callers.length === 0) {
    return { ok: false, retryable: false, reason: "no caller wallet" };
  }
  let receipt: MinimalReceipt;
  try {
    receipt = await getReceipt(txHash, chainId);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, retryable: true, reason: `receipt read failed: ${msg}` };
  }
  // Normalize the token address through getAddress so a malformed input surfaces
  // as a deterministic failure rather than a silent mismatch.
  let normalizedToken: string;
  try {
    normalizedToken = getAddress(tokenAddress);
  } catch {
    return { ok: false, retryable: false, reason: "invalid token address" };
  }
  return isDeployerOfToken(receipt, normalizedToken, callers);
}
