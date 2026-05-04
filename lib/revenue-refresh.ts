import { refreshDopplerFeeRevenue as refreshDopplerFeeRevenueFromChain } from "@/lib/doppler-fee-revenue";

export async function refreshRevenue() {
  return refreshDopplerFeeRevenueFromChain();
}

export { refreshDopplerFeeRevenueFromChain as refreshDopplerFeeRevenue };
