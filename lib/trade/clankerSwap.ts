/**
 * Clanker-on-Arbitrum trading = plain Uniswap v4.
 *
 * The pure helpers (pool key, calldata) are unit-tested. The quote uses viem.
 * The EXECUTE path mirrors the proven Base swap (app/lib/uniswap/baseSwap.ts):
 * same Uniswap V4Planner/RoutePlanner SDK so it gets slippage protection,
 * native-ETH WRAP_ETH + value, SETTLE payerIsUser, and WETH→ETH UNWRAP for free,
 * parameterized for Arbitrum addresses + the Clanker (dynamic-fee) pool.
 */
import {
  encodeAbiParameters,
  encodePacked,
  createPublicClient,
  http,
  parseUnits,
  formatUnits,
  type Address,
  type Hex,
} from "viem";
import { arbitrum } from "viem/chains";
import { ethers } from "ethers";
import { Actions, V4Planner } from "@uniswap/v4-sdk";
import { CommandType, RoutePlanner } from "@uniswap/universal-router-sdk";

/** Slippage tolerance for Clanker pools (dynamic-fee → wider, matches Base's dynamic path). */
const CLANKER_SLIPPAGE_BPS = 1000; // 10%
const ADDRESS_THIS = "0x0000000000000000000000000000000000000002";
const MSG_SENDER = "0x0000000000000000000000000000000000000001";

const ERC20_MIN_ABI = [
  "function allowance(address,address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)",
];
const PERMIT2_MIN_ABI = [
  "function allowance(address,address,address) view returns (uint160,uint48,uint48)",
  "function approve(address,address,uint160,uint48)",
];
const UNIVERSAL_ROUTER_MIN_ABI = [
  "function execute(bytes commands, bytes[] inputs, uint256 deadline) payable",
];

/** Verified Uniswap v4 contract addresses on Arbitrum One (cross-checked on docs + chain). */
export const ARBITRUM_V4 = {
  poolManager: "0x360e68faccca8ca495c1b759fd9eee466db9fb32" as Address,
  quoter: "0x3972c00f7ed4885e145823eb7c655375d275a1c5" as Address,
  universalRouter: "0xa51afafe0263b40edaef0df8781ea9aa03e381a3" as Address,
  stateView: "0x76fd297e2d437cd7f76d50f01afe6160f86e9990" as Address,
  permit2: "0x000000000022D473030F116dDEE9F6B43aC78BA3" as Address,
  weth: "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1" as Address,
} as const;

/** Clanker v4 pools use Uniswap's dynamic-fee flag (the hook sets the actual fee). */
export const CLANKER_DYNAMIC_FEE_FLAG = 0x800000;

// UniversalRouter command + v4 action selectors.
const CMD_V4_SWAP: Hex = "0x10";
const ACTION_SWAP_EXACT_IN_SINGLE = 0x06;
const ACTION_SETTLE_ALL = 0x0c;
const ACTION_TAKE_ALL = 0x0f;

export interface V4PoolKey {
  currency0: Address;
  currency1: Address;
  fee: number;
  tickSpacing: number;
  hooks: Address;
}

const poolKeyTuple = {
  name: "poolKey",
  type: "tuple",
  components: [
    { name: "currency0", type: "address" },
    { name: "currency1", type: "address" },
    { name: "fee", type: "uint24" },
    { name: "tickSpacing", type: "int24" },
    { name: "hooks", type: "address" },
  ],
} as const;

/** Build a sorted Uniswap v4 PoolKey for a Clanker token paired against another token. */
export function buildClankerPoolKey(
  token: Address,
  paired: Address,
  hooks: Address,
  opts?: { fee?: number; tickSpacing?: number },
): V4PoolKey {
  const [currency0, currency1] =
    BigInt(token) < BigInt(paired) ? [token, paired] : [paired, token];
  return {
    currency0,
    currency1,
    fee: opts?.fee ?? CLANKER_DYNAMIC_FEE_FLAG,
    tickSpacing: opts?.tickSpacing ?? 200,
    hooks,
  };
}

export interface ExactInSwapParams {
  poolKey: V4PoolKey;
  /** true = sell currency0 for currency1. */
  zeroForOne: boolean;
  amountIn: bigint;
  amountOutMinimum: bigint;
}

/**
 * Build UniversalRouter.execute(commands, inputs) args for an exact-input v4 swap.
 * Actions: SWAP_EXACT_IN_SINGLE → SETTLE_ALL (pay input) → TAKE_ALL (receive output).
 */
export function buildV4ExactInSwap(params: ExactInSwapParams): {
  commands: Hex;
  inputs: Hex[];
} {
  const { poolKey, zeroForOne, amountIn, amountOutMinimum } = params;
  const inputCurrency = zeroForOne ? poolKey.currency0 : poolKey.currency1;
  const outputCurrency = zeroForOne ? poolKey.currency1 : poolKey.currency0;

  const actions = encodePacked(
    ["uint8", "uint8", "uint8"],
    [ACTION_SWAP_EXACT_IN_SINGLE, ACTION_SETTLE_ALL, ACTION_TAKE_ALL],
  );

  const swapParam = encodeAbiParameters(
    [
      {
        type: "tuple",
        components: [
          poolKeyTuple,
          { name: "zeroForOne", type: "bool" },
          { name: "amountIn", type: "uint128" },
          { name: "amountOutMinimum", type: "uint128" },
          { name: "hookData", type: "bytes" },
        ],
      },
    ],
    [{ poolKey, zeroForOne, amountIn, amountOutMinimum, hookData: "0x" }],
  );
  const settleParam = encodeAbiParameters(
    [{ type: "address" }, { type: "uint256" }],
    [inputCurrency, amountIn],
  );
  const takeParam = encodeAbiParameters(
    [{ type: "address" }, { type: "uint256" }],
    [outputCurrency, amountOutMinimum],
  );

  const v4Input = encodeAbiParameters(
    [{ type: "bytes" }, { type: "bytes[]" }],
    [actions, [swapParam, settleParam, takeParam]],
  );

  return { commands: CMD_V4_SWAP, inputs: [v4Input] };
}

// ── On-chain helpers (proven on mainnet; wrap viem clients) ──────────────────

const quoterAbi = [
  {
    type: "function",
    name: "quoteExactInputSingle",
    stateMutability: "nonpayable",
    inputs: [
      {
        name: "params",
        type: "tuple",
        components: [
          poolKeyTuple,
          { name: "zeroForOne", type: "bool" },
          { name: "exactAmount", type: "uint128" },
          { name: "hookData", type: "bytes" },
        ],
      },
    ],
    outputs: [
      { name: "amountOut", type: "uint256" },
      { name: "gasEstimate", type: "uint256" },
    ],
  },
] as const;

/** Quote an exact-input swap via the v4 Quoter (read-only simulate). */
export async function quoteClankerExactIn(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  publicClient: any,
  poolKey: V4PoolKey,
  zeroForOne: boolean,
  amountIn: bigint,
): Promise<bigint> {
  const { result } = await publicClient.simulateContract({
    address: ARBITRUM_V4.quoter,
    abi: quoterAbi,
    functionName: "quoteExactInputSingle",
    args: [{ poolKey, zeroForOne, exactAmount: amountIn, hookData: "0x" }],
  });
  return (result as [bigint, bigint])[0];
}

// ── UI-facing wrappers (used by SwapModel for Arbitrum tokens) ───────────────
// Mirror the shape of getBaseQuote/executeBaseSwap so SwapModel can dispatch by
// chain. The underlying swap was verified on Arbitrum mainnet (sell.mjs).

export interface ClankerSwapParams {
  tokenAddress: Address; // the clanker token
  hookAddress: Address; // its pool hook
  /** true = selling the clanker token for ETH/WETH; false = buying it with native ETH. */
  sellingClanker: boolean;
  amountIn: string; // human units
  tokenInDecimals?: number;
}

function arbPublicClient() {
  const rpc =
    process.env.NEXT_PUBLIC_ARBITRUM_RPC_URL || "https://arb1.arbitrum.io/rpc";
  return createPublicClient({ chain: arbitrum, transport: http(rpc) });
}

const HEX40 = /^0x[0-9a-fA-F]{40}$/;

/** Resolve direction + currencies for a Clanker token swap. */
function swapDirection(tokenAddress: Address, hookAddress: Address, sellingClanker: boolean) {
  const poolKey = buildClankerPoolKey(tokenAddress, ARBITRUM_V4.weth, hookAddress);
  const tokenIsCurrency0 =
    poolKey.currency0.toLowerCase() === tokenAddress.toLowerCase();
  // Selling the token: input = token. Buying: input = WETH (paid as native ETH).
  const zeroForOne = sellingClanker ? tokenIsCurrency0 : !tokenIsCurrency0;
  const inputCurrency = zeroForOne ? poolKey.currency0 : poolKey.currency1;
  const outputCurrency = zeroForOne ? poolKey.currency1 : poolKey.currency0;
  return { poolKey, zeroForOne, inputCurrency, outputCurrency };
}

/**
 * Quote a Clanker swap for the UI. Output decimals: selling → WETH (18),
 * buying → the token's decimals (default 18).
 */
export async function getClankerQuote(
  params: ClankerSwapParams,
): Promise<{ amountOut: string } | null> {
  const amount = parseFloat(params.amountIn);
  if (!amount || amount <= 0) return null;
  if (!HEX40.test(params.hookAddress)) return null; // missing pool hook → can't quote
  const { poolKey, zeroForOne } = swapDirection(
    params.tokenAddress,
    params.hookAddress,
    params.sellingClanker,
  );
  const tokenDecimals = params.tokenInDecimals ?? 18;
  // input decimals: selling → token; buying → WETH(18)
  const inDecimals = params.sellingClanker ? tokenDecimals : 18;
  // output decimals: selling → WETH(18); buying → token
  const outDecimals = params.sellingClanker ? 18 : tokenDecimals;
  try {
    const out = await quoteClankerExactIn(
      arbPublicClient(),
      poolKey,
      zeroForOne,
      parseUnits(params.amountIn, inDecimals),
    );
    return { amountOut: formatUnits(out, outDecimals) };
  } catch {
    return null;
  }
}

export interface ClankerSwapResult {
  ok: boolean;
  txHash?: string;
  reason?: string;
}

/**
 * Execute a Clanker swap on Arbitrum. Mirrors executeBaseSwap: re-quotes for a
 * minOut (slippage-protected), wraps native ETH on buys, unwraps to ETH on sells.
 */
export async function executeClankerSwap(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  eip1193Provider: any,
  _account: Address,
  params: ClankerSwapParams,
): Promise<ClankerSwapResult> {
  try {
    if (!HEX40.test(params.hookAddress)) {
      return { ok: false, reason: "Pool hook unavailable for this token." };
    }
    const { poolKey, zeroForOne, inputCurrency, outputCurrency } = swapDirection(
      params.tokenAddress,
      params.hookAddress,
      params.sellingClanker,
    );

    // Buying = pay native ETH (wrap); selling = receive native ETH (unwrap).
    const isEthIn = !params.sellingClanker;
    const isEthOut = params.sellingClanker;
    const tokenDecimals = params.tokenInDecimals ?? 18;
    const inDecimals = isEthIn ? 18 : tokenDecimals;
    const amountInWei = parseUnits(params.amountIn, inDecimals);

    // Re-quote NOW and apply slippage — never submit with minOut = 0.
    let minOut: bigint;
    try {
      const expectedOut = await quoteClankerExactIn(
        arbPublicClient(),
        poolKey,
        zeroForOne,
        amountInWei,
      );
      minOut = (expectedOut * BigInt(10000 - CLANKER_SLIPPAGE_BPS)) / BigInt(10000);
    } catch {
      return { ok: false, reason: "Could not get a quote for this swap (no liquidity?)." };
    }

    const ethProvider = new ethers.providers.Web3Provider(eip1193Provider);
    const signer = ethProvider.getSigner();
    const user = await signer.getAddress();

    // Permit2 approvals only for ERC20 input (selling the token). Native ETH skips this.
    if (!isEthIn) {
      const token = new ethers.Contract(inputCurrency, ERC20_MIN_ABI, signer);
      const p2Allowance = await token.allowance(user, ARBITRUM_V4.permit2);
      if (ethers.BigNumber.from(p2Allowance).lt(amountInWei.toString())) {
        await (await token.approve(ARBITRUM_V4.permit2, ethers.constants.MaxUint256)).wait();
      }
      const permit2 = new ethers.Contract(ARBITRUM_V4.permit2, PERMIT2_MIN_ABI, signer);
      const [routerAllowance] = await permit2.allowance(
        user,
        inputCurrency,
        ARBITRUM_V4.universalRouter,
      );
      if (ethers.BigNumber.from(routerAllowance).lt(amountInWei.toString())) {
        const approvalDeadline = Math.floor(Date.now() / 1000) + 86400 * 30;
        await (
          await permit2.approve(
            inputCurrency,
            ARBITRUM_V4.universalRouter,
            ethers.BigNumber.from(2).pow(160).sub(1),
            approvalDeadline,
          )
        ).wait();
      }
    }

    // Build V4 swap with the Uniswap SDK (same as the Base path).
    const v4 = new V4Planner();
    const route = new RoutePlanner();
    v4.addAction(Actions.SWAP_EXACT_IN_SINGLE, [
      {
        poolKey: {
          currency0: poolKey.currency0,
          currency1: poolKey.currency1,
          fee: poolKey.fee,
          tickSpacing: poolKey.tickSpacing,
          hooks: poolKey.hooks,
        },
        zeroForOne,
        amountIn: amountInWei.toString(),
        amountOutMinimum: minOut.toString(),
        hookData: "0x",
      },
    ]);
    // SETTLE input: payerIsUser = true for ERC20, false for wrapped native ETH.
    v4.addAction(Actions.SETTLE, [inputCurrency, amountInWei.toString(), !isEthIn]);
    if (isEthOut) {
      v4.addAction(Actions.TAKE, [outputCurrency, ADDRESS_THIS, 0]);
    } else {
      v4.addAction(Actions.TAKE_ALL, [outputCurrency, minOut.toString()]);
    }
    const encoded = v4.finalize();

    if (isEthIn) route.addCommand(CommandType.WRAP_ETH, [ADDRESS_THIS, amountInWei.toString()]);
    route.addCommand(CommandType.V4_SWAP, [encoded]);
    if (isEthOut) route.addCommand(CommandType.UNWRAP_WETH, [MSG_SENDER, minOut.toString()]);

    const deadline = Math.floor(Date.now() / 1000) + 1800; // 30 min
    const router = new ethers.Contract(
      ARBITRUM_V4.universalRouter,
      UNIVERSAL_ROUTER_MIN_ABI,
      signer,
    );
    const value = isEthIn ? amountInWei.toString() : 0;

    let gasLimit = 800000;
    try {
      const est = await router.estimateGas.execute(route.commands, route.inputs, deadline, { value });
      gasLimit = Math.ceil(est.toNumber() * 1.3);
    } catch {
      /* fall back to default gas */
    }
    const tx = await router.execute(route.commands, route.inputs, deadline, { value, gasLimit });
    const receipt = await tx.wait();
    if (receipt.status === 0) return { ok: false, reason: "Swap transaction reverted." };
    return { ok: true, txHash: tx.hash };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Swap failed";
    // Surface common cases more clearly.
    if (/insufficient funds/i.test(msg)) return { ok: false, reason: "Insufficient balance for this swap." };
    if (/user rejected|denied/i.test(msg)) return { ok: false, reason: "Transaction rejected." };
    return { ok: false, reason: msg };
  }
}
