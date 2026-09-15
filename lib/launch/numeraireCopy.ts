/**
 * Presentation logic for the launch-time numeraire choice.
 *
 * WHY A PURE MODULE AND NOT JSX
 * -----------------------------
 * Everything here is a decision, not a rendering: which option is selected,
 * whether the risk notice appears, and — the reason this file exists — which
 * token the fee copy names. That copy used to be the hard-coded literal "WETH"
 * in three places in CreateSection.tsx, which is simply false on a launch paired
 * against anything else: Clanker's fee-conversion locker accrues fees in the
 * PAIRED token. A wrong currency on a fee disclosure is a money-surface bug, so
 * it belongs somewhere it can be tested, and the repo's test runner is
 * `environment: "node"` with `include: ["**\/*.test.ts"]` — no jsdom, no .tsx
 * collection. The component stays thin and declarative; every string, badge and
 * selection rule is decided here and asserted in __tests__/launch.
 *
 * TRUST BOUNDARY
 * --------------
 * Nothing in this file is a security control. It exists to stop the form from
 * offering, or describing, a pairing the server would reject. `save-deployment`
 * re-validates the numeraire with `assertAllowedNumeraire` against the same
 * registry; a client that skips this module gains nothing.
 */

import {
  defaultNumeraire,
  getNumeraire,
  listLiveNumeraires,
  listNumeraires,
  type Numeraire,
  type NumeraireStatus,
} from "./numeraires";

/* ── Copy ──────────────────────────────────────────────────────────────── */

export interface NumeraireCopy {
  /** The paired token's symbol — the word every fee string interpolates. */
  symbol: string;
  /** Helper under the reward-address input. */
  rewardWalletHint: string;
  /** Heading above the fee-split rows. */
  feeSplitHeading: string;
  /** Helper under the read-only creator wallet. */
  creatorShareNote: string;
  /** One-line pool summary (the Clanker modal's configuration summary). */
  poolSummary: string;
}

/**
 * Every fee string for a given pairing. The WETH output is byte-identical to
 * the copy that shipped before the picker existed — locked by a regression test.
 */
export function numeraireCopy(numeraire: Numeraire): NumeraireCopy {
  const { symbol } = numeraire;
  return {
    symbol,
    rewardWalletHint: `Wallet that receives your share of trading fees (paid in ${symbol}).`,
    feeSplitHeading: `Trading fees (${symbol}) split — Clanker keeps a fixed 20% off the top; these shares are of the rest:`,
    creatorShareNote: `You will receive 40% of this token's LP trading fees (paid in ${symbol}), per the split above.`,
    poolSummary: `${symbol} paired, ~10 ETH starting mcap`,
  };
}



/* ── Picker ────────────────────────────────────────────────────────────── */

/**
 * Official token logos for the pairing picker, keyed by numeraire symbol. These
 * are the same CoinGecko-hosted images used across GeckoTerminal, DexScreener and
 * wallets — i.e. the logos already recognised on other sites — so a pairing card
 * shows the market's real face. A symbol with no entry falls back to a lettered
 * badge in the card, so the picker never renders a broken image.
 */
const NUMERAIRE_LOGOS: Record<string, string> = {
  WETH: "https://coin-images.coingecko.com/coins/images/39810/large/weth.png?1724139790",
  MINI: "https://coin-images.coingecko.com/coins/images/70699/large/nsfeo2c1g87vtwel7h8gsio6qvcm.?1763156245",
  NVDAc:
    "https://coin-images.coingecko.com/coins/images/102175596/large/nvda_200x200.png?1787068801",
  NVDA: "https://coin-images.coingecko.com/coins/images/102175596/large/nvda_200x200.png?1787068801",
  TSLA: "https://coin-images.coingecko.com/coins/images/55638/large/Ticker_TSLA__Company_Name_Tesla_Inc.__size_200x200_2x.png?1746863299",
  COIN: "https://coin-images.coingecko.com/coins/images/55602/large/Ticker_COIN__Company_Name_Coinbase__size_200x200_2x.png?1746858187",
  USDG: "https://coin-images.coingecko.com/coins/images/51281/large/GDN_USDG_Token_200x200.png?1730484111",
};

/** The official logo for a numeraire symbol, or null to fall back to a badge. */
export function numeraireLogo(symbol: string): string | null {
  return NUMERAIRE_LOGOS[symbol] ?? null;
}

export interface NumeraireOption {
  /** Lower-cased allow-listed address — the value the picker sets. */
  address: string;
  symbol: string;
  status: NumeraireStatus;
  /** True for the chain's default (WETH). Drives the "Default" badge. */
  isDefault: boolean;
  selected: boolean;
  /** "Default" on the chain's default pairing; null on the others. */
  badge: string | null;
  /** One line under the symbol: what picking this actually means. */
  description: string;
  /** Official token logo URL, or null → the card shows a lettered badge. */
  logo: string | null;
}

/**
 * The options to render for `chainId`, with exactly one marked selected.
 *
 * `selectedAddress` is whatever the form is currently holding — user input,
 * restored state, or nothing. Anything not on the allow-list resolves to the
 * chain default rather than throwing or showing an empty selection: an
 * unselectable picker on a launch form is a dead end, and the server re-checks
 * the value regardless.
 *
 * Returns [] for a chain with no configured numeraire so the picker can simply
 * not render. This runs during React render — it must never throw.
 */
export function numeraireOptions(
  chainId: number,
  selectedAddress?: unknown,
  opts?: { includeExperimental?: boolean },
): NumeraireOption[] {
  // Picker shows only LIVE numeraires; experimental entries stay hidden until
  // vetted, except in preview mode (a URL-gated QA affordance) which reveals them.
  // Either way the server re-checks with assertAllowedNumeraire, which admits
  // experimental, so preview changes what's OFFERED, never what's ADMISSIBLE.
  const all = opts?.includeExperimental ? listNumeraires(chainId) : listLiveNumeraires(chainId);
  const selected = resolveNumeraire(chainId, selectedAddress);
  return all.map((n) => {
    const isDefault = isDefaultNumeraire(n);
    return {
      address: n.address,
      symbol: n.symbol,
      status: n.status,
      isDefault,
      selected: n.address === selected?.address,
      badge: isDefault ? "Default" : null,
      description: `Fees paid in ${n.symbol}.`,
      logo: numeraireLogo(n.symbol),
    };
  });
}

/**
 * The numeraire the form should behave as if selected: the allow-listed entry
 * for `address`, else the chain default, else null when the chain has none.
 */
export function resolveNumeraire(chainId: number, address?: unknown): Numeraire | null {
  const chosen = getNumeraire(chainId, address);
  if (chosen) return chosen;
  return listNumeraires(chainId).length > 0 ? defaultNumeraire(chainId) : null;
}

/** Whether `numeraire` is its own chain's default pairing. */
export function isDefaultNumeraire(numeraire: Numeraire): boolean {
  return numeraire.address === defaultNumeraire(numeraire.chainId).address;
}

/**
 * The value for the deploy call's optional `numeraire` field.
 *
 * Undefined on the default so an untouched launch sends a request body
 * byte-identical to today's — the picker is additive, not a rewrite of the
 * existing path.
 */
export function deployNumeraireParam(
  chainId: number,
  address?: unknown,
): string | undefined {
  const resolved = resolveNumeraire(chainId, address);
  if (!resolved || isDefaultNumeraire(resolved)) return undefined;
  return resolved.address;
}

/**
 * A raw fee amount rendered in its numeraire's own units.
 *
 * The admin revenue card used to do `Number(BigInt(raw)) / 1e18` under a
 * hardcoded "WETH" label. That field is denominated in whatever the pool pairs
 * against, not in WETH, and the snapshot has always carried the right width
 * beside it as `prices.numeraire.decimals`. Every numeraire being 18 decimals
 * made the shortcut invisible; at USDG's 6 it renders a real balance as 10^-12
 * of itself, so 1,234.56 USDG reads as 0.000000 — "no fees" — on a money screen.
 *
 * `decimals` is null in the snapshot exactly when the numeraire is not
 * allow-listed, i.e. when its width is genuinely unknown. Falling back to 18
 * there would be a guess printed as a number, so this returns an em dash and
 * lets the reader see that we do not know.
 */
export function formatNumeraireFeeAmount(
  raw: string | null | undefined,
  decimals: number | null | undefined,
  precision = 6,
): string {
  if (typeof decimals !== "number" || !Number.isFinite(decimals) || decimals < 0) return "—";
  if (!raw) return (0).toFixed(precision);

  let value: bigint;
  try {
    value = BigInt(raw);
  } catch {
    return "—";
  }
  return (Number(value) / 10 ** decimals).toFixed(precision);
}
