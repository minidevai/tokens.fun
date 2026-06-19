// x402 agent-revenue split — DISPLAY values for the create flow.
//
// The on-chain source of truth lives in earnkit's deploySplitForAgent (it
// builds the 0xSplits recipients from SPLITS_MINI_BUYBACK_PERCENT /
// SPLITS_PLATFORM_FEE_PERCENT). These NEXT_PUBLIC_* vars keep the UI display
// in sync with that config. Defaults: 10% MINI buyback, 10% platform fee,
// remainder (80%) to the user — from which the configurable buyback is drawn.

const safe = (raw: string | undefined, fallback: number) => {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};

const miniBuybackPercent = safe(
  process.env.NEXT_PUBLIC_SPLITS_MINI_BUYBACK_PERCENT,
  10,
);
const platformFeePercent = safe(
  process.env.NEXT_PUBLIC_SPLITS_PLATFORM_FEE_PERCENT,
  10,
);

export const X402_SPLIT = {
  miniBuybackPercent,
  platformFeePercent,
  // User cut before any buyback is drawn off (buyback is capped at this).
  userPercent: 100 - miniBuybackPercent - platformFeePercent,
} as const;
