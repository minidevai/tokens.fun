import { refreshDopplerFeeRevenue as refreshDopplerFeeRevenueFromChain } from "@/lib/doppler-fee-revenue";
import { refreshClankerFeeRevenue } from "@/lib/clanker-fee-revenue";

export async function refreshRevenue() {
  // Doppler (existing tokens) + Clanker (new tokens) both feed the same ledger.
  const doppler = await refreshDopplerFeeRevenueFromChain();
  let clanker: unknown;
  try {
    clanker = await refreshClankerFeeRevenue();
  } catch (err) {
    // Never let the Clanker reader break the (frozen) Doppler revenue refresh.
    clanker = { mode: "clanker-error", error: err instanceof Error ? err.message : String(err) };
  }
  return { doppler, clanker };
}

export { refreshDopplerFeeRevenueFromChain as refreshDopplerFeeRevenue };
export { refreshClankerFeeRevenue };
