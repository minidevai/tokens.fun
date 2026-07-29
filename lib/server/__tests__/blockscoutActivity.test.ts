import { describe, it, expect } from "vitest";
import { mapBlockscoutTransfersToTrades } from "../blockscoutActivity";

const ZERO = "0x0000000000000000000000000000000000000000";
const POOL = "0x2222222222222222222222222222222222222222"; // a contract (pool/router)
const EOA = "0x1111111111111111111111111111111111111111"; // a wallet (trader)
const POOL2 = "0x3333333333333333333333333333333333333333";

function tr(over: any) {
  return {
    transaction_hash: "0x" + "a".repeat(64),
    timestamp: "2026-07-27T16:44:52.000000Z",
    total: { value: "1000000000000000000", decimals: "18" }, // 1.0 token
    from: { hash: EOA, is_contract: false },
    to: { hash: POOL, is_contract: true },
    ...over,
  };
}

describe("mapBlockscoutTransfersToTrades", () => {
  it("classifies wallet → contract as a SELL, crediting the wallet as the trader", () => {
    const [t] = mapBlockscoutTransfersToTrades([tr({})], 0.5);
    expect(t.type).toBe("sell");
    expect(t.from).toBe(EOA);
    expect(t.tokenAmount).toBe("1");
    expect(t.volumeUsd).toBe("0.50"); // 1 token * $0.5
  });

  it("classifies contract → wallet as a BUY, crediting the receiving wallet", () => {
    const [t] = mapBlockscoutTransfersToTrades(
      [tr({ from: { hash: POOL, is_contract: true }, to: { hash: EOA, is_contract: false } })],
      2,
    );
    expect(t.type).toBe("buy");
    expect(t.from).toBe(EOA);
    expect(t.volumeUsd).toBe("2.00");
  });

  it("skips mints (from the zero address)", () => {
    const out = mapBlockscoutTransfersToTrades(
      [tr({ from: { hash: ZERO, is_contract: false }, to: { hash: EOA, is_contract: false } })],
      1,
    );
    expect(out).toHaveLength(0);
  });

  it("skips contract↔contract moves (LP / fee routing, not user swaps)", () => {
    const out = mapBlockscoutTransfersToTrades(
      [tr({ from: { hash: POOL, is_contract: true }, to: { hash: POOL2, is_contract: true } })],
      1,
    );
    expect(out).toHaveLength(0);
  });

  it("skips plain wallet↔wallet transfers (not a swap)", () => {
    const out = mapBlockscoutTransfersToTrades(
      [tr({ from: { hash: EOA, is_contract: false }, to: { hash: "0x9".padEnd(42, "9"), is_contract: false } })],
      1,
    );
    expect(out).toHaveLength(0);
  });

  it("reports volumeUsd of 0 when no price is available", () => {
    const [t] = mapBlockscoutTransfersToTrades([tr({})], null);
    expect(t.volumeUsd).toBe("0");
  });

  it("carries the tx hash and timestamp through", () => {
    const [t] = mapBlockscoutTransfersToTrades([tr({})], 1);
    expect(t.txHash).toBe("0x" + "a".repeat(64));
    expect(t.timestamp).toBe("2026-07-27T16:44:52.000000Z");
  });

  it("is case-insensitive on the zero-address mint check", () => {
    const out = mapBlockscoutTransfersToTrades(
      [tr({ from: { hash: ZERO.toUpperCase(), is_contract: false }, to: { hash: EOA, is_contract: false } })],
      1,
    );
    expect(out).toHaveLength(0);
  });
});
