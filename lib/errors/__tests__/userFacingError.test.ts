/**
 * Guards the one invariant every wallet/contract error surface depends on: a
 * user never sees a viem dump.
 *
 * viem's `Error.message` is a formatted multi-paragraph report (shortMessage +
 * "Contract Call:" / "Request Arguments:" with the FULL calldata + "Docs:" +
 * "Version:"). The Clanker claim path batches through Multicall3 `aggregate3`,
 * so that calldata is kilobytes of hex — which is exactly what shipped to users
 * in the Claim Rewards card. These tests fail if anyone reintroduces
 * `e.message` as the user-facing string.
 */
import { describe, it, expect } from "vitest";
import {
  BaseError,
  ChainMismatchError,
  ContractFunctionExecutionError,
  ContractFunctionRevertedError,
  InsufficientFundsError,
  NonceTooLowError,
  RawContractError,
  ResourceUnavailableRpcError,
  SwitchChainError,
  TimeoutError,
  TransactionExecutionError,
  UserRejectedRequestError,
  WaitForTransactionReceiptTimeoutError,
} from "viem";
import {
  GENERIC_ERROR,
  isUserFacingError,
  toUserFacingError,
  USER_FACING_MESSAGES,
} from "@/lib/errors/userFacingError";

/** A revert whose selector isn't on the ABI — the screenshot's error, verbatim shape. */
function multicallRevertDump() {
  const abi = [
    {
      type: "function",
      name: "aggregate3",
      inputs: [{ name: "calls", type: "bytes[]" }],
      outputs: [],
      stateMutability: "payable",
    },
  ] as const;
  const raw = new RawContractError({ data: `0x${"00".repeat(800)}` });
  const reverted = new ContractFunctionRevertedError({
    abi,
    functionName: "aggregate3",
    message: raw.message,
    data: raw.data as undefined,
  });
  return new ContractFunctionExecutionError(reverted, {
    abi,
    functionName: "aggregate3",
    args: [[`0x${"ab".repeat(2000)}`]],
    contractAddress: "0xcA11bde05977b3631167028862bE2a173976CA11",
    sender: "0x1111111111111111111111111111111111111111",
  });
}

describe("toUserFacingError", () => {
  it("collapses the Multicall3 revert dump to the generic message", () => {
    const err = multicallRevertDump();
    // Precondition: the raw message really is a dump. If viem ever stops doing
    // this, the bug is gone and this test should be revisited, not deleted.
    expect(err.message.length).toBeGreaterThan(1000);

    expect(toUserFacingError(err)).toBe(GENERIC_ERROR);
  });

  it("never leaks hex, calldata, addresses, or viem plumbing for any input", () => {
    const inputs: unknown[] = [
      multicallRevertDump(),
      new TransactionExecutionError(multicallRevertDump(), {
        account: { address: "0x1111111111111111111111111111111111111111", type: "json-rpc" },
      }),
      new Error("execution reverted: 0xdeadbeef"),
      new Error(`0x${"00".repeat(500)}`),
      "raw string blow-up",
      null,
      undefined,
      { weird: "object" },
    ];

    for (const input of inputs) {
      const out = toUserFacingError(input);
      expect(out).not.toMatch(/0x[0-9a-f]{8}/i);
      expect(out).not.toContain("Version:");
      expect(out).not.toContain("Contract Call:");
      expect(out).not.toContain("Request Arguments:");
      expect(out).not.toContain("viem");
      expect(out).not.toContain("\n");
      expect(out.length).toBeLessThanOrEqual(160);
    }
  });

  it("names the wallet rejection, even nested inside a TransactionExecutionError", () => {
    const rejected = new UserRejectedRequestError(
      new Error("User denied transaction signature."),
    );
    const wrapped = new TransactionExecutionError(rejected, {
      account: { address: "0x1111111111111111111111111111111111111111", type: "json-rpc" },
    });

    expect(toUserFacingError(rejected)).toMatch(/cancell?ed/i);
    expect(toUserFacingError(wrapped)).toMatch(/cancell?ed/i);
  });

  it("names insufficient gas funds", () => {
    const err = new InsufficientFundsError({ cause: new BaseError("insufficient funds for gas") });
    expect(toUserFacingError(err)).toMatch(/ETH/);
    expect(toUserFacingError(err)).not.toBe(GENERIC_ERROR);
  });

  it("names the wrong-network case", () => {
    const mismatch = new ChainMismatchError({
      chain: { id: 8453, name: "Base" } as never,
      currentChainId: 1,
    });
    expect(toUserFacingError(mismatch)).toMatch(/network/i);
    expect(toUserFacingError(new SwitchChainError(new Error("nope")))).toMatch(/network/i);
  });

  it("names network hiccups", () => {
    expect(toUserFacingError(new TimeoutError({ body: {}, url: "https://rpc" }))).toMatch(
      /try again/i,
    );
    expect(
      toUserFacingError(new WaitForTransactionReceiptTimeoutError({ hash: "0xabc" })),
    ).toMatch(/confirm/i);
  });

  it("names a pending/conflicting transaction", () => {
    expect(toUserFacingError(new NonceTooLowError({ cause: new BaseError("nonce too low") }))).toMatch(
      /pending/i,
    );
    expect(toUserFacingError(new ResourceUnavailableRpcError(new Error("already pending")))).toMatch(
      /pending/i,
    );
  });

  it("maps EIP-1193 provider codes from plain (non-viem) wallet errors", () => {
    // Injected wallets throw bare objects, not viem classes. 4001 is the
    // EIP-1193 standard code for user rejection.
    expect(toUserFacingError({ code: 4001, message: "User denied transaction signature" })).toMatch(
      /cancell?ed/i,
    );
    expect(toUserFacingError({ code: 4902, message: "Unrecognized chain ID" })).toMatch(/network/i);
    expect(toUserFacingError({ code: -32002, message: "Already processing" })).toMatch(/pending/i);
  });

  it("recognises insufficient funds from a plain provider message", () => {
    // Wallet providers phrase this in the message, not a typed class.
    expect(toUserFacingError(new Error("insufficient funds for intrinsic transaction cost"))).toMatch(
      /ETH/,
    );
  });

  it("falls back to generic for anything unrecognised", () => {
    expect(toUserFacingError(new Error("boom"))).toBe(GENERIC_ERROR);
    expect(toUserFacingError(new Error(""))).toBe(GENERIC_ERROR);
    expect(toUserFacingError(undefined)).toBe(GENERIC_ERROR);
  });

  it("accepts an already-user-facing string unchanged via passthrough", () => {
    // The deployed-but-unsaved recovery message carries the live token address
    // and tx hash. Collapsing it to "try again" makes the user launch a
    // DUPLICATE coin — see hooks/useClankerDeployment.ts.
    const recovery =
      "Token deployed on-chain (0xabc) but failed to save (500). Your coin is live — don't launch again.";
    expect(toUserFacingError(recovery, { passthrough: true })).toBe(recovery);
    // Without passthrough, an unrecognised string is still collapsed.
    expect(toUserFacingError(recovery)).toBe(GENERIC_ERROR);
  });

  it("declares every message it can emit, so downstream mappers can pass them through", () => {
    // Regression guard: CreateSection's friendlyLaunchError re-parses launch
    // errors. Without this list it substring-matches "You cancelled the
    // transaction in your wallet." into generic retry copy and the specific
    // reason is lost.
    const emitted = [
      toUserFacingError(new UserRejectedRequestError(new Error("denied"))),
      toUserFacingError(new InsufficientFundsError({ cause: new BaseError("x") })),
      toUserFacingError(new SwitchChainError(new Error("x"))),
      toUserFacingError(new TimeoutError({ body: {}, url: "https://rpc" })),
      toUserFacingError(new NonceTooLowError({ cause: new BaseError("x") })),
      toUserFacingError(new WaitForTransactionReceiptTimeoutError({ hash: "0xabc" })),
      toUserFacingError(new Error("boom")),
    ];

    for (const msg of emitted) {
      expect(USER_FACING_MESSAGES).toContain(msg);
      expect(isUserFacingError(msg)).toBe(true);
    }
    expect(isUserFacingError("some other error")).toBe(false);
    expect(isUserFacingError(null)).toBe(false);
  });
});

/**
 * Privy buries the wallet's own error two levels down.
 *
 * `formatConnectorError` (react-auth) is:
 *   e instanceof PrivyConnectorError ? e
 *   : e?.code                        ? new PrivyProviderRpcError(e)   // keeps .code
 *   : new PrivyConnectorError("Unknown connector error", e)           // DROPS .code
 *
 * and `PrivyError`'s constructor does `t instanceof Error && (this.cause = t)`.
 * So a wallet that rejects WITHOUT an EIP-1193 code (which is what produced the
 * "An unknown RPC error occurred. … Details: Unknown connector error" dump on the
 * Claim card) still carries the real rejection as `.cause.cause`. Reading only the
 * top two levels reports GENERIC_ERROR and the user is told "something went wrong"
 * for a button they cancelled on purpose.
 */
class PrivyConnectorErrorLike extends Error {
  readonly type = "wallet_error";
  constructor(message: string, cause?: unknown) {
    super(message);
    if (cause instanceof Error) this.cause = cause;
  }
}

describe("toUserFacingError — errors buried by the Privy connector", () => {
  it("reads a rejection the connector stripped the code from", () => {
    const walletSaidNo = new Error("User rejected the request.");
    const connector = new PrivyConnectorErrorLike("Unknown connector error", walletSaidNo);
    const err = new TransactionExecutionError(connector as unknown as BaseError, { account: null });

    expect(toUserFacingError(err)).toBe("You cancelled the transaction in your wallet.");
  });

  it("reads an EIP-1193 code the connector nested out of reach", () => {
    const coded = Object.assign(new Error("nope"), { code: 4001 });
    const connector = new PrivyConnectorErrorLike("Unknown connector error", coded);
    const err = new TransactionExecutionError(connector as unknown as BaseError, { account: null });

    expect(toUserFacingError(err)).toBe("You cancelled the transaction in your wallet.");
  });

  it("reads a nested out-of-gas the same way", () => {
    const broke = new Error("insufficient funds for gas * price + value");
    const connector = new PrivyConnectorErrorLike("Unknown connector error", broke);
    const err = new TransactionExecutionError(connector as unknown as BaseError, { account: null });

    expect(toUserFacingError(err)).toBe(
      "Your wallet doesn't have enough ETH to cover gas. Add a little ETH and try again.",
    );
  });

  it("still collapses a buried error carrying no actionable signal", () => {
    // "Unknown connector error" alone is NOT evidence of a cancel — the connector
    // emits it for locked wallets and blocked popups too. Guessing CANCELLED here
    // would tell a user they cancelled when they didn't.
    const connector = new PrivyConnectorErrorLike("Unknown connector error", new Error("???"));
    const err = new TransactionExecutionError(connector as unknown as BaseError, { account: null });

    expect(toUserFacingError(err)).toBe(GENERIC_ERROR);
  });

  it("never renders the dump, however deep the chain runs", () => {
    let err: Error = multicallRevertDump();
    for (let i = 0; i < 12; i++) err = new PrivyConnectorErrorLike(`layer ${i}`, err);

    const msg = toUserFacingError(err);
    expect(USER_FACING_MESSAGES).toContain(msg);
    expect(msg.length).toBeLessThan(200);
  });

  it("terminates on a cyclic cause chain instead of hanging", () => {
    const a = new Error("a");
    const b = new Error("b");
    a.cause = b;
    b.cause = a;

    expect(USER_FACING_MESSAGES).toContain(toUserFacingError(a));
  });
});
