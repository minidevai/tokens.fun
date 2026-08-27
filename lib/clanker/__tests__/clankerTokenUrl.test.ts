import { describe, it, expect } from "vitest";
import { clankerTokenUrl, hasClankerAdmin } from "@/lib/clanker/clankerTokenUrl";

describe("clankerTokenUrl", () => {
  it("builds the canonical clanker.world token URL", () => {
    expect(clankerTokenUrl("0xd282cb452e1b979f84dcd0d93027919452e754cb")).toBe(
      "https://www.clanker.world/clanker/0xd282cb452e1b979f84dcd0d93027919452e754cb",
    );
  });

  it("preserves address casing so checksummed addresses are not mangled", () => {
    const checksummed = "0x534b7aAD1Cdb6F02eC48CAbe428f0D9131E40B07";
    expect(clankerTokenUrl(checksummed)).toContain(checksummed);
  });
});

describe("hasClankerAdmin", () => {
  it("is true for Clanker tokens", () => {
    // 49 of 58 tokens are indexed by clanker.world as clanker_v4, across
    // Base, Robinhood (4663) and Arbitrum — chain is not a discriminator.
    expect(hasClankerAdmin("clanker")).toBe(true);
  });

  it("is false for Doppler tokens, which have no clanker.world page", () => {
    // The 8 agent tokens on the Doppler hook (0xBDF938…6544) are genuinely
    // absent from clanker.world. Linking them out would be a dead link.
    expect(hasClankerAdmin("doppler")).toBe(false);
  });

  it("is false when the protocol is unknown", () => {
    expect(hasClankerAdmin(null)).toBe(false);
    expect(hasClankerAdmin(undefined)).toBe(false);
    expect(hasClankerAdmin("")).toBe(false);
  });
});
