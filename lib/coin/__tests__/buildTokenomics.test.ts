import { describe, it, expect } from "vitest";
import { buildTokenomics } from "@/lib/coin/buildTokenomics";
import type { TokenomicsSource } from "@/lib/coin/buildTokenomics";

const baseToken: TokenomicsSource = {
  startingMarketCap: 1.5,
  devBuyEthAmount: null,
  clankerVaultPercentage: null,
  clankerLockupEnd: null,
  clankerVestingEnd: null,
};

describe("buildTokenomics", () => {
  it("exposes no holder-derived fields", () => {
    // The Holders tab and its Moralis-backed /api/holders call are gone; the
    // Tokenomics tab must not keep them alive through a back door.
    const result = buildTokenomics(baseToken, null, null);
    expect(result).not.toHaveProperty("holders");
    expect(result).not.toHaveProperty("top10Holders");
  });

  it("resolves the vault percentage from vault-info alone", () => {
    // Previously the vault % preferred holderData (Moralis). vault-info is an
    // RPC read of the vault contract and is the accurate source on its own.
    const result = buildTokenomics(baseToken, {
      hasVault: true,
      vaultedPercentage: "12.5",
      isLocked: true,
      lockupEnd: 1800000000,
    }, null);

    expect(result.vaulted).toBe("12.50%");
    expect(result.warnings.label).toBe("Creator vault locked");
  });

  it("falls back to the Clanker vault config when vault-info reports no vault", () => {
    const result = buildTokenomics(
      { ...baseToken, clankerVaultPercentage: "8" },
      { hasVault: false },
      null,
    );
    expect(result.vaulted).toBe("8%");
  });

  it("reports no vault when neither source has one", () => {
    const result = buildTokenomics(baseToken, { hasVault: false }, null);
    expect(result.vaulted).toBe("0%");
    expect(result.warnings.label).toBe("No vault");
  });

  it("prefers the stored dev buy over the fetched one", () => {
    const result = buildTokenomics(
      { ...baseToken, devBuyEthAmount: "0.25" },
      null,
      { devBuyEth: 9.9, devBuyWei: null },
    );
    expect(result.devBuy).toBe("0.2500 ETH");
  });

  it("uses the fetched dev buy when nothing is stored", () => {
    const result = buildTokenomics(baseToken, null, {
      devBuyEth: 0.5,
      devBuyWei: null,
    });
    expect(result.devBuy).toBe("0.5000 ETH");
  });
});
