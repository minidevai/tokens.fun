export async function refreshRevenue() {
  // The Doppler/Clanker revalue + ledger writers were removed; fee revenue is now
  // indexed into fee_events by the fee pipeline (npm run cron:index-fees).
  return { disabled: "replaced by lib/fees (cron:index-fees)" };
}
