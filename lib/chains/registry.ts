/**
 * Chain registry — the single source of truth for every supported chain.
 *
 * Anything that used to hardcode `8453` (RPC, Clanker/Uniswap addresses, explorer,
 * WETH, GeckoTerminal slug, branding) reads from here by chainId instead. Adding a
 * chain is one entry; the toggle, filters, launch, trade, charts, admin, and badges
 * all pick it up.
 *
 * Addresses verified 2026-07-23 (see docs/superpowers/plans/2026-07-23-robinhood-chain-toggle.md).
 */
import { defineChain, type Chain } from "viem";
import { base, arbitrum } from "viem/chains";

/** Robinhood Chain (4663) — Arbitrum-based Ethereum L2, mainnet launched 2026-07-01. */
export const robinhoodChain: Chain = defineChain({
  id: 4663,
  name: "Robinhood Chain",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: {
    default: {
      http: [process.env.ROBINHOOD_RPC_URL || "https://rpc.mainnet.chain.robinhood.com"],
    },
  },
  blockExplorers: {
    default: { name: "Blockscout", url: "https://robinhoodchain.blockscout.com" },
  },
});

export interface ChainConfig {
  chainId: number;
  key: "base" | "robinhood" | "arbitrum";
  label: string;
  logo: string; // public asset path — rendered by <ChainBadge/>
  viemChain: Chain;
  rpcUrl: string;
  geckoTerminalSlug: string;
  explorerTxUrl: (h: string) => string;
  explorerTokenUrl: (a: string) => string;
  explorerAddressUrl: (a: string) => string;
  weth: `0x${string}`;
  clankerLocker: `0x${string}`; // LpLocker — read reward positions (tokenRewards)
  clankerVault: `0x${string}`; // vault (vested-token claim)
  feeLocker: `0x${string}`; // per-recipient permissionless claim
  // The Clanker fee hook ENABLED on this chain's factory (what tokens actually use):
  // Base runs the dynamic-fee hook v2; Robinhood only has the static-fee hook enabled.
  poolHook: `0x${string}`;
  // Deploy-time fee model. "dynamic" → FEE_CONFIGS.Dynamic3 + sniper fees (Base);
  // "static" → FEE_CONFIGS.StaticBasic, sniper handled by the MEV module (Robinhood).
  feeType: "dynamic" | "static";
  // Whether the anti-sniper descending fee (80%→5%) is actually applied on this
  // chain. Base (dynamic hook V2) and Robinhood (static MEV module) encode it into
  // mevModuleData; Arbitrum has NO mevModuleV2, so the SDK emits empty mevModuleData
  // and the fee is silently dropped (verified on-chain 2026-08-05). The create form
  // hides the sniper controls when this is false so we don't imply protection that
  // isn't applied.
  supportsAntiSniper: boolean;
  uniPoolManager: `0x${string}`;
  uniUniversalRouter: `0x${string}`;
  uniQuoter: `0x${string}`;
  uniStateView: `0x${string}`;
  permit2: `0x${string}`;
  // Holder-data source. Moralis indexes Base but NOT Robinhood (chain 0x1237 is
  // rejected as an invalid enum), so Robinhood reads holders from its Blockscout
  // explorer instead. Exactly one of these is set per chain.
  moralisChain?: string; // Moralis `chain` param (e.g. "base"); undefined ⇒ unsupported
  blockscoutApiBase?: string; // e.g. "https://…blockscout.com/api/v2"; holders via Blockscout
}

/** Permit2 is deployed at the same canonical address on every chain. */
const PERMIT2 = "0x000000000022D473030F116dDEE9F6B43aC78BA3" as const;

export const CHAINS: Record<number, ChainConfig> = {
  8453: {
    chainId: 8453,
    key: "base",
    label: "Base",
    logo: "/images/base.png",
    viemChain: base,
    // Resolution order matters because of WHERE this runs:
    //  - NEXT_PUBLIC_BASE_RPC_URL: the ONLY var the BROWSER can see (client-side
    //    deploys read chain.rpcUrl). Set it to a dedicated frontend RPC if wanted.
    //  - BASE_RPC_URL / ALCHEMY_API_KEY: SERVER-only (undefined in the browser), so
    //    they drive server reads only — the client never saw the Alchemy key.
    //  - Fallback: the official Base RPC, which allows browser/CORS requests. It
    //    replaces base.publicnode.com, which 403s browser origins and silently broke
    //    every client-side Base launch (the browser always fell through to it).
    rpcUrl:
      process.env.NEXT_PUBLIC_BASE_RPC_URL ||
      process.env.BASE_RPC_URL ||
      (process.env.ALCHEMY_API_KEY
        ? `https://base-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}`
        : "https://mainnet.base.org"),
    geckoTerminalSlug: "base",
    explorerTxUrl: (h) => `https://basescan.org/tx/${h}`,
    explorerTokenUrl: (a) => `https://basescan.org/token/${a}`,
    explorerAddressUrl: (a) => `https://basescan.org/address/${a}`,
    weth: "0x4200000000000000000000000000000000000006",
    // LP locker — the current Clanker v4 DEPLOY target on Base (== clanker-sdk
    // ClankerDeployments[8453].clanker_v4.related.locker). clanker-sdk 4.2.19
    // (PR #97) moved this from the previous 0x63D2…3496 to the address below, so
    // every coin launched after that bump registers its reward positions here.
    // The old locker still holds pre-bump coins (SENTRA/JIG/TERM/…) and is kept
    // as a read/claim fallback in clankerFeeCronPlan.LEGACY_LOCKERS[8453].
    clankerLocker: "0xffA37784D619F228D8B379d287a4D7282e500762",
    clankerVault: "0x8E845EAd15737bF71904A30BdDD3aEE76d6ADF6C",
    feeLocker: "0xF3622742b1E446D92e45E22923Ef11C2fcD55D68",
    poolHook: "0xd60D6B218116cFd801E28F78d011a203D2b068Cc", // dynamic-fee hook v2
    feeType: "dynamic",
    supportsAntiSniper: true, // mevModuleV2 present
    uniPoolManager: "0x498581fF718922c3f8e6a244956aF099B2652b2b",
    uniUniversalRouter: "0x6ff5693b99212da76ad316178a184ab56d299b43",
    uniQuoter: "0x0d5e0f971ed27fbff6c2837bf31316121532048d",
    uniStateView: "0xa3c0c9b65bad0b08107aa264b0f3db444b867a71",
    permit2: PERMIT2,
    moralisChain: "base",
  },
  4663: {
    chainId: 4663,
    key: "robinhood",
    label: "Robinhood Chain",
    logo: "/images/robinhood.png",
    viemChain: robinhoodChain,
    // Same resolution model as Base (see 8453 above): NEXT_PUBLIC_* is the only
    // var the BROWSER sees, so client-side Robinhood deploys use it or the public
    // fallback — the server-only ALCHEMY_API_KEY drives SERVER reads/deploys
    // (incl. the gas-wallet sponsored path) without ever leaking the key to the
    // client. Alchemy is the primary server RPC when the key is present; the
    // official public RPC is the last-resort fallback.
    rpcUrl:
      process.env.NEXT_PUBLIC_ROBINHOOD_RPC_URL ||
      process.env.ROBINHOOD_RPC_URL ||
      (process.env.ALCHEMY_API_KEY
        ? `https://robinhood-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}`
        : "https://rpc.mainnet.chain.robinhood.com"),
    geckoTerminalSlug: "robinhood",
    explorerTxUrl: (h) => `https://robinhoodchain.blockscout.com/tx/${h}`,
    explorerTokenUrl: (a) => `https://robinhoodchain.blockscout.com/token/${a}`,
    explorerAddressUrl: (a) => `https://robinhoodchain.blockscout.com/address/${a}`,
    weth: "0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73",
    // Clanker migrated this on-chain at block 31083629; the previous locker
    // (0x290F735F63824BB5836cDe24a35F5103A5B5Bc99) is DISABLED on the factory,
    // so deploys against it revert LockerNotEnabled(). Coins launched before that
    // date still hold positions in the old locker.
    clankerLocker: "0xE4910b09709423aFafD995dD76D8A81CF9134A09",
    clankerVault: "0x99B2a80ed21c7af1F5cc1A97383DADeEC7DD1427",
    feeLocker: "0x88db2340bE5991B2b5Fca2Baee39B5CE048Cd70c",
    // Robinhood's factory only has the STATIC hook enabled; the dynamic hook
    // (0x65efDF8C…) is deployed but reverts HookNotEnabled on deploy (verified on-chain).
    poolHook: "0x48B8F6AD3A1b4aA477314c9a23035b8F84dDe8cc", // static-fee hook v2
    feeType: "static",
    supportsAntiSniper: true, // static MEV module carries the sniper fee
    uniPoolManager: "0x8366a39cc670b4001a1121b8f6a443a643e40951",
    uniUniversalRouter: "0x8876789976decbfcbbbe364623c63652db8c0904",
    uniQuoter: "0x8dc178efb8111bb0973dd9d722ebeff267c98f94",
    uniStateView: "0xf3334192d15450cdd385c8b70e03f9a6bd9e673b",
    permit2: PERMIT2,
    // Moralis doesn't index Robinhood yet; use the chain's Blockscout explorer.
    blockscoutApiBase: "https://robinhoodchain.blockscout.com/api/v2",
  },
  42161: {
    chainId: 42161,
    key: "arbitrum",
    label: "Arbitrum",
    logo: "/images/arbitrum.png",
    viemChain: arbitrum,
    // Same resolution model as Base/Robinhood: NEXT_PUBLIC_* is the only var the
    // BROWSER sees (client-side deploys use it or the public fallback); the
    // server-only ALCHEMY_API_KEY drives server reads/deploys (incl. the
    // gas-wallet sponsored path) without leaking the key to the client.
    rpcUrl:
      process.env.NEXT_PUBLIC_ARBITRUM_RPC_URL ||
      process.env.ARBITRUM_RPC_URL ||
      (process.env.ALCHEMY_API_KEY
        ? `https://arb-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}`
        : "https://arb1.arbitrum.io/rpc"),
    geckoTerminalSlug: "arbitrum",
    explorerTxUrl: (h) => `https://arbiscan.io/tx/${h}`,
    explorerTokenUrl: (a) => `https://arbiscan.io/token/${a}`,
    explorerAddressUrl: (a) => `https://arbiscan.io/address/${a}`,
    weth: "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1",
    clankerLocker: "0xF3622742b1E446D92e45E22923Ef11C2fcD55D68",
    clankerVault: "0xa1da0600Eb4A9F3D4a892feAa2c2caf80A4A2f14",
    feeLocker: "0x92C0DCbAba17b0F5f3a7537dA82c0F80520e4dF6",
    // Arbitrum's factory has the DYNAMIC hook enabled (verified on-chain
    // 2026-08-03: a Dynamic3 deploy simulates OK), so — unlike Robinhood —
    // dynamic is the default here, at parity with Base.
    poolHook: "0xFd213BE7883db36e1049dC42f5BD6A0ec66B68cC", // dynamic-fee hook
    feeType: "dynamic",
    supportsAntiSniper: false, // NO mevModuleV2 on Arbitrum → sniper fee is dropped
    uniPoolManager: "0x360e68faccca8ca495c1b759fd9eee466db9fb32",
    uniUniversalRouter: "0xa51afafe0263b40edaef0df8781ea9aa03e381a3",
    uniQuoter: "0x3972c00f7ed4885e145823eb7c655375d275a1c5",
    uniStateView: "0x76fd297e2d437cd7f76d50f01afe6160f86e9990",
    permit2: PERMIT2,
    moralisChain: "arbitrum",
  },
};

export const SUPPORTED_CHAIN_IDS = [8453, 4663, 42161] as const;
export const DEFAULT_CHAIN_ID = 8453;
export const CHAIN_BY_KEY = {
  base: CHAINS[8453],
  robinhood: CHAINS[4663],
  arbitrum: CHAINS[42161],
} as const;

export function isSupportedChain(id: number): id is 8453 | 4663 | 42161 {
  return id === 8453 || id === 4663 || id === 42161;
}

/**
 * The viem Chain objects for every supported chain, in registry order (Base
 * first). The wallet provider (Privy/wagmi) spreads this into `supportedChains`
 * so adding a chain to the registry makes it wallet-switchable with no edit to
 * the provider. Typed as a non-empty tuple to satisfy Privy's config.
 */
export const SUPPORTED_VIEM_CHAINS = SUPPORTED_CHAIN_IDS.map(
  (id) => CHAINS[id].viemChain,
) as [Chain, ...Chain[]];

/** Resolve a ChainConfig, throwing on an unsupported chainId. */
export function getChain(chainId: number): ChainConfig {
  const c = CHAINS[chainId];
  if (!c) throw new Error(`Unsupported chainId: ${chainId}`);
  return c;
}
