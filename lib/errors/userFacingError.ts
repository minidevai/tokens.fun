/**
 * The single mapper from a wallet/contract failure to a string a human can act on.
 *
 * WHY THIS EXISTS: every on-chain surface used to render `err.message` directly.
 * On viem, `Error.message` is not a sentence — it is a formatted report:
 * shortMessage + metaMessages ("Contract Call:" / "Request Arguments:" including
 * the FULL calldata) + "Details:" + "Docs:" + "Version:". The Clanker claim path
 * batches through Multicall3 `aggregate3`, so that calldata is kilobytes of hex.
 * Users saw the whole thing in the Claim Rewards card.
 *
 * POLICY: a small set of failures the user can actually do something about gets a
 * specific message. Everything else — reverts, decode failures, RPC internals —
 * collapses to GENERIC_ERROR. A revert reason is not actionable by a human and
 * the raw form leaks calldata, sender, and contract addresses into the DOM.
 *
 * DETECTION IS STRUCTURED, NOT STRING-MATCHED: we walk viem's error `cause` chain
 * and match on viem's own error classes, plus the EIP-1193 / JSON-RPC standard
 * `code` numbers for the bare objects injected wallets throw. The one narrow
 * message probe (insufficient funds) exists because wallet providers phrase that
 * case in prose rather than a typed error, and it is the highest-value mapping we
 * have — it is checked against the SHORT message only, never the full dump.
 *
 * Callers must not append the raw error. If you need the detail, `console.error`
 * it: that is what the browser console is for.
 */
import {
  BaseError,
  ChainDisconnectedError,
  ChainMismatchError,
  InsufficientFundsError,
  NonceTooLowError,
  ResourceUnavailableRpcError,
  SwitchChainError,
  TimeoutError,
  TransactionNotFoundError,
  UserRejectedRequestError,
  WaitForTransactionReceiptTimeoutError,
} from "viem";

export const GENERIC_ERROR = "Something went wrong. Please try again.";

const CANCELLED = "You cancelled the transaction in your wallet.";
const NO_GAS =
  "Your wallet doesn't have enough ETH to cover gas. Add a little ETH and try again.";
const WRONG_NETWORK =
  "Your wallet is on the wrong network. Switch networks and try again.";
const NETWORK_HICCUP = "Network hiccup. Please try again in a moment.";
const STILL_PENDING =
  "A previous transaction is still pending. Wait a moment and try again.";
const NOT_CONFIRMED =
  "Your transaction was sent but hasn't confirmed yet. Check your wallet before retrying.";

/**
 * Every string this module can produce. Downstream mappers (e.g. CreateSection's
 * `friendlyLaunchError`) use `isUserFacingError` to pass these through untouched
 * instead of re-parsing them — a second substring pass would turn "You cancelled
 * the transaction in your wallet." back into generic retry copy.
 */
export const USER_FACING_MESSAGES: readonly string[] = [
  GENERIC_ERROR,
  CANCELLED,
  NO_GAS,
  WRONG_NETWORK,
  NETWORK_HICCUP,
  STILL_PENDING,
  NOT_CONFIRMED,
];

/** Exact membership, not a substring guess. */
export function isUserFacingError(text?: string | null): boolean {
  return !!text && USER_FACING_MESSAGES.includes(text);
}

/**
 * EIP-1193 provider codes + the JSON-RPC codes wallets reuse. Injected wallets
 * throw bare `{ code, message }` objects that never reach a viem class.
 */
const PROVIDER_CODES: Record<number, string> = {
  4001: CANCELLED, // EIP-1193 userRejectedRequest
  4901: WRONG_NETWORK, // chainDisconnected
  4902: WRONG_NETWORK, // unrecognizedChainId
  [-32002]: STILL_PENDING, // resource unavailable / request already pending
  [-32003]: STILL_PENDING, // transaction rejected by the node
  [-32005]: NETWORK_HICCUP, // limit exceeded / rate limited
};

/** The one prose probe. Scoped to a single short line, never the full dump. */
function looksLikeInsufficientFunds(shortText: string): boolean {
  const t = shortText.toLowerCase();
  return (
    t.includes("insufficient funds") ||
    t.includes("exceeds the balance") ||
    t.includes("not enough funds")
  );
}

function codeOf(err: unknown): number | undefined {
  if (typeof err !== "object" || err === null) return undefined;
  const code = (err as { code?: unknown }).code;
  return typeof code === "number" ? code : undefined;
}

/**
 * Every link in the `cause` chain, outermost first.
 *
 * Wallet connectors nest. Privy's `formatConnectorError` wraps a codeless wallet
 * error as `new PrivyConnectorError("Unknown connector error", original)` and
 * `PrivyError` keeps it via `this.cause = original`; viem then wraps THAT in an
 * UnknownRpcError inside a TransactionExecutionError. Checking only the error and
 * its direct cause left the actual "User rejected the request" two levels out of
 * reach, so a deliberate cancel rendered as GENERIC_ERROR.
 *
 * Bounded and cycle-guarded: a malformed chain must not hang the UI thread.
 */
function* causeChain(err: unknown, maxDepth = 16): Generator<unknown> {
  const seen = new Set<unknown>();
  let current = err;
  for (let depth = 0; depth < maxDepth; depth++) {
    if (current === undefined || current === null) return;
    if (typeof current === "object") {
      if (seen.has(current)) return;
      seen.add(current);
    }
    yield current;
    if (typeof current !== "object") return;
    current = (current as { cause?: unknown }).cause;
  }
}

/**
 * The text this link may be probed with. viem errors expose `shortMessage`; their
 * `message` is the dump this module exists to stop, and probing it would match on
 * calldata and revert reasons. Non-viem links only have `message`.
 */
function probeTextOf(err: unknown): string {
  if (err instanceof BaseError) return err.shortMessage ?? "";
  if (err instanceof Error) return err.message;
  return "";
}

/** First actionable signal anywhere in the chain — a code, or one of the narrow prose probes. */
function scanChain(err: unknown): string | undefined {
  for (const link of causeChain(err)) {
    const code = codeOf(link);
    if (code !== undefined && PROVIDER_CODES[code]) return PROVIDER_CODES[code];

    const text = probeTextOf(link);
    if (!text) continue;
    if (looksLikeInsufficientFunds(text)) return NO_GAS;

    const lower = text.toLowerCase();
    if (
      lower.includes("user rejected") ||
      lower.includes("user denied") ||
      lower.includes("rejected the request")
    )
      return CANCELLED;
    if (lower.includes("failed to fetch") || lower.includes("networkerror"))
      return NETWORK_HICCUP;
  }
  return undefined;
}

/**
 * Map any thrown value to a user-facing sentence.
 *
 * @param opts.passthrough Return `err` verbatim when it is already a
 *   user-facing string we wrote ourselves. Use ONLY for messages that carry
 *   recovery detail the user needs, e.g. the deployed-but-unsaved case where the
 *   coin is live on-chain and the message holds the token address and tx hash.
 *   Collapsing that one makes the user launch a duplicate coin.
 */
export function toUserFacingError(
  err: unknown,
  opts?: { passthrough?: boolean },
): string {
  if (opts?.passthrough && typeof err === "string" && err.trim()) return err;

  if (err instanceof BaseError) {
    // walk() searches the whole cause chain: a wallet rejection arrives wrapped
    // in a TransactionExecutionError, so an `instanceof` on the outer error misses it.
    if (err.walk((e) => e instanceof UserRejectedRequestError)) return CANCELLED;
    if (err.walk((e) => e instanceof InsufficientFundsError)) return NO_GAS;
    if (
      err.walk(
        (e) =>
          e instanceof ChainMismatchError ||
          e instanceof ChainDisconnectedError ||
          e instanceof SwitchChainError,
      )
    )
      return WRONG_NETWORK;
    if (err.walk((e) => e instanceof WaitForTransactionReceiptTimeoutError))
      return NOT_CONFIRMED;
    if (err.walk((e) => e instanceof TransactionNotFoundError)) return NOT_CONFIRMED;
    if (
      err.walk(
        (e) =>
          e instanceof NonceTooLowError || e instanceof ResourceUnavailableRpcError,
      )
    )
      return STILL_PENDING;
    if (err.walk((e) => e instanceof TimeoutError)) return NETWORK_HICCUP;

    // No viem class matched. The signal may still be a code or a provider's prose
    // several links down, where a connector re-wrapped it — scan the whole chain
    // before giving up. Falls back to GENERIC so nothing leaks.
    return scanChain(err) ?? GENERIC_ERROR;
  }

  // Not a viem error: bare provider objects and plain Errors, which nest just as
  // deeply once a connector has been through them.
  return scanChain(err) ?? GENERIC_ERROR;
}
