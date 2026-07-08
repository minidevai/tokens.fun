/**
 * Launch provider registry — selects the right LaunchProvider for a chain.
 *
 *   8453  Base     → DopplerProvider
 *   42161 Arbitrum → ClankerProvider
 *
 * Selection goes through the chain registry's protocol mapping so there is one
 * source of truth for "which protocol runs on which chain".
 */
import { getChainConfig } from "@/lib/chains/registry";
import { ClankerProvider } from "./clankerProvider";
import { DopplerProvider } from "./dopplerProvider";
import type { LaunchProvider } from "./types";

export function getLaunchProvider(chainId: number): LaunchProvider {
  const cfg = getChainConfig(chainId); // throws "Unsupported chain id" for unknown chains
  switch (cfg.protocol) {
    case "doppler":
      return new DopplerProvider();
    case "clanker":
      return new ClankerProvider();
    default:
      throw new Error(
        `No launch provider for protocol "${cfg.protocol}" (chain ${chainId})`,
      );
  }
}
