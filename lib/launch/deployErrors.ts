import type { Hex } from "viem";

/**
 * A deploy that failed after its transaction was broadcast. It may still mine (and mint), so callers must
 * treat the outcome as unknown, never as a safe-to-retry failure. Carries the hash so it can be checked on-chain.
 */
export class DeployAfterBroadcastError extends Error {
  readonly txHash: Hex;
  constructor(txHash: Hex, cause: unknown) {
    super(`Deploy failed after broadcast (tx ${txHash}): ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
    this.name = "DeployAfterBroadcastError";
    this.txHash = txHash;
  }
}

/** The broadcast hash on a DeployAfterBroadcastError (duck-typed, so it survives module mocks and copies). */
export function broadcastTxHash(err: unknown): Hex | null {
  if (err instanceof DeployAfterBroadcastError) return err.txHash;
  if (err instanceof Error && err.name === "DeployAfterBroadcastError") {
    const h = (err as { txHash?: unknown }).txHash;
    if (typeof h === "string" && /^0x[0-9a-fA-F]{64}$/.test(h)) return h as Hex;
  }
  return null;
}

const TIMEOUT_NAMES = new Set(["TimeoutError", "WaitForTransactionReceiptTimeoutError", "AbortError"]);
const TIMEOUT_RE = /timed? ?out|timeout|ETIMEDOUT/i;

/**
 * Whether a timeout anywhere in the error's cause chain (viem `cause`, Clanker SDK `error`). A timed-out RPC
 * send may still have reached the node, so it's an unknown outcome too.
 */
export function isTimeoutError(err: unknown): boolean {
  const seen = new Set<unknown>();
  for (let e: unknown = err; e && typeof e === "object" && !seen.has(e); ) {
    seen.add(e);
    const x = e as { name?: unknown; message?: unknown; shortMessage?: unknown; code?: unknown; cause?: unknown; error?: unknown };
    if (typeof x.name === "string" && TIMEOUT_NAMES.has(x.name)) return true;
    for (const t of [x.message, x.shortMessage, x.code]) if (typeof t === "string" && TIMEOUT_RE.test(t)) return true;
    e = x.cause ?? x.error;
  }
  return false;
}
