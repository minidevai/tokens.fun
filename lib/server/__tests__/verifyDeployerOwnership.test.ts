import { describe, it, expect } from "vitest";
import { isDeployerOfToken, verifyDeployerOwnership } from "../verifyDeployerOwnership";

const TOKEN = "0x" + "a".repeat(40);
const DEPLOYER = "0x" + "c".repeat(40);
const ATTACKER = "0x" + "e".repeat(40);

const TRANSFER_TOPIC =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const ZERO_TOPIC = "0x" + "0".repeat(64);
const SOME_ADDR_TOPIC = "0x" + "0".repeat(24) + "c".repeat(40);
const APPROVAL_TOPIC =
  "0x8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925";

// A mint log = Transfer(from=0x0) emitted BY the token in its creation tx.
function mintLog(tokenAddr = TOKEN) {
  return { address: tokenAddr, topics: [TRANSFER_TOPIC, ZERO_TOPIC, SOME_ADDR_TOPIC] };
}
// An approve log = Approval emitted by the token from any interaction (NOT creation).
function approveLog(tokenAddr = TOKEN) {
  return { address: tokenAddr, topics: [APPROVAL_TOPIC, SOME_ADDR_TOPIC, SOME_ADDR_TOPIC] };
}
function receipt(from: string, logs: { address: string; topics: string[] }[]) {
  return { from, logs };
}

const SECONDARY = "0x" + "d".repeat(40); // another wallet linked to the same Privy user

describe("isDeployerOfToken", () => {
  it("accepts the real deployer: caller sent the tx AND the token was minted in it", () => {
    const r = receipt(DEPLOYER, [mintLog(), { address: "0x" + "9".repeat(40), topics: [] }]);
    expect(isDeployerOfToken(r, TOKEN, [DEPLOYER]).ok).toBe(true);
  });

  it("accepts a NON-primary linked wallet as the signer AND returns that signer", () => {
    // The deploy hook signs with whichever linked wallet is active, not always the
    // primary. Any of the user's SIWE-linked wallets is a valid deployer, and the
    // matched signer must come back so it's persisted as the real on-chain admin.
    const r = receipt(SECONDARY, [mintLog()]);
    const out = isDeployerOfToken(r, TOKEN, [DEPLOYER, SECONDARY]);
    expect(out.ok).toBe(true);
    expect(out.signer).toBe(SECONDARY.toLowerCase());
  });

  it("is case-insensitive on addresses", () => {
    const r = receipt(DEPLOYER.toUpperCase(), [mintLog(TOKEN.toUpperCase())]);
    expect(isDeployerOfToken(r, TOKEN.toLowerCase(), [DEPLOYER.toLowerCase()]).ok).toBe(true);
  });

  it("rejects a stranger who replays the victim's public deploy tx (from not in caller set)", () => {
    const r = receipt(DEPLOYER, [mintLog()]);
    const out = isDeployerOfToken(r, TOKEN, [ATTACKER]);
    expect(out.ok).toBe(false);
    expect(out.reason).toMatch(/sender/i);
  });

  it("rejects a stranger who pairs the victim's token with their OWN unrelated tx", () => {
    const r = receipt(ATTACKER, [{ address: "0x" + "9".repeat(40), topics: [] }]);
    const out = isDeployerOfToken(r, TOKEN, [ATTACKER]);
    expect(out.ok).toBe(false);
    expect(out.reason).toMatch(/mint|creat/i);
  });

  it("rejects the approve() attack: attacker's OWN tx that only INTERACTS with the victim token", () => {
    // Codex's finding: attacker sends approve() to the orphan token from their own
    // wallet. receipt.from = attacker, and the token emits a log — but it's an
    // Approval, not a creation mint. Must be rejected.
    const r = receipt(ATTACKER, [approveLog()]);
    const out = isDeployerOfToken(r, TOKEN, [ATTACKER]);
    expect(out.ok).toBe(false);
    expect(out.reason).toMatch(/mint|creat/i);
  });

  it("rejects a Transfer that is NOT a mint (from != 0x0) even if emitted by the token", () => {
    const nonMintTransfer = {
      address: TOKEN,
      topics: [TRANSFER_TOPIC, SOME_ADDR_TOPIC, SOME_ADDR_TOPIC],
    };
    const r = receipt(ATTACKER, [nonMintTransfer]);
    expect(isDeployerOfToken(r, TOKEN, [ATTACKER]).ok).toBe(false);
  });

  it("rejects when the caller set is empty", () => {
    const r = receipt(DEPLOYER, [mintLog()]);
    expect(isDeployerOfToken(r, TOKEN, []).ok).toBe(false);
  });

  it("rejects when there is no receipt", () => {
    expect(isDeployerOfToken(null, TOKEN, [DEPLOYER]).ok).toBe(false);
  });
});

describe("verifyDeployerOwnership (async wrapper, injected reader)", () => {
  const okReceipt = { from: DEPLOYER, logs: [mintLog()] };

  it("maps an RPC read failure to a RETRYABLE result (→ 503, not a false 403)", async () => {
    const out = await verifyDeployerOwnership(TOKEN, "0x" + "b".repeat(64), [DEPLOYER], 8453, async () => {
      throw new Error("node timeout");
    });
    expect(out.ok).toBe(false);
    expect(out.retryable).toBe(true);
  });

  it("maps a malformed token address to a NON-retryable result", async () => {
    const out = await verifyDeployerOwnership("not-an-address", "0x" + "b".repeat(64), [DEPLOYER], 8453, async () => okReceipt);
    expect(out.ok).toBe(false);
    expect(out.retryable).toBe(false);
    expect(out.reason).toMatch(/invalid token/i);
  });

  it("returns ok + the matched signer on a valid deploy receipt", async () => {
    const out = await verifyDeployerOwnership(TOKEN, "0x" + "b".repeat(64), [DEPLOYER], 8453, async () => okReceipt);
    expect(out.ok).toBe(true);
    expect(out.signer).toBe(DEPLOYER.toLowerCase());
  });

  it("rejects an empty caller set as NON-retryable", async () => {
    const out = await verifyDeployerOwnership(TOKEN, "0x" + "b".repeat(64), [], 8453, async () => okReceipt);
    expect(out.ok).toBe(false);
    expect(out.retryable).toBe(false);
  });
});
