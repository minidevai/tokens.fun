// 0xSplits v2 distribute + warehouse-withdraw ABIs (ported verbatim from
// earnkit's apps/dashboard/lib/payment-routing.ts — the tested withdraw path).
//
// Flow: funds sit in the split contract → distribute() pushes each recipient's
// share into the Splits Warehouse → each recipient withdraw()s their balance to
// their wallet. The distribute config MUST be the exact tuple the split was
// created with (distribute() recomputes keccak256(abi.encode(splitParams)) and
// reverts on mismatch) — we read it from chain (earnkit /split-info) rather than
// reconstruct it, so it can never mismatch.

import type { Abi } from "viem";

// Splits sentinel for native ETH.
export const SPLIT_NATIVE_TOKEN_ADDRESS =
  "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";

export const SPLIT_DISTRIBUTE_ABI = [
  {
    type: "function",
    name: "distribute",
    inputs: [
      {
        name: "_split",
        type: "tuple",
        components: [
          { name: "recipients", type: "address[]" },
          { name: "allocations", type: "uint256[]" },
          { name: "totalAllocation", type: "uint256" },
          { name: "distributionIncentive", type: "uint16" },
        ],
      },
      { name: "_token", type: "address" },
      { name: "_distributor", type: "address" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
] as const satisfies Abi;

// Canonical 0xSplits v2 SplitsWarehouse (deterministic across chains).
export const SPLIT_WAREHOUSE_ADDRESS =
  "0x8fb66F38cF86A3d5e8768f8F1754A24A6c661Fb8";

export const SPLIT_WAREHOUSE_ABI = [
  {
    type: "function",
    name: "withdraw",
    inputs: [
      { name: "owner", type: "address" },
      { name: "token", type: "address" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
] as const satisfies Abi;

/** On-chain split config (from earnkit /split-info), ready for distribute(). */
export interface OnChainSplitConfig {
  recipients: `0x${string}`[];
  allocations: bigint[];
  totalAllocation: bigint;
  distributionIncentive: number;
}

export interface SplitAsset {
  tokenAddress: string;
  symbol: string;
  decimals: number;
  balance: string; // atomic, as a string (BigInt-safe over JSON)
}
