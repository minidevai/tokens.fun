import { ethers } from "ethers";
import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { BUYBACK_CONFIG } from "../config/buybackConfig";
import { getEthPriceUsd } from "./buybackService";
import { buildSwapPlan, fallbackGasLimit, type RouteHop } from "@/app/lib/uniswap/routePlan";
import { listNumeraires, defaultNumeraire } from "@/lib/launch/numeraires";
import { numeraireDrainRoute } from "@/lib/launch/numeraireDrainRoute";



// ---- Base mainnet constants (proven in app/lib/uniswap/baseSwap.ts) ----
const WETH = "0x4200000000000000000000000000000000000006";
const UNIVERSAL_ROUTER = "0x6ff5693b99212da76ad316178a184ab56d299b43";
const PERMIT2_ADDRESS = "0x000000000022D473030F116dDEE9F6B43aC78BA3";
const QUOTER = "0x0d5e0f971ed27fbff6c2837bf31316121532048d";
const DYNAMIC_FEE_FLAG = 0x800000;
const DEFAULT_TICK_SPACING = 200;
const DYNAMIC_FEE_SLIPPAGE_BPS = 1000; // 10% — dynamic-fee pools

// ---- Tunables (env-overridable) ----
// Destination for swept WETH — the earnkit Turnkey buyback wallet.
const BUYBACK_DESTINATION = process.env.MINI_BUYBACK_DESTINATION;
const MIN_GAS_USD = Number(process.env.FEE_SWEEP_MIN_GAS_USD) || 2; // never spend below this
// What the wallet carries BETWEEN runs: the forward at the end sends 100% of WETH
// to the destination, so this top-up is the whole buffer funding the next run's
// first collect + first swap (only after that does a swap produce WETH to top up
// from again). Too low and a gas spike strands the run; at exactly 0 ETH the
// wallet cannot even unwrap WETH to recover and needs manual funding.
const GAS_TOPUP_TARGET_USD = Number(process.env.FEE_SWEEP_GAS_TOPUP_USD) || 5;
const MIN_TOKEN_USD = Number(process.env.FEE_SWEEP_MIN_TOKEN_USD) || 1; // per-token dust floor
const MAX_SWAPS_PER_RUN = Number(process.env.FEE_SWEEP_MAX_SWAPS) || 25;
const DEFAULT_TIME_BUDGET_MS = Number(process.env.FEE_SWEEP_TIME_BUDGET_MS) || 45_000;
const BALANCE_READ_CHUNK = 25;

const ERC20_ABI = [
  "function balanceOf(address) view returns (uint256)",
  "function transfer(address,uint256) returns (bool)",
  "function approve(address,uint256) returns (bool)",
  "function allowance(address,address) view returns (uint256)",
  "function decimals() view returns (uint8)",
  "function symbol() view returns (string)",
];
const WETH_ABI = [...ERC20_ABI, "function withdraw(uint256)", "function deposit() payable"];
const PERMIT2_ABI = [
  "function approve(address token, address spender, uint160 amount, uint48 expiration) external",
  "function allowance(address owner, address token, address spender) external view returns (uint160 amount, uint48 expiration, uint48 nonce)",
];
const QUOTER_ABI = [
  {
    inputs: [
      {
        components: [
          {
            components: [
              { name: "currency0", type: "address" },
              { name: "currency1", type: "address" },
              { name: "fee", type: "uint24" },
              { name: "tickSpacing", type: "int24" },
              { name: "hooks", type: "address" },
            ],
            name: "poolKey",
            type: "tuple",
          },
          { name: "zeroForOne", type: "bool" },
          { name: "exactAmount", type: "uint128" },
          { name: "hookData", type: "bytes" },
        ],
        name: "params",
        type: "tuple",
      },
    ],
    name: "quoteExactInputSingle",
    outputs: [
      { name: "amountOut", type: "uint256" },
      { name: "gasEstimate", type: "uint256" },
    ],
    stateMutability: "nonpayable",
    type: "function",
  },
  // Multi-hop sibling — used to quote a numeraire drain (NVDAc -> USDC -> ETH).
  {
    inputs: [
      {
        components: [
          { name: "exactCurrency", type: "address" },
          {
            components: [
              { name: "intermediateCurrency", type: "address" },
              { name: "fee", type: "uint24" },
              { name: "tickSpacing", type: "int24" },
              { name: "hooks", type: "address" },
              { name: "hookData", type: "bytes" },
            ],
            name: "path",
            type: "tuple[]",
          },
          { name: "exactAmount", type: "uint128" },
        ],
        name: "params",
        type: "tuple",
      },
    ],
    name: "quoteExactInput",
    outputs: [
      { name: "amountOut", type: "uint256" },
      { name: "gasEstimate", type: "uint256" },
    ],
    stateMutability: "nonpayable",
    type: "function",
  },
];
const UNIVERSAL_ROUTER_ABI = [
  {
    inputs: [
      { internalType: "bytes", name: "commands", type: "bytes" },
      { internalType: "bytes[]", name: "inputs", type: "bytes[]" },
      { internalType: "uint256", name: "deadline", type: "uint256" },
    ],
    name: "execute",
    outputs: [],
    stateMutability: "payable",
    type: "function",
  },
];

type PoolKey = {
  currency0: string;
  currency1: string;
  fee: number;
  tickSpacing: number;
  hooks: string;
};

type TokenRow = typeof deployedTokens.$inferSelect;

export interface SweepResult {
  success: boolean;
  error?: string;
  skipped?: boolean;
  reason?: string;
  swapped?: number;
  candidates?: number;
  forwardedWeth?: string;
  forwardTxHash?: string | null;
  swaps?: Array<{ token: string; symbol?: string; status: string; hash?: string; wethUsd?: number; error?: string }>;
  /**
   * Non-WETH numeraires (e.g. NVDAc) drained to ETH this run. A stock-paired
   * coin's fees accrue to the buyback wallet AS the numeraire, not WETH; without
   * this they strand. Each entry is one numeraire the wallet held.
   */
  numeraireDrains?: Array<{ numeraire: string; status: string; hash?: string; ethUsd?: number; error?: string }>;
}

function getSigner(): ethers.Wallet {
  if (!BUYBACK_CONFIG.buybackPrivateKey) throw new Error("BUYBACK_WALLET_PRIVATE_KEY not configured");
  const provider = new ethers.providers.StaticJsonRpcProvider(BUYBACK_CONFIG.rpcUrl, {
    name: "base",
    chainId: BUYBACK_CONFIG.chainId,
  });
  return new ethers.Wallet(BUYBACK_CONFIG.buybackPrivateKey, provider);
}

// Build + verify the V4 pool key from a DB row (mirrors app/api/pool-key).
// Returns null if the recomputed poolId doesn't match the stored one, so we
// never swap against a pool we can't prove.
function buildPoolKey(token: TokenRow): PoolKey | null {
  if (!token.poolHook || !token.poolId) return null;
  const paired = token.pairedToken || WETH;
  const feeConfig = token.feeConfig as { staticFee?: number; tickSpacing?: number } | null;
  const isDynamic = token.feeType !== "static";
  const fee = isDynamic ? DYNAMIC_FEE_FLAG : (feeConfig?.staticFee ?? DYNAMIC_FEE_FLAG);
  const tickSpacing = feeConfig?.tickSpacing ?? DEFAULT_TICK_SPACING;
  const tokenAddr = token.tokenAddress;
  const currency0 = tokenAddr.toLowerCase() < paired.toLowerCase() ? tokenAddr : paired;
  const currency1 = tokenAddr.toLowerCase() < paired.toLowerCase() ? paired : tokenAddr;

  const computedPoolId = ethers.utils.keccak256(
    ethers.utils.defaultAbiCoder.encode(
      ["address", "address", "uint24", "int24", "address"],
      [currency0, currency1, fee, tickSpacing, token.poolHook]
    )
  );
  if (computedPoolId.toLowerCase() !== token.poolId.toLowerCase()) return null;
  return { currency0, currency1, fee, tickSpacing, hooks: token.poolHook };
}

// Quote token -> WETH via the V4 Quoter (Doppler hooks use empty hook data).
async function quoteTokenToWeth(
  provider: ethers.providers.Provider,
  tokenAddress: string,
  poolKey: PoolKey,
  amountIn: ethers.BigNumber
): Promise<ethers.BigNumber> {
  const quoter = new ethers.Contract(QUOTER, QUOTER_ABI, provider);
  const zeroForOne = tokenAddress.toLowerCase() === poolKey.currency0.toLowerCase();
  for (const hookData of ["0x", "0x00"]) {
    try {
      const r = await quoter.callStatic.quoteExactInputSingle({
        poolKey,
        zeroForOne,
        exactAmount: amountIn.toString(),
        hookData,
      });
      return ethers.BigNumber.from(r.amountOut);
    } catch {
      // try next hookData format
    }
  }
  return ethers.BigNumber.from(0);
}

// Swap an exact amount of `tokenAddress` into WETH (output stays as WETH ERC-20).
async function swapTokenToWeth(
  signer: ethers.Wallet,
  tokenAddress: string,
  poolKey: PoolKey,
  amountIn: ethers.BigNumber,
  minOut: ethers.BigNumber
): Promise<string> {
  const user = await signer.getAddress();

  // Approve token -> Permit2 -> Universal Router (idempotent / max approvals).
  const token = new ethers.Contract(tokenAddress, ERC20_ABI, signer);
  if ((await token.allowance(user, PERMIT2_ADDRESS)).lt(amountIn)) {
    await (await token.approve(PERMIT2_ADDRESS, ethers.constants.MaxUint256)).wait();
  }
  const permit2 = new ethers.Contract(PERMIT2_ADDRESS, PERMIT2_ABI, signer);
  const [routerAllowance] = await permit2.allowance(user, tokenAddress, UNIVERSAL_ROUTER);
  if (ethers.BigNumber.from(routerAllowance).lt(amountIn)) {
    const expiration = Math.floor(Date.now() / 1000) + 86400 * 30;
    await (
      await permit2.approve(tokenAddress, UNIVERSAL_ROUTER, ethers.BigNumber.from(2).pow(160).sub(1), expiration)
    ).wait();
  }

  const { Actions, V4Planner } = await import("@uniswap/v4-sdk");
  const { CommandType, RoutePlanner } = await import("@uniswap/universal-router-sdk");

  const zeroForOne = tokenAddress.toLowerCase() === poolKey.currency0.toLowerCase();
  const inputCurrency = zeroForOne ? poolKey.currency0 : poolKey.currency1;
  const outputCurrency = zeroForOne ? poolKey.currency1 : poolKey.currency0;

  const v4Planner = new V4Planner();
  const routePlanner = new RoutePlanner();
  v4Planner.addAction(Actions.SWAP_EXACT_IN_SINGLE, [
    {
      poolKey,
      zeroForOne,
      amountIn: amountIn.toString(),
      amountOutMinimum: minOut.toString(),
      hookData: "0x", // Doppler hooks use empty hook data
    },
  ]);
  v4Planner.addAction(Actions.SETTLE, [inputCurrency, amountIn.toString(), true]); // payerIsUser (ERC20)
  v4Planner.addAction(Actions.TAKE_ALL, [outputCurrency, minOut.toString()]);
  routePlanner.addCommand(CommandType.V4_SWAP, [v4Planner.finalize()]);

  const router = new ethers.Contract(UNIVERSAL_ROUTER, UNIVERSAL_ROUTER_ABI, signer);
  const deadline = Math.floor(Date.now() / 1000) + 3600;
  let gasLimit = 800000;
  try {
    const est = await router.estimateGas.execute(routePlanner.commands, routePlanner.inputs, deadline);
    gasLimit = Math.ceil(est.toNumber() * 1.3);
  } catch {
    // fall back to the conservative default
  }
  const tx = await router.execute(routePlanner.commands, routePlanner.inputs, deadline, { gasLimit });
  const receipt = await tx.wait();
  if (receipt.status === 0) throw new Error("swap reverted");
  return tx.hash;
}

// Keep native ETH above the USD gas floor. If it's below, unwrap just enough
// WETH to reach the top-up target so the wallet can always pay gas. Returns
// whether enough ETH is available to keep operating.
async function ensureGasReserve(
  signer: ethers.Wallet,
  ethPriceUsd: number
): Promise<{ ok: boolean; ethBalance: ethers.BigNumber }> {
  const provider = signer.provider!;
  const user = await signer.getAddress();
  const ethBalance = await provider.getBalance(user);
  const reserveWei = ethers.utils.parseEther((MIN_GAS_USD / ethPriceUsd).toFixed(18));
  if (ethBalance.gte(reserveWei)) return { ok: true, ethBalance };

  // Below floor — try to top up from WETH. Unwrapping itself needs a little ETH,
  // so if we're at zero we can't recover without external funding.
  if (ethBalance.isZero()) {
    console.error("[FeeSweep] Treasury ETH is zero — cannot pay gas to unwrap WETH. Fund the wallet.");
    return { ok: false, ethBalance };
  }
  const weth = new ethers.Contract(WETH, WETH_ABI, signer);
  const wethBalance: ethers.BigNumber = await weth.balanceOf(user);
  if (wethBalance.isZero()) return { ok: false, ethBalance };

  const targetWei = ethers.utils.parseEther((GAS_TOPUP_TARGET_USD / ethPriceUsd).toFixed(18));
  const need = targetWei.sub(ethBalance);
  const unwrap = wethBalance.lt(need) ? wethBalance : need;
  if (unwrap.lte(0)) return { ok: ethBalance.gte(reserveWei), ethBalance };

  console.log(`[FeeSweep] Topping up gas: unwrapping ${ethers.utils.formatEther(unwrap)} WETH -> ETH`);
  await (await weth.withdraw(unwrap)).wait();
  const newBalance = await provider.getBalance(user);
  return { ok: newBalance.gte(reserveWei), ethBalance: newBalance };
}

async function transferAllWeth(
  signer: ethers.Wallet,
  to: string
): Promise<{ transferred: string; txHash: string | null }> {
  const weth = new ethers.Contract(WETH, ERC20_ABI, signer);
  const balance: ethers.BigNumber = await weth.balanceOf(await signer.getAddress());
  if (balance.lte(0)) return { transferred: "0", txHash: null };
  const tx = await weth.transfer(to, balance);
  await tx.wait();
  return { transferred: ethers.utils.formatEther(balance), txHash: tx.hash };
}

/* -------------------------------------------------------------------------- */
/*        Numeraire drain — convert non-WETH fee tokens (NVDAc) to ETH         */
/* -------------------------------------------------------------------------- */
//
// A stock-paired coin's fees are converted by Clanker into the PAIRED token
// (NVDAc), so the buyback wallet's share lands as NVDAc, not WETH — and the coin
// swap above never touches it (NVDAc is a numeraire, not a deployed coin). Convert
// it to ETH here via the same verified route a user's sell takes — NVDAc -> USDC
// -> ETH — then wrap the proceeds so the WETH forward carries them onward.

/** Multi-hop quote for a numeraire drain: exact numeraire in -> ETH out (wei). */
async function quoteNumeraireToEth(
  provider: ethers.providers.Provider,
  hops: RouteHop[],
  amountIn: ethers.BigNumber,
): Promise<ethers.BigNumber> {
  const quoter = new ethers.Contract(QUOTER, QUOTER_ABI, provider);
  try {
    const r = await quoter.callStatic.quoteExactInput({
      exactCurrency: hops[0].currencyIn,
      path: hops.map((h) => ({
        intermediateCurrency: h.currencyOut,
        fee: h.poolKey.fee,
        tickSpacing: h.poolKey.tickSpacing,
        hooks: h.poolKey.hooks,
        hookData: h.hookData,
      })),
      exactAmount: amountIn.toString(),
    });
    return ethers.BigNumber.from(r.amountOut);
  } catch {
    return ethers.BigNumber.from(0);
  }
}

/** Swap an exact numeraire amount to native ETH through `hops`. Returns tx hash. */
async function swapNumeraireToEth(
  signer: ethers.Wallet,
  numeraireAddress: string,
  hops: RouteHop[],
  amountIn: ethers.BigNumber,
  minOut: ethers.BigNumber,
): Promise<string> {
  const user = await signer.getAddress();

  // Approve numeraire -> Permit2 -> Universal Router (idempotent max approvals),
  // exactly as the coin swap does.
  const token = new ethers.Contract(numeraireAddress, ERC20_ABI, signer);
  if ((await token.allowance(user, PERMIT2_ADDRESS)).lt(amountIn)) {
    await (await token.approve(PERMIT2_ADDRESS, ethers.constants.MaxUint256)).wait();
  }
  const permit2 = new ethers.Contract(PERMIT2_ADDRESS, PERMIT2_ABI, signer);
  const [routerAllowance] = await permit2.allowance(user, numeraireAddress, UNIVERSAL_ROUTER);
  if (ethers.BigNumber.from(routerAllowance).lt(amountIn)) {
    const expiration = Math.floor(Date.now() / 1000) + 86400 * 30;
    await (
      await permit2.approve(numeraireAddress, UNIVERSAL_ROUTER, ethers.BigNumber.from(2).pow(160).sub(1), expiration)
    ).wait();
  }

  // ERC20 in (payerIsUser), native ETH out — same encoding a user's sell uses on
  // Base (per-router multi-hop). buildSwapPlan settles the numeraire via Permit2
  // and TAKE_ALLs the native ETH to this wallet.
  const plan = buildSwapPlan({
    hops,
    amountInWei: amountIn.toString(),
    minAmountOutWei: minOut.toString(),
    isEthIn: false,
    isEthOut: true,
    chainId: BUYBACK_CONFIG.chainId,
  });

  const router = new ethers.Contract(UNIVERSAL_ROUTER, UNIVERSAL_ROUTER_ABI, signer);
  const deadline = Math.floor(Date.now() / 1000) + 3600;
  let gasLimit = fallbackGasLimit(hops.length);
  try {
    const est = await router.estimateGas.execute(plan.commands, plan.inputs, deadline);
    gasLimit = Math.ceil(est.toNumber() * 1.3);
  } catch {
    // keep the route-scaled fallback
  }
  const tx = await router.execute(plan.commands, plan.inputs, deadline, { gasLimit });
  const receipt = await tx.wait();
  if (receipt.status === 0) throw new Error("numeraire drain swap reverted");
  return tx.hash;
}

/**
 * Drain every non-WETH numeraire the buyback wallet holds to native ETH. Returns
 * the count drained, the NET ETH proceeds (received minus gas spent on the swaps),
 * and per-numeraire entries for the result. Each swap is fault-isolated — one
 * failing numeraire never aborts the others or the wider sweep.
 */
async function drainNumerairesToEth(
  signer: ethers.Wallet,
  ethPriceUsd: number,
  start: number,
  timeBudgetMs: number,
): Promise<{ drained: number; proceedsWei: ethers.BigNumber; entries: NonNullable<SweepResult["numeraireDrains"]> }> {
  const provider = signer.provider!;
  const wallet = await signer.getAddress();
  const chainId = BUYBACK_CONFIG.chainId;
  const wethAddr = defaultNumeraire(chainId).address.toLowerCase();
  // Exclude MINI: it is the buyback TARGET, not a fee to convert away. A
  // MINI-paired coin's fees accrue AS MINI; draining that to ETH would be circular
  // (the buyback exists to acquire MINI). getHeldTokens skips MINI for the same
  // reason; keep the two paths consistent so MINI is never sold out of the wallet.
  const miniAddr = BUYBACK_CONFIG.miniToken?.toLowerCase();
  const numeraires = listNumeraires(chainId).filter(
    (n) => n.address.toLowerCase() !== wethAddr && n.address.toLowerCase() !== miniAddr,
  );

  const entries: NonNullable<SweepResult["numeraireDrains"]> = [];
  let drained = 0;
  let proceedsWei = ethers.BigNumber.from(0);

  for (const n of numeraires) {
    if (Date.now() - start > timeBudgetMs) break;

    let balance: ethers.BigNumber;
    try {
      balance = (await new ethers.Contract(n.address, ERC20_ABI, provider).balanceOf(wallet)) as ethers.BigNumber;
    } catch {
      continue;
    }
    if (balance.lte(0)) continue;

    const hops = numeraireDrainRoute(chainId, n);
    if (!hops) {
      entries.push({ numeraire: n.symbol, status: "no_route" });
      continue;
    }
    const ethOut = await quoteNumeraireToEth(provider, hops, balance);
    if (ethOut.lte(0)) {
      entries.push({ numeraire: n.symbol, status: "no_quote" });
      continue;
    }
    // ETH out is 18-dp, so formatEther is decimals-correct here (unlike valuing
    // the 8-dp numeraire balance directly, which was the old sweep's bug).
    const ethUsd = parseFloat(ethers.utils.formatEther(ethOut)) * ethPriceUsd;
    if (ethUsd < MIN_TOKEN_USD) {
      entries.push({ numeraire: n.symbol, status: "dust", ethUsd });
      continue;
    }

    const gas = await ensureGasReserve(signer, ethPriceUsd);
    if (!gas.ok) {
      entries.push({ numeraire: n.symbol, status: "gas_low" });
      break;
    }

    try {
      const minOut = ethOut.mul(10000 - DYNAMIC_FEE_SLIPPAGE_BPS).div(10000);
      const ethBefore = await provider.getBalance(wallet);
      const hash = await swapNumeraireToEth(signer, n.address, hops, balance, minOut);
      const ethAfter = await provider.getBalance(wallet);
      const delta = ethAfter.sub(ethBefore); // net ETH added (received − swap gas)
      if (delta.gt(0)) proceedsWei = proceedsWei.add(delta);
      drained++;
      entries.push({ numeraire: n.symbol, status: "ok", hash, ethUsd });
      console.log(`[FeeSweep] Drained ${n.symbol} -> ETH (~$${ethUsd.toFixed(2)}) ${hash}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      entries.push({ numeraire: n.symbol, status: "failed", error: msg.slice(0, 200) });
      console.error(`[FeeSweep] Numeraire drain failed for ${n.symbol}:`, msg);
    }
  }

  return { drained, proceedsWei, entries };
}

/**
 * Wrap the drain's ETH proceeds into WETH so the existing forward carries them,
 * capped so the wallet never drops below its gas top-up target. Only wraps ETH
 * the drain actually produced — never the pre-existing gas buffer.
 */
async function wrapProceedsToWeth(
  signer: ethers.Wallet,
  ethPriceUsd: number,
  proceedsWei: ethers.BigNumber,
): Promise<ethers.BigNumber> {
  if (proceedsWei.lte(0)) return ethers.BigNumber.from(0);
  const provider = signer.provider!;
  const wallet = await signer.getAddress();
  const ethBalance = await provider.getBalance(wallet);
  const gasTarget = ethers.utils.parseEther((GAS_TOPUP_TARGET_USD / ethPriceUsd).toFixed(18));
  const spendable = ethBalance.gt(gasTarget) ? ethBalance.sub(gasTarget) : ethers.BigNumber.from(0);
  const wrapAmount = proceedsWei.lt(spendable) ? proceedsWei : spendable;
  if (wrapAmount.lte(0)) return ethers.BigNumber.from(0);

  const weth = new ethers.Contract(WETH, WETH_ABI, signer);
  await (await weth.deposit({ value: wrapAmount })).wait();
  console.log(`[FeeSweep] Wrapped ${ethers.utils.formatEther(wrapAmount)} ETH (drain proceeds) -> WETH`);
  return wrapAmount;
}

// Read which of our deployed tokens the buyback wallet currently holds (>0).
async function getHeldTokens(
  provider: ethers.providers.Provider,
  wallet: string,
  candidates?: string[]
): Promise<Array<{ token: TokenRow; balance: ethers.BigNumber }>> {
  const rows = (await db
    .select()
    .from(deployedTokens)
    .where(
      and(eq(deployedTokens.isActive, true), isNotNull(deployedTokens.poolId), isNotNull(deployedTokens.poolHook))
    )) as TokenRow[];

  const lowerCandidates = candidates?.map((c) => c.toLowerCase());
  const tokens = rows.filter((t) => {
    const addr = t.tokenAddress.toLowerCase();
    if (addr === WETH.toLowerCase()) return false;
    if (BUYBACK_CONFIG.miniToken && addr === BUYBACK_CONFIG.miniToken.toLowerCase()) return false; // don't sell MINI
    if (lowerCandidates && !lowerCandidates.includes(addr)) return false;
    return true;
  });

  const held: Array<{ token: TokenRow; balance: ethers.BigNumber }> = [];
  for (let i = 0; i < tokens.length; i += BALANCE_READ_CHUNK) {
    const chunk = tokens.slice(i, i + BALANCE_READ_CHUNK);
    const balances = await Promise.all(
      chunk.map(async (t) => {
        try {
          const c = new ethers.Contract(t.tokenAddress, ERC20_ABI, provider);
          return (await c.balanceOf(wallet)) as ethers.BigNumber;
        } catch {
          return ethers.BigNumber.from(0);
        }
      })
    );
    chunk.forEach((t, idx) => {
      if (balances[idx].gt(0)) held.push({ token: t, balance: balances[idx] });
    });
  }
  return held;
}

/**
 * Sweep accumulated LP-fee tokens in the buyback wallet to WETH and forward all
 * WETH to the configured 0xSplits buyback contract.
 *
 * @param candidates optional list of token addresses to restrict the scan to
 *        (e.g. the tokens just collected this cron run). Omit for a full reconcile.
 * @param timeBudgetMs stop starting new swaps after this much wall-clock time.
 */
export async function sweepFeesToSplits(opts?: {
  candidates?: string[];
  timeBudgetMs?: number;
}): Promise<SweepResult> {
  if (!BUYBACK_CONFIG.buybackPrivateKey) {
    return { success: false, error: "BUYBACK_WALLET_PRIVATE_KEY not configured" };
  }
  if (!BUYBACK_DESTINATION || !ethers.utils.isAddress(BUYBACK_DESTINATION)) {
    return { success: false, error: "MINI_BUYBACK_DESTINATION not configured or invalid" };
  }

  const start = Date.now();
  const timeBudgetMs = opts?.timeBudgetMs ?? DEFAULT_TIME_BUDGET_MS;
  const signer = getSigner();
  const provider = signer.provider!;
  const wallet = await signer.getAddress();

  let ethPriceUsd: number;
  try {
    ethPriceUsd = await getEthPriceUsd();
  } catch (e) {
    return { success: false, error: `Failed to fetch ETH price: ${e instanceof Error ? e.message : String(e)}` };
  }

  // Ensure we can pay for gas before doing anything.
  const gas0 = await ensureGasReserve(signer, ethPriceUsd);
  if (!gas0.ok) {
    return {
      success: false,
      error: `Insufficient ETH for gas (${ethers.utils.formatEther(gas0.ethBalance)} ETH < $${MIN_GAS_USD} floor). Fund the treasury wallet.`,
    };
  }

  const held = await getHeldTokens(provider, wallet, opts?.candidates);
  const swaps: SweepResult["swaps"] = [];
  let swapped = 0;

  for (const { token, balance } of held) {
    if (Date.now() - start > timeBudgetMs) {
      console.log("[FeeSweep] Time budget reached — deferring remaining tokens to next run");
      break;
    }
    if (swapped >= MAX_SWAPS_PER_RUN) {
      console.log("[FeeSweep] Max swaps per run reached — deferring remaining tokens");
      break;
    }

    // Never let gas dip below the floor: top up (or stop) before each swap.
    const gas = await ensureGasReserve(signer, ethPriceUsd);
    if (!gas.ok) {
      console.warn("[FeeSweep] Stopping early — gas reserve cannot be maintained");
      break;
    }

    try {
      const poolKey = buildPoolKey(token);
      if (!poolKey) {
        swaps.push({ token: token.tokenAddress, symbol: token.symbol, status: "skipped_unverified_pool" });
        continue;
      }
      const quote = await quoteTokenToWeth(provider, token.tokenAddress, poolKey, balance);
      if (quote.lte(0)) {
        swaps.push({ token: token.tokenAddress, symbol: token.symbol, status: "no_quote" });
        continue;
      }
      const wethUsd = parseFloat(ethers.utils.formatEther(quote)) * ethPriceUsd;
      if (wethUsd < MIN_TOKEN_USD) {
        swaps.push({ token: token.tokenAddress, symbol: token.symbol, status: "dust", wethUsd });
        continue;
      }
      const minOut = quote.mul(10000 - DYNAMIC_FEE_SLIPPAGE_BPS).div(10000);
      const hash = await swapTokenToWeth(signer, token.tokenAddress, poolKey, balance, minOut);
      swapped++;
      swaps.push({ token: token.tokenAddress, symbol: token.symbol, status: "ok", hash, wethUsd });
      console.log(`[FeeSweep] Swapped ${token.symbol} -> WETH (~$${wethUsd.toFixed(2)}) ${hash}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      swaps.push({ token: token.tokenAddress, symbol: token.symbol, status: "failed", error: msg.slice(0, 200) });
      console.error(`[FeeSweep] Swap failed for ${token.symbol}:`, msg);
    }
  }

  // Drain non-WETH numeraires (NVDAc) the buyback wallet holds — a stock-paired
  // coin's fees accrue AS the numeraire, and the coin loop above never touches
  // them. Swap each to ETH, then wrap the net proceeds so the forward below
  // carries them like any other WETH. Fault-isolated; never blocks the forward.
  let numeraireDrains: SweepResult["numeraireDrains"];
  try {
    const drain = await drainNumerairesToEth(signer, ethPriceUsd, start, timeBudgetMs);
    numeraireDrains = drain.entries;
    if (drain.proceedsWei.gt(0)) {
      await wrapProceedsToWeth(signer, ethPriceUsd, drain.proceedsWei);
    }
  } catch (err) {
    console.error("[FeeSweep] Numeraire drain step failed:", err instanceof Error ? err.message : String(err));
  }

  // Forward all WETH to the buyback destination (keep gas reserve intact).
  await ensureGasReserve(signer, ethPriceUsd);
  let forward: { transferred: string; txHash: string | null } = { transferred: "0", txHash: null };
  try {
    forward = await transferAllWeth(signer, BUYBACK_DESTINATION);
    if (forward.txHash) {
      console.log(`[FeeSweep] Forwarded ${forward.transferred} WETH -> ${BUYBACK_DESTINATION} (${forward.txHash})`);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[FeeSweep] WETH forward failed:", msg);
    return { success: false, error: `WETH forward failed: ${msg}`, swapped, candidates: held.length, swaps };
  }

  return {
    success: true,
    swapped,
    candidates: held.length,
    forwardedWeth: forward.transferred,
    forwardTxHash: forward.txHash,
    swaps,
    numeraireDrains,
  };
}
