"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import { validateTokenContent } from "@/lib/validation/tokenContent";
import { isBlockedAppUrl } from "@/lib/validation/appUrl";
import { X402_SPLIT } from "@/lib/config/x402SplitConfig";
import { IoIosWarning } from "react-icons/io";
import { FieldLabel, SectionHeader } from "../ui/FieldBits";
import { IoInformationCircle } from "react-icons/io5";
import { useClankerDeployment } from "@/hooks/useClankerDeployment";
import { useSponsoredLaunch } from "@/hooks/useSponsoredLaunch";
import {
  sniperFeesFromInput,
  SNIPER_SECONDS_MAX,
} from "@/lib/launch/clankerConfig";
import { buildSponsoredLaunchBody } from "@/lib/launch/sponsoredLaunchBody";
import {
  deployNumeraireParam,
  numeraireCopy,
  numeraireOptions,
  resolveNumeraire,
} from "@/lib/launch/numeraireCopy";
import { NumeraireField } from "./NumeraireField";
import { coinPageUrl } from "@/lib/launch/coinRedirect";
import { useEnsureNetwork } from "@/hooks/useEnsureNetwork";
import { useActiveChain } from "@/app/providers/ChainProvider";
import { getChain, CHAINS, SUPPORTED_CHAIN_IDS } from "@/lib/chains/registry";

import { ToastContainer } from "../ui/ToastContainer";
import ConnectWalletButton from "../ConnectWallet";

/**
 * Map a raw deploy/launch error (wallet rejections, config errors, RPC hiccups,
 * or a raw stack) to a clear, human-readable message. Keeps already-friendly
 * messages as-is; never surfaces a bare "something went wrong" or a JS error dump.
 */
function friendlyLaunchError(raw?: string | null): string {
  const msg = (raw || "").toLowerCase();
  if (!msg) return "We couldn't launch your token. Please try again.";
  if (msg.includes("user rejected") || msg.includes("denied") || msg.includes("user cancel") || msg.includes("rejected the request"))
    return "You cancelled the transaction in your wallet.";
  if (msg.includes("insufficient funds"))
    return "Your wallet doesn't have enough ETH to cover gas. Add a little ETH and try again.";
  if (msg.includes("switch your wallet") || msg.includes("base network") || msg.includes("network"))
    return "Please switch your wallet to the correct network and try again.";
  if (msg.includes("vault percentage") || msg.includes("of supply"))
    return "Vault must lock between 1% and 30% of supply.";
  if (msg.includes("lockup") || msg.includes("cliff"))
    return "Vault cliff must be at least 7 days.";
  if (msg.includes("timeout") || msg.includes("network") || msg.includes("failed to fetch"))
    return "Network hiccup — please try again in a moment.";
  // Already-specific, user-facing messages pass through unchanged.
  if (
    msg.includes("failed to save") ||
    msg.includes("connect your wallet") ||
    msg.includes("wallet is not configured") ||
    msg.includes("contact support") ||
    msg.includes("at least 7 days") ||
    msg.includes("30% of supply") ||
    msg.includes("recipients aren't supported")
  )
    return raw as string;
  return "We couldn't launch your token. Please check your inputs and try again.";
}

export default function CreateSection({
  referralCode,
  mode,
  previewNumeraires,
}: {
  referralCode?: string;
  mode?: string;
  /** QA-only: reveal experimental numeraires in the picker (URL-gated, ?preview=1). */
  previewNumeraires?: boolean;
}) {
  const {
    authenticated,
    login,
    user,
    linkTwitter,
    unlinkTwitter,
    getAccessToken,
  } = usePrivy();
  const { wallets } = useWallets();
  const {
    deployToken,
    txHash: deployTxHash,
    error: deployError,
    clearError,
  } = useClankerDeployment();
  const { checkEligibility: checkSponsorEligibility, launchSponsored } =
    useSponsoredLaunch();
  const { chainId: activeChainId, setChainId } = useActiveChain();
  const activeChain = getChain(activeChainId);
  const { isCorrectNetwork, isSwitching, retrySwitchNetwork } =
    useEnsureNetwork(activeChainId);

  // NOTE: credits are intentionally not surfaced in this UI. "Build it for me"
  // generation is still metered server-side (/api/internal/idea returns 402 when
  // the balance is short) — that system is untouched; we just don't show a credit
  // balance or a client-side credit gate here.

  // Navigation state (Wizard layout)
  const router = useRouter();
  const isImportMode = mode === "import";
  // "Build it for me" is disabled — there's no card-selection screen anymore.
  // Every visit to /create (the plain "Launch" entry and the legacy
  // "?mode=import" link alike) lands directly on the agent form.
  const [activeSection, setActiveSection] = useState<
    "none" | "app" | "socials" | "token"
  >("app");
  const [agreedToTerms, setAgreedToTerms] = useState(false);

  // Load the signed-in user's tokens when the Import flow activates and
  // they start considering "attach to existing" as a target. Cheap enough
  // to fetch eagerly — one indexed query for ≤50 tokens. Guarded by
  // authenticated so we don't hammer the endpoint for anonymous viewers.
  useEffect(() => {
    if (!isImportMode || !authenticated) return;
    let cancelled = false;
    setLoadingMyTokens(true);
    (async () => {
      try {
        const token = await getAccessToken();
        const res = await fetch("/api/v1/users/me/tokens", {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          tokens?: Array<{
            tokenAddress: string;
            name: string;
            symbol: string;
            imageUrl: string | null;
          }>;
        };
        if (!cancelled) setMyTokens(data.tokens ?? []);
      } catch {
        /* surface only via empty dropdown */
      } finally {
        if (!cancelled) setLoadingMyTokens(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isImportMode, authenticated, getAccessToken]);

  useEffect(() => {
    if (isImportMode) return; // already set via initial state
    const section = localStorage.getItem("privy_oauth_return_section");
    if (section) {
      localStorage.removeItem("privy_oauth_return_section");
      setActiveSection(section as "none" | "app" | "socials" | "token");
    }
  }, [isImportMode]);

  useEffect(() => {
    window.scrollTo({
      top: 0,
      behavior: "instant",
    });
  }, [activeSection]);

  // App Section State
  // Initial value for import mode was renamed to "Import my app" in PR #44
  // (lamak's profile/header refactor); everywhere else in this file now
  // compares against "Import my app". Left as the old string, the import
  // flow silently falls into the generic validation branch and Next stays
  // disabled.
  // "Build it for me" is disabled — the agent ("Import my app") flow is the
  // only path now, so default to it regardless of the entry point.
  const [appType, setAppType] = useState("Import my app");
  // Import-flow target. Three paths:
  //   "new"       — launch a fresh token alongside the app (default).
  //   "existing"  — attach the app to one of the user's previously-
  //                 deployed tokens on tokens.fun (dropdown).
  //   "external"  — import any Base-chain token by contract address
  //                 (Clanker, doppler, etc — same model as MINI), then
  //                 attach the app to that newly-imported row.
  // Bring-your-own-agent always launches a fresh coin now, so importTarget is
  // pinned to "new" (the selector + attach paths were removed from the wizard).
  // The union type is kept so the still-present (unreachable) attach blocks
  // typecheck; the setter is gone since nothing changes it anymore.
  const [importTarget] = useState<"new" | "existing" | "external">("new");
  const [selectedExistingToken, setSelectedExistingToken] =
    useState<string>("");
  const [myTokens, setMyTokens] = useState<
    Array<{
      tokenAddress: string;
      name: string;
      symbol: string;
      imageUrl: string | null;
    }>
  >([]);
  const [loadingMyTokens, setLoadingMyTokens] = useState(false);
  // External token import by address (Clanker / doppler / any Base token).
  const [externalAddressInput, setExternalAddressInput] = useState("");
  const [externalPreview, setExternalPreview] = useState<{
    tokenAddress: string;
    name: string;
    symbol: string;
    imageUrl: string | null;
  } | null>(null);
  const [externalLoading, setExternalLoading] = useState(false);
  const [externalError, setExternalError] = useState<string | null>(null);
  const [buildMethod, setBuildMethod] = useState<"prompt" | "template" | "">(
    "",
  );
  const [appName, setAppName] = useState("");
  const [appIdea, setAppIdea] = useState("");
  // The "Audience" selector (Agents & Humans / Agents Only) was removed
  // from the UI but the downstream payload and canProceed() validation
  // still reference this value. Default to a sensible preset so Next can
  // unlock and minidev-backend receives a non-empty audience in the
  // generation request. When the Audience UI is reintroduced, swap this
  // back to "".
  const [audience, setAudience] = useState("Agents & Humans");

  // App Section: Scratch (Template)
  const [template, setTemplate] = useState("");
  const [appPrompt, setAppPrompt] = useState("");
  const [appNiche, setAppNiche] = useState("");
  const [selectedTheme, setSelectedTheme] = useState("minidev-sunset");

  // App Section: Import
  const [category, setCategory] = useState("");
  const [isCategoryOpen, setIsCategoryOpen] = useState(false);
  const [appUrl, setAppUrl] = useState("");

  // Token Section State
  // Network is driven by the shared ChainProvider (same source as the top navbar
  // toggle). Selecting a chain here calls setChainId, which updates the toggle AND
  // the deploy chain (deployToken uses activeChainId). Derived label kept for the
  // existing "network selected" validation checks.
  const network = activeChain.label;
  const [tokenSymbol, setTokenSymbol] = useState("");
  const [appIconPreview, setAppIconPreview] = useState("");
  const [appIconUrl, setAppIconUrl] = useState("");
  const [appTokenURI, setAppTokenURI] = useState("");
  const [useGeneratedImage, setUseGeneratedImage] = useState(true);

  // Custom slug (Start from scratch / prompt only)
  const [customSlug, setCustomSlug] = useState("");
  const [slugAvailable, setSlugAvailable] = useState<boolean | null>(null);
  const [slugChecking, setSlugChecking] = useState(false);

  // Revenue Section State (Import mode)
  const [duneQueryIds, setDuneQueryIds] = useState("");
  const [duneRevenueColumn, setDuneRevenueColumn] = useState("");

  // Per-token buyback: % of LP fees routed to the dedicated Turnkey wallet
  // that buys back & burns this token. Defaults to 0 (disabled) — creator
  // opts in by entering a percentage. When 0, no Turnkey sub-org is
  // provisioned and no buyback beneficiary is added to the Doppler deploy.
  // Range 0–95 (clamped server-side too). Immutable after deploy because
  // Doppler beneficiaries are baked into the locker.
  const [buybackPercent, setBuybackPercent] = useState(0);
  // UI toggle for the buyback section. Off by default. Turning it on seeds a
  // default percentage; turning it off resets buybackPercent to 0 (disabled).
  const [buybackEnabled, setBuybackEnabled] = useState(false);

  // Capabilities step — create a tokens.fun API key (same endpoint the navbar
  // Skill dialog uses) and surface a ready-to-paste prompt for the agent.
  const [agentApiKey, setAgentApiKey] = useState<string | null>(null);
  // minidev key id — captured so we can scope the key to the agent's coin at
  // launch (apps built with it then route x402 to the agent's split).
  const [agentApiKeyId, setAgentApiKeyId] = useState<string | null>(null);
  const [agentApiKeyCreating, setAgentApiKeyCreating] = useState(false);
  const [agentApiKeyError, setAgentApiKeyError] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  // Vault/Config State
  const [enableVault, setEnableVault] = useState(false);
  // Vault is optional and off by default. `vaultPctStr` backs the % input as a
  // raw string so the user can type (and see) "0" — a plain number binding with
  // `value={n || ""}` renders 0 as empty. `vaultPercentage` is the parsed number
  // used for logic; 0 (or empty) means no vault.
  const [vaultPctStr, setVaultPctStr] = useState("");
  const [vaultPercentage, setVaultPercentage] = useState(0);
  const [vaultLockupDays, setVaultLockupDays] = useState(30);
  const [vaultVestingDays, setVaultVestingDays] = useState(0);
  // Anti-sniper descending fee — on for every launch. Fixed 80% → 5% decay
  // (matches Clanker); only the decay window (seconds) is creator-editable.
  const SNIPER_FLOOR_PCT = 5;
  const [sniperSeconds, setSniperSeconds] = useState(120);
  const [vestingRecipients, setVestingRecipients] = useState<
    { address: string; percentage: number }[]
  >([]);

  // Social/Metadata State
  const [showMetadata, setShowMetadata] = useState(false);
  const [showInitialBuy, setShowInitialBuy] = useState(false);
  // Defaults to 0: a pre-filled amount is money the creator did not ask to
  // spend. Toggling the control on must never itself commit them to a buy.
  const [devBuyAmount, setDevBuyAmount] = useState("0");
  const [showVesting, setShowVesting] = useState(false);
  const [showRewards, setShowRewards] = useState(true);
  // Master "Advanced" disclosure — hides every optional group (links, initial
  // buy, vesting, rewards/fees, creator wallet) behind one toggle, closed by
  // default so the launch form stays a short, toy-like single screen.
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [tokenWebsite, setTokenWebsite] = useState("");
  const [tokenTwitter, setTokenTwitter] = useState("");
  const [tokenTelegram, setTokenTelegram] = useState("");
  const [tokenFarcaster, setTokenFarcaster] = useState("");

  // ── Numeraire (what the pool is paired against) ──────────────────────────
  // Holds the raw picked address; "" means "whatever this chain's default is".
  // Everything downstream is DERIVED, never mirrored into state, so switching
  // chains needs no reset effect: non-WETH numeraires are Robinhood-only, and on any other chain
  // `resolveNumeraire` simply resolves back to that chain's WETH.
  const [numeraireAddress, setNumeraireAddress] = useState("");
  const numeraireChoices = useMemo(
    () => numeraireOptions(activeChainId, numeraireAddress, { includeExperimental: previewNumeraires }),
    [activeChainId, numeraireAddress, previewNumeraires],
  );
  const selectedNumeraire = useMemo(
    () => resolveNumeraire(activeChainId, numeraireAddress),
    [activeChainId, numeraireAddress],
  );
  // Every "(paid in X)" string on this form. Identical to the previous hard-coded
  // WETH copy whenever WETH is selected — locked by __tests__/launch/numeraireCopy.
  const feeCopy = useMemo(
    () => (selectedNumeraire ? numeraireCopy(selectedNumeraire) : null),
    [selectedNumeraire],
  );

  // Reward Recipient State
  const [rewardAddress, setRewardAddress] = useState("");
  const [creatorWallet, setCreatorWallet] = useState("");
  const [creatorEmail, setCreatorEmail] = useState("");

  // ── Eligibility state ────────────────────────────────────────────────────
  const [eligibilityStatus, setEligibilityStatus] = useState<{
    eligible: boolean;
    todayCount?: number;
    maxPerDay?: number;
    checks: {
      twitter?: { passed: boolean; reason?: string };
      farcaster?: { passed: boolean; reason?: string };
      onchain?: { passed: boolean; reason?: string };
      dailyLimit?: { passed: boolean; reason?: string };
    };
  } | null>(null);
  const [eligibilityLoading, setEligibilityLoading] = useState(false);
  // Gas-sponsorship (free launch) decision, surfaced so a creator can see WHY a
  // launch isn't free instead of the flow silently falling back to a self-signed
  // (pay-your-own-gas) launch. This is SEPARATE from content eligibility above:
  // it's the numeraire-independent SponsorDecision (disabled / gas-wallet-low /
  // per-twitter-cap / global-cap / twitter-bar).
  const [sponsorInfo, setSponsorInfo] = useState<{
    eligible: boolean;
    reason?: string;
    remaining?: number;
  } | null>(null);

  // ---- localStorage persistence for form draft ----
  const DRAFT_KEY = "crystals_create_draft";

  // Restore draft on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem(DRAFT_KEY);
      if (!saved) return;
      const draft = JSON.parse(saved);
      // "Build it for me" is disabled — never restore a saved appType (it could
      // be the old "Build it for me" value); the agent flow is the only path.
      // if (draft.appType && !isImportMode) setAppType(draft.appType);
      // if (draft.buildMethod) setBuildMethod(draft.buildMethod);
      if (draft.appName) setAppName(draft.appName);
      if (draft.appIdea) setAppIdea(draft.appIdea);
      if (draft.audience) setAudience(draft.audience);
      // if (draft.template) setTemplate(draft.template);
      if (draft.appNiche) setAppNiche(draft.appNiche);
      if (draft.appPrompt) setAppPrompt(draft.appPrompt);
      if (draft.selectedTheme) setSelectedTheme(draft.selectedTheme);
      // if (draft.category) setCategory(draft.category);
      if (draft.appUrl) setAppUrl(draft.appUrl);
      if (draft.tokenSymbol) setTokenSymbol(draft.tokenSymbol);
      if (draft.devBuyAmount) setDevBuyAmount(draft.devBuyAmount);
      if (draft.customSlug) setCustomSlug(draft.customSlug);
      if (draft.duneQueryIds) setDuneQueryIds(draft.duneQueryIds);
      if (draft.duneRevenueColumn)
        setDuneRevenueColumn(draft.duneRevenueColumn);
      if (
        typeof draft.buybackPercent === "number" &&
        draft.buybackPercent >= 0 &&
        draft.buybackPercent <= 95
      ) {
        setBuybackPercent(draft.buybackPercent);
        if (draft.buybackPercent > 0) setBuybackEnabled(true);
      }
      if (draft.tokenWebsite) setTokenWebsite(draft.tokenWebsite);
      if (draft.tokenTwitter) setTokenTwitter(draft.tokenTwitter);
      if (draft.tokenTelegram) setTokenTelegram(draft.tokenTelegram);
      if (draft.tokenFarcaster) setTokenFarcaster(draft.tokenFarcaster);
      if (draft.creatorEmail) setCreatorEmail(draft.creatorEmail);
      if (draft.appIconUrl) {
        setAppIconUrl(draft.appIconUrl);
        setAppIconPreview(draft.appIconUrl);
        setUseGeneratedImage(false);
        // Restore the metadata URI too, else a restored draft launches with an
        // image but no tokenURI (breaks the sponsored path).
        if (draft.appTokenURI) setAppTokenURI(draft.appTokenURI);
      }
    } catch {
      /* ignore corrupt data */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Save draft on every change
  useEffect(() => {
    const draft = {
      appType,
      buildMethod,
      appName,
      appIdea,
      audience,
      template,
      appPrompt,
      selectedTheme,
      category,
      appUrl,
      tokenSymbol,
      devBuyAmount,
      duneQueryIds,
      duneRevenueColumn,
      buybackPercent,
      tokenWebsite,
      tokenTwitter,
      tokenTelegram,
      tokenFarcaster,
      creatorEmail,
      customSlug,
    };
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch {
      /* quota */
    }
  }, [
    appType,
    buildMethod,
    appName,
    appIdea,
    audience,
    template,
    appPrompt,
    selectedTheme,
    category,
    appUrl,
    tokenSymbol,
    devBuyAmount,
    duneQueryIds,
    duneRevenueColumn,
    buybackPercent,
    tokenWebsite,
    tokenTwitter,
    tokenTelegram,
    tokenFarcaster,
    creatorEmail,
    customSlug,
  ]);

  const clearDraft = useCallback(() => {
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      /* ignore */
    }
  }, []);

  // Debounced slug availability check
  useEffect(() => {
    const slug = customSlug.trim().toLowerCase();
    if (!slug) {
      setSlugAvailable(null);
      return;
    }
    if (!/^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/.test(slug)) {
      setSlugAvailable(false);
      return;
    }
    setSlugChecking(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/check-slug?slug=${encodeURIComponent(slug)}`,
        );
        const data = await res.json();
        setSlugAvailable(data.available);
      } catch {
        setSlugAvailable(null);
      } finally {
        setSlugChecking(false);
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [customSlug]);

  // Derive connected social accounts from Privy user
  const twitterAccount = user?.linkedAccounts?.find(
    (account: any) => account.type === "twitter_oauth",
  ) as
    | { type: string; username?: string; name?: string; subject?: string }
    | undefined;

  const derivedUsername = "";

  // Referral state
  const [referrerWallet, setReferrerWallet] = useState<string | null>(null);

  // Launch state
  const [launching, setLaunching] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [launchStatus, setLaunchStatus] = useState("");
  // Set when a coin is minted on-chain but its save fails — blocks a duplicate
  // launch (see the guard at the top of handleLaunch). A ref, not state, because
  // it must gate the very next click synchronously without a re-render.
  const deployedButUnsavedAddrRef = useRef<string | null>(null);
  const [showToast, setShowToast] = useState(false); // Success toast state

  // Resolve referral code to wallet address
  useEffect(() => {
    if (referralCode) {
      console.log("[CreateSection] Resolving referral code:", referralCode);
      fetch(`/api/referral/lookup?code=${referralCode}`)
        .then((res) => res.json())
        .then((data) => {
          console.log("[CreateSection] Referral lookup result:", data);
          if (data.found) {
            setReferrerWallet(data.walletAddress);
          }
        })
        .catch(console.error);
    }
  }, [referralCode]);

  // Pre-fill prompt when template is selected
  useEffect(() => {
    if (template === "Launchpad") {
      setAppNiche("Build a launchpad for ");
    }
  }, [template]);

  // Audience is now sent as a structured field on the request body
  // (minidev-backend's /api/internal/idea normalizes it and persists it
  // on the projects.audience column, which the generation pipeline locks
  // Stage 1's classification to). The old prose modifier appended to the
  // prompt is gone — it was redundant once the structured field exists
  // and risked double-classifying when the LLM also tried to infer audience.
  const getFullPrompt = () => appPrompt;

  // Auto-populate creator wallet, email, and reward address
  useEffect(() => {
    if (authenticated && user?.wallet?.address && !creatorWallet) {
      setCreatorWallet(user.wallet.address);
    }
    if (authenticated && user?.wallet?.address && !rewardAddress) {
      setRewardAddress(user.wallet.address);
    }
    if (authenticated && user?.email?.address && !creatorEmail) {
      setCreatorEmail(user.email.address);
    }
  }, [authenticated, user, creatorWallet, creatorEmail, rewardAddress]);

  useEffect(() => {
    const privyUserId = user?.id;
    const wallet = user?.wallet?.address;
    const twitterUserId = twitterAccount?.subject;
    const twitterUsername = twitterAccount?.username;
    if (!privyUserId || !wallet || !twitterUserId || !twitterUsername) return;
    fetch("/api/link-twitter", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        privyUserId,
        walletAddress: wallet,
        twitterHandle: twitterUsername,
        twitterUserId,
      }),
    }).catch(() => {});
  }, [user?.id, user?.wallet?.address, twitterAccount]);

  // Run eligibility check when social accounts change OR when entering the token section
  useEffect(() => {
    if (!twitterAccount) {
      setEligibilityStatus(null);
      return;
    }
    // Always re-check when entering the token section — ensures daily limit is fresh
    let cancelled = false;
    setEligibilityStatus(null);
    setEligibilityLoading(true);
    getAccessToken().then(async (token) => {
      try {
        const res = await fetch("/api/check-eligibility", {
          method: "POST",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!cancelled && res.ok) {
          setEligibilityStatus(await res.json());
        }
      } catch {
        // Non-fatal — server gate still enforces hard block
      } finally {
        if (!cancelled) setEligibilityLoading(false);
      }
    });
    // Proactively resolve the gas-sponsorship decision too, so the launch button
    // can show whether this launch is free (and if not, exactly why) rather than
    // silently self-signing. Best-effort — a failure just leaves it unknown.
    checkSponsorEligibility(activeChainId)
      .then((d) => {
        if (!cancelled) setSponsorInfo(d);
      })
      .catch(() => {
        if (!cancelled) setSponsorInfo(null);
      });
    return () => { cancelled = true; };
  }, [twitterAccount, activeSection, getAccessToken, activeChainId, checkSponsorEligibility]);

  const [imageUploading, setImageUploading] = useState(false);

  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Show local preview immediately
    const reader = new FileReader();
    reader.onloadend = () => {
      setAppIconPreview(reader.result as string);
      setUseGeneratedImage(false);
    };
    reader.readAsDataURL(file);

    // Upload to Cloudinary immediately so URL persists across page reloads
    setImageUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const uploadToken = await getAccessToken();
      const res = await fetch("/api/upload-image", {
        method: "POST",
        headers: uploadToken ? { Authorization: `Bearer ${uploadToken}` } : {},
        body: formData,
      });
      if (res.ok) {
        const data = await res.json();
        setAppIconUrl(data.url);
        // Capture the metadata URI too — without it, a launch with an uploaded
        // image has no tokenURI, which breaks the gasless/sponsored path
        // (canSponsor requires a valid tokenURI).
        if (data.tokenURI) setAppTokenURI(data.tokenURI);
        // Persist Cloudinary URL + tokenURI in draft
        try {
          const saved = localStorage.getItem(DRAFT_KEY);
          const draft = saved ? JSON.parse(saved) : {};
          draft.appIconUrl = data.url;
          if (data.tokenURI) draft.appTokenURI = data.tokenURI;
          localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
        } catch {
          /* ignore */
        }
      } else if (res.status === 429) {
        setLaunchError(
          "Too many image uploads. Please wait a bit and try again.",
        );
      }
    } catch (err) {
      console.error("Image upload failed:", err);
    } finally {
      setImageUploading(false);
    }
  };

  // Auto-generated image URL based on ticker
  const generatedImageUrl = useMemo(() => {
    const ticker = tokenSymbol.trim() || "TOKEN";
    const params = new URLSearchParams({ ticker });
    return `/api/token-image?${params.toString()}`;
  }, [tokenSymbol]);

  // ── Content validation (derived) ─────────────────────────────────────────
  const contentValidation = useMemo(
    () => validateTokenContent({ name: appName, symbol: tokenSymbol, description: appIdea }),
    [appName, tokenSymbol, appIdea]
  );
  const symbolErrors = tokenSymbol
    ? contentValidation.errors.filter((e) => e.includes("symbol") || e.includes("ticker") || e.includes("$"))
    : [];
  const nameErrors = appName
    ? contentValidation.errors.filter(
        (e) =>
          e.includes("name") ||
          e.includes("URL") ||
          e.includes("address") ||
          e.includes("trademarked") ||
          e.includes("impersonation signal") ||
          e.includes("language")
      )
    : [];
  const descriptionErrors = appIdea
    ? contentValidation.errors.filter(
        (e) => e.includes("Description") || e.includes("financial") || e.includes("impersonation language")
      )
    : [];

  const getWordCount = (str: string) =>
    str.trim() === "" ? 0 : str.trim().split(/\s+/).length;

  // Validation Check before proceeding to next section
  const canProceed = () => {
    if (activeSection === "app") {
      if (appType === "Build it for me") {
        if (buildMethod === "") return false;
        if (buildMethod === "prompt") {
          if (!appName || !appIdea || !appPrompt) return false;
        } else if (buildMethod === "template") {
          if (!appName || !appIdea || !template || !appPrompt) return false;
        }
      } else {
        // Bring your own agent → launch a fresh coin for it. No URL (an
        // agent isn't a website) and no category. Apps it builds get added
        // later via the Skill. Just need a name and description.
        if (!appName || !appIdea) return false;
      }
    }
    if (activeSection === "app") {
      if (
        appType === "Build it for me" &&
        customSlug.trim() &&
        slugAvailable === false
      ) {
        return false;
      }
    }
    return true;
  };

  const focusFirstEmptyField = () => {
    const checkAndFocus = (id: string, condition: boolean) => {
      if (condition) {
        const el = document.getElementById(id);
        if (el) {
          el.focus();
          el.scrollIntoView({ behavior: "smooth", block: "center" });
          return true;
        }
      }
      return false;
    };

    if (activeSection === "app") {
      if (appType === "Build it for me" && buildMethod === "") return;

      if (checkAndFocus("field-appName", !appName)) return;

      if (appType === "Build it for me") {
        if (buildMethod === "prompt") {
          if (checkAndFocus("field-appPrompt-describe", !appPrompt)) return;
          if (checkAndFocus("field-appIdea", !appIdea)) return;
        } else if (buildMethod === "template") {
          if (checkAndFocus("field-template", !template)) return;
          if (checkAndFocus("field-appNiche", !!template && !appNiche)) return;
          if (checkAndFocus("field-appIdea", !appIdea)) return;
        }
      } else {
        if (checkAndFocus("field-appIdea", !appIdea)) return;
      }
    } else if (activeSection === "token") {
      if (checkAndFocus("field-tokenSymbol", !tokenSymbol)) return;
      if (checkAndFocus("field-agreedToTerms", !agreedToTerms)) return;
    }
  };

  /**
   * Attach-to-existing-token path for the Import flow. Skips token
   * deployment entirely and writes a single token_apps row via the
   * creator-gated POST endpoint we already built. Returns the user to the
   * target coin page, where the new app appears as a chip in the hero.
   */
  const handleAttachToExisting = async () => {
    if (!authenticated || !wallets.length) {
      login();
      return;
    }
    if (!selectedExistingToken) {
      focusFirstEmptyField();
      return;
    }
    if (!appName || !appUrl) {
      focusFirstEmptyField();
      return;
    }

    setLaunching(true);
    setLaunchError(null);

    try {
      const authToken = await getAccessToken();
      const res = await fetch(`/api/v1/coin/${selectedExistingToken}/apps`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({
          type: "external",
          name: appName.trim(),
          url: appUrl.trim(),
          imageUrl: appIconUrl || undefined,
          description: appIdea?.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLaunchError(
          data.error || `Failed to attach app (HTTP ${res.status})`,
        );
        setLaunching(false);
        return;
      }
      // Clear the local draft so subsequent visits don't pre-fill with
      // the just-attached app's data.
      try {
        clearDraft();
      } catch {
        /* ignore */
      }
      router.push(`/coin/${selectedExistingToken}`);
    } catch (err) {
      setLaunchError(
        err instanceof Error ? err.message : "Failed to attach app",
      );
      setLaunching(false);
    }
  };

  const handleLaunch = async () => {
    // Double-deploy guard: if a coin was already minted on-chain this session but
    // its save didn't land, a second Launch click would deploy a DUPLICATE coin
    // and burn gas again. Block it and point the user at the live coin instead.
    if (deployedButUnsavedAddrRef.current) {
      setLaunchError(
        `Your coin is already live on-chain (${deployedButUnsavedAddrRef.current}) from this session — it just didn't finish saving. Contact support with that address to get it recorded. Do NOT launch again or you'll deploy a duplicate and pay gas twice.`,
      );
      return;
    }
    if (!authenticated || !wallets.length) {
      login();
      return;
    }

    // Attach-to-existing and attach-to-external short-circuit the full
    // token-deploy flow. These paths pass through the same wizard (app,
    // socials, revenue, token summary) so creators review what they're
    // attaching, but no on-chain deploy happens; handleAttachToExisting
    // writes a token_apps row against the existing / just-imported token.
    if (
      appType === "Import my app" &&
      (importTarget === "existing" || importTarget === "external")
    ) {
      if (!agreedToTerms) {
        focusFirstEmptyField();
        return;
      }
      // Social account is optional (the server-side "verified social required"
      // gate was removed). A wallet-only creator can attach an app; socials are
      // still used for creator identity when connected, just not required.
      await handleAttachToExisting();
      return;
    }

    if (
      !appName ||
      !tokenSymbol ||
      !appIdea ||
      !agreedToTerms ||
      !network ||
      (appType === "Build it for me" &&
        buildMethod === "template" &&
        (!appPrompt || !template)) ||
      (appType === "Build it for me" &&
        buildMethod === "prompt" &&
        (!appIdea || !appPrompt))
    ) {
      focusFirstEmptyField();
      return;
    }

    if (!isCorrectNetwork) {
      setLaunchError(`Please switch to ${activeChain.label} network to deploy your token.`);
      return;
    }

    // Clanker's vault is single-recipient. Multiple vesting recipients would be
    // silently collapsed to the first (misallocating the rest's supply), so block
    // it until the multi-recipient airdrop path exists.
    if (enableVault && vestingRecipients.length > 1) {
      setLaunchError(
        "Multiple vesting recipients aren't supported yet. Please use a single vault recipient.",
      );
      return;
    }

    // Clanker vault limits enforced on-chain (min 7-day cliff, max 30% of supply);
    // catch them here so the user gets a clear message instead of an opaque deploy
    // revert / thrown config error.
    if (enableVault && vaultPercentage > 0) {
      if (vaultLockupDays < 7) {
        setLaunchError("Vault cliff must be at least 7 days (Clanker minimum).");
        return;
      }
      if (vaultPercentage > 30) {
        setLaunchError("Vault can lock at most 30% of supply (Clanker maximum).");
        return;
      }
    }

    setLaunching(true);
    setLaunchError(null);
    clearError();

    try {
      let imageUrl = appIconUrl;
      let tokenURI = appTokenURI;
      let imageCID = "";

      if (useGeneratedImage) {
        // Use the auto-generated image — fetch it as a blob and upload to Cloudinary
        setLaunchStatus("Generating token image...");
        const imgAuthToken = await getAccessToken();
        try {
          const genUrl = `${window.location.origin}/api/token-image?${new URLSearchParams({ ticker: tokenSymbol || "TOKEN" }).toString()}`;
          const blob = await fetch(genUrl).then((r) => r.blob());
          const file = new File([blob], "token-image.png", {
            type: "image/png",
          });
          const formData = new FormData();
          formData.append("file", file);

          const uploadRes = await fetch("/api/upload-image", {
            method: "POST",
            headers: imgAuthToken
              ? { Authorization: `Bearer ${imgAuthToken}` }
              : {},
            body: formData,
          });

          if (uploadRes.ok) {
            const uploadData = await uploadRes.json();
            imageUrl = uploadData.url;
            setAppIconUrl(imageUrl);
            if (uploadData.tokenURI) {
              tokenURI = uploadData.tokenURI;
              setAppTokenURI(tokenURI);
            }
            if (uploadData.imageCID) imageCID = uploadData.imageCID;
          }
        } catch (uploadErr) {
          console.error("Generated image upload failed:", uploadErr);
        }
      } else if (appIconPreview && !appIconUrl) {
        // User uploaded their own image
        setLaunchStatus("Uploading image...");
        const imgAuthToken2 = await getAccessToken();
        try {
          const blob = await fetch(appIconPreview).then((r) => r.blob());
          const file = new File([blob], "token-image.png", { type: blob.type });
          const formData = new FormData();
          formData.append("file", file);

          const uploadRes = await fetch("/api/upload-image", {
            method: "POST",
            headers: imgAuthToken2
              ? { Authorization: `Bearer ${imgAuthToken2}` }
              : {},
            body: formData,
          });

          if (uploadRes.ok) {
            const uploadData = await uploadRes.json();
            imageUrl = uploadData.url;
            setAppIconUrl(imageUrl);
            if (uploadData.tokenURI) {
              tokenURI = uploadData.tokenURI;
              setAppTokenURI(tokenURI);
            }
            if (uploadData.imageCID) imageCID = uploadData.imageCID;
          }
        } catch (uploadErr) {
          console.error("Image upload failed:", uploadErr);
        }
      }

      // Ensure a tokenURI exists before choosing the deploy path. The branches
      // above can leave it empty when the image was uploaded via the form
      // (appIconUrl set but tokenURI not captured), restored from a draft, or
      // skipped (the image is optional). A valid tokenURI is required for the
      // token metadata AND for the gasless/sponsored path (canSponsor). Build it
      // from the existing image if present, else an auto-generated placeholder.
      if (!tokenURI) {
        try {
          const uriToken = await getAccessToken();
          if (imageUrl) {
            const r = await fetch("/api/generate-token-uri", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                ...(uriToken ? { Authorization: `Bearer ${uriToken}` } : {}),
              },
              body: JSON.stringify({
                name: appName,
                symbol: tokenSymbol,
                description: appIdea || undefined,
                imageUrl,
              }),
            });
            if (r.ok) tokenURI = (await r.json()).tokenUri || tokenURI;
          } else {
            const genUrl = `${window.location.origin}/api/token-image?${new URLSearchParams({ ticker: tokenSymbol || "TOKEN" }).toString()}`;
            const blob = await fetch(genUrl).then((b) => b.blob());
            const fd = new FormData();
            fd.append("file", new File([blob], "token-image.png", { type: "image/png" }));
            fd.append("name", appName);
            fd.append("symbol", tokenSymbol);
            const up = await fetch("/api/upload-image", {
              method: "POST",
              headers: uriToken ? { Authorization: `Bearer ${uriToken}` } : {},
              body: fd,
            });
            if (up.ok) {
              const d = await up.json();
              imageUrl = d.url || imageUrl;
              tokenURI = d.tokenURI || tokenURI;
            }
          }
          if (tokenURI) setAppTokenURI(tokenURI);
        } catch (e) {
          console.error("[CreateSection] tokenURI fallback generation failed:", e);
        }
      }

      setLaunchStatus(
        `Deploying token on ${activeChain.label}... Please confirm in your wallet.`,
      );

      const socialUrls: string[] = [];
      if (tokenWebsite) socialUrls.push(tokenWebsite);
      if (tokenTwitter) socialUrls.push(tokenTwitter);
      if (tokenTelegram) socialUrls.push(tokenTelegram);
      if (tokenFarcaster) socialUrls.push(tokenFarcaster);

      const parsedDuneQueryIds =
        appType === "Import my app" && duneQueryIds.trim()
          ? [duneQueryIds.trim()]
          : undefined;

      const isSelfReferral =
        referrerWallet &&
        referrerWallet.toLowerCase() === creatorWallet.toLowerCase();
      const effectiveReferrer =
        referrerWallet && !isSelfReferral ? referrerWallet : undefined;

      console.log("[CreateSection] Deploy with referral:", {
        referralCode,
        referrerWallet,
        effectiveReferrer,
        isSelfReferral,
      });

      // Gasless path: if the session qualifies (verified Twitter + under the
      // per-Twitter cap) and this is a plain launch (ipfs metadata, no dev-buy,
      // no vault), the platform pays gas and the user signs NOTHING. Eligibility
      // is re-checked + enforced server-side. Otherwise fall back to the
      // client-signed pay-your-own-gas flow below.
      // buildSponsoredLaunchBody carries the selected numeraire to
      // /api/launch/sponsored, which re-validates it against the allow-list and
      // refuses BEFORE anything mints. Assembling the body there (not inline
      // here) is deliberate: this call site is JSX-adjacent and untestable in
      // this repo's vitest setup, and omitting the field once already shipped a
      // WETH coin to a creator who picked a non-WETH numeraire.
      const canSponsor =
        !!tokenURI &&
        /^(ipfs|https):\/\//.test(tokenURI) &&
        !(showInitialBuy && parseFloat(devBuyAmount) > 0) &&
        !(enableVault && vaultPercentage > 0);
      const useSponsored =
        canSponsor && (await checkSponsorEligibility(activeChainId)).eligible;

      let deployResult: Awaited<ReturnType<typeof deployToken>> | undefined;
      if (useSponsored) {
        setLaunchStatus("Launching — gas sponsored, no signature needed...");
        const s = await launchSponsored(
          buildSponsoredLaunchBody({
            // The sponsored route resolves this CODE server-side and pays the
            // referrer 500 bps. Without it a gas-sponsored launch silently drops
            // the referral, and the banner above still claims it applied.
            referralCode: effectiveReferrer ? (referralCode ?? undefined) : undefined,
            name: appName,
            symbol: tokenSymbol,
            tokenURI: tokenURI as string,
            chainId: activeChainId,
            imageUrl,
            description: appIdea,
            website: tokenWebsite,
            twitter: tokenTwitter,
            telegram: tokenTelegram,
            farcaster: tokenFarcaster,
            numeraireAddress,
          }),
        );
        if (s.success) {
          deployResult = { success: true, tokenAddress: s.tokenAddress, txHash: s.txHash };
        } else if (s.reason !== "gas-wallet-low") {
          // A genuine failure — surface it. But if the gas wallet simply can't
          // sponsor right now (drained/RPC blip between the eligibility preflight
          // and now), fall THROUGH to the user-signed path below instead of
          // blocking the launch.
          deployResult = { success: false, error: s.error };
        }
      }
      // Runs when the launch isn't sponsored, OR when the sponsored path bowed
      // out with gas-wallet-low — the user launches from their own wallet.
      if (!deployResult) {
        if (useSponsored) {
          setLaunchStatus("Sponsorship unavailable right now — launching from your wallet…");
        }
        deployResult = await deployToken({
        name: appName,
        symbol: tokenSymbol,
        chainId: activeChainId,
        // What the pool is paired against. Omitted when the creator left the
        // default selected, so an untouched launch sends the same body it always
        // has. A UX hint only — save-deployment re-checks the allow-list.
        numeraire: deployNumeraireParam(activeChainId, numeraireAddress),
        tokenURI: tokenURI || "",
        description: appIdea || undefined,
        socialMediaUrls: socialUrls.length > 0 ? socialUrls : undefined,
        imageUrl: imageUrl || undefined,
        // The creator's 40% LP-fee share is paid here (falls back to the signer).
        creatorRewardWallet: rewardAddress || creatorWallet || undefined,
        referrerWallet: effectiveReferrer || undefined,
        referralCode: effectiveReferrer ? referralCode : undefined,
        devBuyEth:
          showInitialBuy && parseFloat(devBuyAmount) > 0
            ? parseFloat(devBuyAmount)
            : undefined,
        // Anti-sniper descending fee: fixed 80% → 5%, creator-set decay window.
        // sniperFeesFromInput clamps the seconds to the SDK's valid range.
        sniperFees: sniperFeesFromInput(SNIPER_FLOOR_PCT, sniperSeconds),
        // Clanker's vault is single-recipient (no multi-recipient vesting split).
        // Only include a vault when a real percentage is set — 0%/empty = no vault
        // (a 0% vault would revert in buildClankerConfig).
        vault:
          enableVault && vaultPercentage > 0
            ? {
                percentage: vaultPercentage,
                lockupDays: vaultLockupDays,
                ...(vaultVestingDays ? { vestingDays: vaultVestingDays } : {}),
                recipient: (vestingRecipients[0]?.address ||
                  rewardAddress ||
                  creatorWallet) as `0x${string}`,
              }
            : undefined,
        // Non-deploy metadata forwarded to save-deployment. Social identity
        // (twitter/farcaster) is intentionally omitted — the server derives it
        // from the verified Privy session, never from this body.
        saveExtras: {
          imageCID: imageCID || undefined,
          category: category || template || undefined,
          // Coin-only: every web launch is a plain agent coin (chart-only page).
          tokenSource: "agent",
          appUrl:
            appType === "Import my app" && appUrl.trim() ? appUrl.trim() : undefined,
          duneQueryIds: parsedDuneQueryIds,
          duneRevenueColumn:
            appType === "Import my app" && duneRevenueColumn.trim()
              ? duneRevenueColumn.trim()
              : undefined,
          customSlug:
            appType === "Build it for me" && customSlug.trim()
              ? customSlug.trim()
              : undefined,
          creatorEmail: creatorEmail.trim() || undefined,
        },
      });
      }

      if (!deployResult.success || !deployResult.tokenAddress) {
        // A deployed-but-unsaved result means the coin IS live on-chain but the
        // DB save didn't land. Record the address so the next Launch click can't
        // mint a DUPLICATE, and surface the (already recovery-worded) error.
        if (deployResult.deployedButUnsaved && deployResult.tokenAddress) {
          deployedButUnsavedAddrRef.current = deployResult.tokenAddress;
          // Clear the token-identifying draft so a page refresh can't restore the
          // same name/symbol and tempt a duplicate launch of the already-live coin.
          clearDraft();
          // Surface the raw recovery message verbatim ("your coin is LIVE — don't
          // launch again, tx 0x…"). friendlyLaunchError would rewrite it into
          // generic retry guidance and drop the address/tx the user needs.
          setLaunchError(
            deployResult.error ?? friendlyLaunchError(deployResult.error),
          );
        } else {
          setLaunchError(friendlyLaunchError(deployResult.error));
        }
        setLaunching(false);
        setLaunchStatus("");
        return;
      }

      const tokenAddress = deployResult.tokenAddress;

      // Captured from /api/save-idea response below. Used for the
      // post-launch redirect: when an idea/build is created, route to
      // /app/[id] (the deployed-app surface) instead of /coin/[token]
      // (the token-market surface). Only the Build-it-for-me + idea
      // paths populate this — Import-my-app for an existing token still
      // falls back to /coin/[token] since there's no minidev project.
      let createdMinidevProjectId: string | null = null;

      if (appType === "Build it for me") {
        const isImmediateGeneration = buildMethod === "prompt";
        setLaunchStatus(
          isImmediateGeneration
            ? "Creating your app preview..."
            : "Saving your app idea...",
        );

        const fullPrompt = isImmediateGeneration ? appPrompt : getFullPrompt();

        const ideaAuthToken = await getAccessToken();
        const ideaRes = await fetch("/api/save-idea", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(ideaAuthToken
              ? { Authorization: `Bearer ${ideaAuthToken}` }
              : {}),
          },
          body: JSON.stringify({
            tokenAddress,
            tokenName: appName,
            tokenSymbol,
            description: appIdea,
            appPrompt: fullPrompt,
            template: isImmediateGeneration ? undefined : template,
            // Always send audience as a structured field. Backend's
            // /api/internal/idea normalizes "Agents Only" → 'agent' and
            // anything else → 'human', then persists on projects.audience
            // for the generation pipeline to lock against.
            audience,
            creatorWallet,
            rewardRecipientWallet: rewardAddress || creatorWallet,
            creatorEmail: creatorEmail || undefined,
            imageUrl: imageUrl || undefined,
            website: tokenWebsite || undefined,
            twitter: tokenTwitter || undefined,
            telegram: tokenTelegram || undefined,
            farcaster: tokenFarcaster || undefined,
            theme: isImmediateGeneration
              ? undefined
              : selectedTheme || undefined,
            slug: customSlug.trim() || undefined,
            creatorName:
              twitterAccount?.username ||
              creatorEmail?.split("@")[0] ||
              undefined,
            immediateGeneration: isImmediateGeneration || undefined,
          }),
        });

        // Read the response either way — on success we want the
        // tokenAppId / projectId to drive the post-launch redirect;
        // on error we want the message.
        const ideaData = (await ideaRes.json().catch(() => null)) as
          | { tokenAppId?: string | null; projectId?: string; ideaId?: string; error?: string }
          | null;

        if (!ideaRes.ok) {
          console.error("Failed to save idea:", ideaData);
        } else {
          // Prefer the canonical tokenApps.id (returned as `tokenAppId`)
          // for the redirect — that's what /app/[appId] uses as its
          // primary identifier and what other links across tokens.fun
          // point at. Fall back to the minidev project id when no
          // tokenApps row was created (legacy paths). Both forms resolve
          // via the OR lookup in fetchAppWithToken (47b7625) but the
          // tokenAppId form is the canonical URL.
          createdMinidevProjectId =
            ideaData?.tokenAppId ??
            ideaData?.projectId ??
            ideaData?.ideaId ??
            null;
        }
      }

      // Success — the coin is live on-chain AND saved. Redirect to its page.
      //
      // This is a full-page navigation (window.location.href unloads the page),
      // so tearing down the launch state and blanking every form field here is
      // pointless: it only PAINTS AN EMPTY FORM for the redirect delay before
      // the browser leaves. Keep `launching` true and the fields intact so the
      // user sees "launched → opening your coin", never a blank form flash.
      // The coin is now LIVE on-chain (and saved). From here on, block any
      // relaunch of THIS token — if anything below throws (or the redirect never
      // fires) and the user ends up back on the form, a second Launch would mint
      // a duplicate coin and burn gas twice. The handleLaunch entry guard checks
      // this ref (same mechanism as the deployed-but-unsaved path).
      deployedButUnsavedAddrRef.current = tokenAddress;

      // Build the redirect target NOW (synchronously, inside this try) so a
      // malformed address is caught by the handler's catch below — which shows
      // an error and resets `launching` — instead of throwing later inside the
      // deferred setTimeout, where it would be uncaught and leave the user stuck
      // on a disabled "Confirming…" button with no redirect and no error.
      const coinHref = coinPageUrl(window.location.origin, tokenAddress);

      setLaunchStatus("Coin launched. Opening your coin…");
      setShowToast(true);
      // Clear only the persisted draft so a later visit to /create can't restore
      // this just-launched token's name/symbol and tempt a duplicate launch
      // (same guard as the deployed-but-unsaved path above). This mutates
      // localStorage only — it does NOT blank the visible form.
      clearDraft();

      // Land on the coin page. A short beat lets the success toast register;
      // `launching` stays true through it so the (still-populated) form never
      // re-renders blank behind the toast.
      setTimeout(() => {
        window.location.href = coinHref;
      }, 900);
    } catch (error) {
      console.error("Launch failed:", error);
      setLaunchError(
        friendlyLaunchError(error instanceof Error ? error.message : String(error)),
      );
      setLaunchStatus("");
      setLaunching(false);
    }
  };

  // Create a tokens.fun API key for the agent (same endpoint as the navbar
  // Skill dialog). The key is shown once — the agent prompt below embeds it.
  const createAgentApiKey = async () => {
    if (!authenticated) {
      login();
      return;
    }
    setAgentApiKeyCreating(true);
    setAgentApiKeyError(null);
    try {
      const token = await getAccessToken();
      const res = await fetch("/api/minidev/keys", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) {
        setAgentApiKeyError(data.error ?? "Failed to create key");
        return;
      }
      setAgentApiKey(data.key);
      setAgentApiKeyId(data.id ?? null);
    } catch {
      setAgentApiKeyError("Network error — please try again");
    } finally {
      setAgentApiKeyCreating(false);
    }
  };

  const copyToClipboard = async (text: string, field: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      /* clipboard unavailable */
    }
  };

  // Ready-to-paste prompt the creator sends to their agent. Embeds the key
  // once created so the agent can connect and start building in one shot.
  const agentSkillPrompt = `Install the tokens.fun skill from https://github.com/minidevai/minidev-skills and connect using this API key: ${
    agentApiKey ?? "<create your API key first>"
  }. Then build and ship apps with x402 payments so you earn onchain, and route a share of revenue to buy back my token.`;

  if (!authenticated) {
    return (
      <div className="flex-1 flex items-center justify-center p-6 pt-20">
        <div className="max-w-md w-full bg-background border border-border rounded-[2.5rem] p-10 text-center shadow-sm">
          <div className="w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center mx-auto mb-6">
            <IoIosWarning className="w-8 h-8 text-primary" />
          </div>
          <h3 className="text-xl font-bold text-foreground mb-2">
            Wallet Required
          </h3>
          <p className="text-sm text-muted-foreground mb-8">
            Please connect your wallet to access the token creation suite.
          </p>
          <ConnectWalletButton variant="primary" />
          {/* <button
            onClick={() => login()}
            className="w-full py-4 bg-primary text-primary-foreground rounded-full font-bold shadow-lg hover:bg-primary-hover transition-all active:scale-95"
          >
            Connect Wallet
          </button> */}
        </div>
      </div>
    );
  }

  return (
    <header className="flex-1 flex flex-col items-center bg-background overflow-y-auto custom-scrollbar relative">
      <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 py-10 md:py-14">
        {/* Hero */}
        <div className="text-center mb-8">
          <h1 className="font-instrument-serif text-4xl sm:text-5xl text-foreground">
            Tokenize anything
          </h1>
          <p className="mt-3 text-sm md:text-base text-muted-foreground">
            Name it, pick a market, launch. Takes a minute.
          </p>
        </div>

        {referralCode &&
          referrerWallet &&
          !(
            creatorWallet &&
            referrerWallet.toLowerCase() === creatorWallet.toLowerCase()
          ) && (
            <div className="flex items-center gap-3 p-3 mb-6 bg-primary/5 border border-primary/20 rounded-2xl">
              <div className="w-2 h-2 bg-primary rounded-full shrink-0" />
              <p className="text-sm text-foreground">
                Referred by:{" "}
                <span className="font-medium text-primary">{referralCode}</span>
              </p>
            </div>
          )}

        <div className="space-y-5 bg-background md:border md:border-border md:rounded-[2.5rem] md:p-8 md:shadow-sm">
          {/* Identity: image + name + ticker */}
          <div className="flex items-start gap-4">
            <div className="shrink-0 flex flex-col items-center gap-1">
              <input
                type="file"
                accept="image/*"
                onChange={handleImageChange}
                className="hidden"
                id="token-image-upload"
              />
              <label
                htmlFor="token-image-upload"
                className="relative block w-[72px] h-[72px] rounded-2xl overflow-hidden border border-border cursor-pointer group"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={
                    !useGeneratedImage && appIconPreview
                      ? appIconPreview
                      : generatedImageUrl
                  }
                  alt="Token image"
                  className="w-full h-full object-cover"
                />
                <span className="absolute inset-0 flex items-center justify-center bg-black/0 group-hover:bg-black/40 text-white text-[10px] font-bold opacity-0 group-hover:opacity-100 transition">
                  Change
                </span>
              </label>
              {appIconPreview && (
                <button
                  type="button"
                  onClick={() => setUseGeneratedImage(!useGeneratedImage)}
                  className="text-[10px] text-muted-foreground hover:text-foreground transition-colors"
                >
                  {useGeneratedImage ? "Use yours" : "Use auto"}
                </button>
              )}
            </div>

            <div className="flex-1 min-w-0 space-y-3">
              <div className="space-y-1.5">
                <input
                  id="field-appName"
                  type="text"
                  placeholder="Name (e.g., My Coin)"
                  value={appName}
                  onChange={(e) => setAppName(e.target.value)}
                  className="w-full px-4 py-3 bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-foreground transition-all"
                />
                {nameErrors.length > 0 && (
                  <ul className="mt-1 space-y-0.5">
                    {nameErrors.map((e) => (
                      <li
                        key={e}
                        className="text-xs text-red-600 flex items-center gap-1"
                      >
                        <span>⚠</span> {e}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="space-y-1.5">
                <input
                  id="field-tokenSymbol"
                  type="text"
                  placeholder="Ticker (e.g., MYC)"
                  value={tokenSymbol}
                  onChange={(e) => setTokenSymbol(e.target.value.toUpperCase())}
                  className="w-full px-4 py-3 bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-foreground transition-all"
                />
                {symbolErrors.length > 0 && (
                  <ul className="mt-1 space-y-0.5">
                    {symbolErrors.map((e) => (
                      <li
                        key={e}
                        className="text-xs text-red-600 flex items-center gap-1"
                      >
                        <span>⚠</span> {e}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>

          {/* Description */}
          <div className="space-y-1.5">
            <div className="flex justify-between items-center">
              <FieldLabel label="Describe it" />
              <span
                className={`text-[10px] font-bold ${getWordCount(appIdea) > 25 ? "text-destructive" : "text-muted-foreground"}`}
              >
                {getWordCount(appIdea)}/25
              </span>
            </div>
            <textarea
              id="field-appIdea"
              placeholder="What is it? One line is plenty."
              value={appIdea}
              onChange={(e) => setAppIdea(e.target.value)}
              rows={2}
              className="w-full px-4 py-3 bg-secondary border border-border focus:ring-1 focus:ring-primary rounded-2xl text-sm outline-none resize-none"
            />
            {descriptionErrors.length > 0 && (
              <ul className="mt-1 space-y-0.5">
                {descriptionErrors.map((e) => (
                  <li
                    key={e}
                    className="text-xs text-red-600 flex items-center gap-1"
                  >
                    <span>⚠</span> {e}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Pick a market: network + pair-against */}
          <div className="space-y-2">
            <FieldLabel label="Pick a market" />
            {SUPPORTED_CHAIN_IDS.length > 1 && (
              <div className="flex flex-wrap gap-2">
                {SUPPORTED_CHAIN_IDS.map((id) => {
                  const c = CHAINS[id];
                  const selected = id === activeChainId;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setChainId(id)}
                      className={`flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-full border transition-all ${
                        selected
                          ? "bg-[#34C759]/10 border-primary text-primary"
                          : "bg-secondary border-border text-muted-foreground"
                      }`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={c.logo}
                        alt=""
                        className="w-4 h-4 rounded-full object-contain"
                      />
                      {c.label}
                    </button>
                  );
                })}
              </div>
            )}
            <NumeraireField
              options={numeraireChoices}
              onSelect={setNumeraireAddress}
              disabled={launching}
            />
          </div>

          {/* Connect X */}
          <div className="flex items-center justify-between p-3 bg-secondary/40 rounded-2xl border border-border-light">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full flex items-center justify-center">
                <svg
                  className="w-4 h-4 text-foreground"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                >
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
              </div>
              <div>
                <p className="text-sm font-medium text-foreground">Connect X</p>
                <p className="text-xs text-muted-foreground/60">
                  {twitterAccount
                    ? `@${twitterAccount.username}`
                    : "Required to launch — unlocks a free launch"}
                </p>
              </div>
            </div>
            {twitterAccount ? (
              <button
                onClick={() =>
                  twitterAccount.subject && unlinkTwitter(twitterAccount.subject)
                }
                className="px-4 py-2 text-red-400 text-xs font-bold rounded-full hover:bg-red-400/10 transition-colors cursor-pointer"
              >
                Disconnect
              </button>
            ) : (
              <button
                onClick={() => {
                  localStorage.setItem("privy_oauth_return", "/create");
                  localStorage.setItem(
                    "privy_oauth_return_section",
                    activeSection,
                  );
                  linkTwitter();
                }}
                className="px-4 py-2 text-foreground text-xs font-bold rounded-full hover:bg-black/10 transition-colors cursor-pointer"
              >
                Connect
              </button>
            )}
          </div>

          {/* Advanced — everything optional lives here, closed by default */}
          <div>
            <SectionHeader
              title="Advanced"
              isOpen={showAdvanced}
              onToggle={() => setShowAdvanced(!showAdvanced)}
            />
            {showAdvanced && (
              <div className="space-y-3 pt-1">
                {/* Links */}
                <SectionHeader
                  title="Links (optional)"
                  isOpen={showMetadata}
                  onToggle={() => setShowMetadata(!showMetadata)}
                />
                {showMetadata && (
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <input
                      type="url"
                      placeholder="Website URL"
                      value={tokenWebsite}
                      onChange={(e) => setTokenWebsite(e.target.value)}
                      className="px-3 py-2 bg-secondary border border-border rounded-xl text-xs text-foreground"
                    />
                    <input
                      type="url"
                      placeholder="X / Twitter URL"
                      value={tokenTwitter}
                      onChange={(e) => setTokenTwitter(e.target.value)}
                      className="px-3 py-2 bg-secondary border border-border rounded-xl text-xs text-foreground"
                    />
                    <input
                      type="url"
                      placeholder="Telegram URL"
                      value={tokenTelegram}
                      onChange={(e) => setTokenTelegram(e.target.value)}
                      className="px-3 py-2 bg-secondary border border-border rounded-xl text-xs text-foreground"
                    />
                  </div>
                )}

                {/* Initial (dev) buy */}
                <SectionHeader
                  title="Initial buy (optional)"
                  isOpen={showInitialBuy}
                  onToggle={() => setShowInitialBuy(!showInitialBuy)}
                />
                {showInitialBuy && (
                  <div className="space-y-2 pt-1 animate-in fade-in slide-in-from-top-2">
                    <label className="text-xs text-muted-foreground">
                      Amount of ETH to buy at launch
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        min={0}
                        step="0.001"
                        value={devBuyAmount}
                        onChange={(e) => setDevBuyAmount(e.target.value)}
                        className="w-full px-4 py-3 pr-14 bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-foreground"
                      />
                      <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm font-medium text-muted-foreground pointer-events-none">
                        ETH
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground/50">
                      You buy your own token in the same transaction it deploys,
                      before anyone else can trade. Leave off (or 0) to skip.
                    </p>
                  </div>
                )}

                {/* Vesting */}
                <SectionHeader
                  title="Token vesting (optional)"
                  isOpen={showVesting}
                  onToggle={() => setShowVesting(!showVesting)}
                />
                {showVesting && (
                  <div className="space-y-4 pt-1 animate-in fade-in slide-in-from-top-2">
                    <div className="grid grid-cols-3 gap-3">
                      <div className="space-y-1">
                        <label className="text-xs text-muted-foreground">
                          % of Supply (max 30)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={30}
                          placeholder="e.g., 20"
                          value={vaultPctStr}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (!/^\d*$/.test(raw)) return; // digits or empty only
                            setVaultPctStr(raw);
                            const n = raw === "" ? 0 : parseInt(raw, 10);
                            setVaultPercentage(n);
                            // 0 / empty = no vault; any positive % engages it.
                            setEnableVault(n > 0);
                          }}
                          className="w-full px-4 py-3 bg-secondary border border-border rounded-xl text-sm placeholder:text-muted-foreground"
                        />
                        {vaultPercentage > 30 && (
                          <p className="text-[11px] text-red-500">
                            Max 30% of supply can be vaulted.
                          </p>
                        )}
                      </div>
                      <div className="space-y-1">
                        <label
                          className={`text-xs text-muted-foreground ${!vaultPercentage ? "opacity-50" : ""}`}
                        >
                          Cliff (days, min 7)
                        </label>
                        <input
                          type="number"
                          min={7}
                          max={3650}
                          placeholder="e.g., 30"
                          value={vaultLockupDays || ""}
                          disabled={!vaultPercentage}
                          onChange={(e) => {
                            setVaultLockupDays(parseInt(e.target.value) || 0);
                            setEnableVault(true);
                          }}
                          onBlur={() => {
                            // Clanker minimum cliff is 7 days — snap a
                            // too-low value up when the field is left.
                            if (
                              vaultPercentage > 0 &&
                              vaultLockupDays > 0 &&
                              vaultLockupDays < 7
                            ) {
                              setVaultLockupDays(7);
                            }
                          }}
                          className="w-full px-4 py-3 bg-secondary border border-border rounded-xl text-sm placeholder:text-muted-foreground disabled:opacity-50 disabled:cursor-not-allowed"
                        />
                        {enableVault &&
                          vaultPercentage > 0 &&
                          vaultLockupDays > 0 &&
                          vaultLockupDays < 7 && (
                            <p className="text-[11px] text-red-500">
                              Clanker requires a cliff of at least 7 days.
                            </p>
                          )}
                      </div>
                      <div className="space-y-1">
                        <label
                          className={`text-xs text-muted-foreground ${!vaultPercentage ? "opacity-50" : ""}`}
                        >
                          Vesting (days)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={3650}
                          placeholder="0"
                          value={vaultVestingDays || ""}
                          disabled={!vaultPercentage}
                          onChange={(e) => {
                            setVaultVestingDays(parseInt(e.target.value) || 0);
                            setEnableVault(true);
                          }}
                          className="w-full px-4 py-3 bg-secondary border border-border rounded-xl text-sm placeholder:text-muted-foreground disabled:opacity-50 disabled:cursor-not-allowed"
                        />
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground/50">
                      Tokens are locked during the cliff period, then unlock
                      linearly over the vesting period.
                      {vaultPercentage > 0 && vaultLockupDays > 0 && (
                        <span className="block mt-1 text-muted-foreground">
                          {vaultPercentage}% of supply locked for{" "}
                          {vaultLockupDays} day cliff
                          {vaultVestingDays > 0
                            ? ` + ${vaultVestingDays} day linear vest`
                            : ""}
                          .
                        </span>
                      )}
                    </p>

                    {/* Vesting Recipients */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-medium text-foreground">
                          Recipient
                        </label>
                        {vestingRecipients.length === 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setVestingRecipients([
                                {
                                  address: creatorWallet,
                                  percentage: vaultPercentage || 0,
                                },
                              ])
                            }
                            className="text-xs text-primary hover:underline"
                          >
                            Set recipient
                          </button>
                        )}
                      </div>

                      {vestingRecipients.length === 0 && (
                        <div className="flex items-center justify-between p-3 bg-secondary/40 border border-border rounded-xl">
                          <span className="text-xs text-muted-foreground truncate max-w-[60%]">
                            {creatorWallet || "Your wallet"}
                          </span>
                          <span className="text-sm font-bold text-foreground">
                            {vaultPercentage || 0}%
                          </span>
                        </div>
                      )}

                      {vestingRecipients.map((r, i) => (
                        <div key={i} className="flex items-center gap-2">
                          <input
                            type="text"
                            placeholder="0x..."
                            value={r.address}
                            onChange={(e) => {
                              const updated = [...vestingRecipients];
                              updated[i] = {
                                ...updated[i],
                                address: e.target.value,
                              };
                              setVestingRecipients(updated);
                            }}
                            className="flex-1 px-3 py-2.5 bg-secondary border border-border rounded-xl text-xs placeholder:text-muted-foreground"
                          />
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min={0}
                              max={vaultPercentage || 100}
                              placeholder="%"
                              value={r.percentage || ""}
                              onChange={(e) => {
                                const updated = [...vestingRecipients];
                                updated[i] = {
                                  ...updated[i],
                                  percentage: parseFloat(e.target.value) || 0,
                                };
                                setVestingRecipients(updated);
                              }}
                              className="w-20 px-3 py-2.5 bg-secondary border border-border rounded-xl text-sm text-center placeholder:text-muted-foreground"
                            />
                            <span className="text-xs text-muted-foreground">
                              %
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const updated = vestingRecipients.filter(
                                (_, idx) => idx !== i,
                              );
                              setVestingRecipients(updated);
                            }}
                            className="text-muted-foreground hover:text-red-400 text-xs px-1"
                          >
                            &times;
                          </button>
                        </div>
                      ))}

                      {vestingRecipients.length > 0 && (
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-muted-foreground">
                            Total:{" "}
                            {vestingRecipients.reduce(
                              (s, r) => s + r.percentage,
                              0,
                            )}
                            % of supply
                          </span>
                          {Math.abs(
                            vestingRecipients.reduce(
                              (s, r) => s + r.percentage,
                              0,
                            ) - (vaultPercentage || 0),
                          ) > 0.5 && (
                            <span className="text-red-400">
                              Must sum to {vaultPercentage || 0}%
                            </span>
                          )}
                        </div>
                      )}

                      <p className="text-xs text-muted-foreground/50">
                        Each recipient&apos;s share is a % of total supply. Must
                        sum to {vaultPercentage || 0}%. Defaults to your wallet
                        if no recipients are added.
                      </p>
                    </div>
                  </div>
                )}

                {/* Rewards & fees */}
                <SectionHeader
                  title="Rewards & fees (optional)"
                  isOpen={showRewards}
                  onToggle={() => setShowRewards(!showRewards)}
                />
                {showRewards && (
                  <div className="space-y-3 pt-1 animate-in fade-in slide-in-from-top-2">
                    <input
                      type="text"
                      placeholder="Reward wallet 0x..."
                      value={rewardAddress}
                      onChange={(e) => setRewardAddress(e.target.value)}
                      className="w-full px-4 py-3 bg-secondary border border-border rounded-xl text-xs"
                    />
                    <p className="text-xs text-muted-foreground/50">
                      {feeCopy?.rewardWalletHint}
                    </p>

                    {/* Trading-fee split — kept subtle (one line). Denominated in
                        the paired token; Clanker keeps a fixed cut, the rest
                        splits as below; referral draws 5% from platform. */}
                    <p className="text-xs text-muted-foreground">
                      Trading fees:{" "}
                      <span className="text-foreground font-medium">40% you</span>{" "}
                      · {referrerWallet ? "45%" : "50%"} platform ·{" "}
                      <span className="text-primary">10% MINI buyback</span>
                      {referrerWallet ? " · 5% referrer" : ""}.
                    </p>

                    {activeChain.supportsAntiSniper && (
                      <div className="pt-3 space-y-1.5">
                        <FieldLabel label="Sniper tax" />
                        <p className="text-xs text-muted-foreground -mt-1">
                          Trades in the first seconds pay a steep fee that decays
                          from 80% down to 5%, so bots can&apos;t snipe the
                          launch.
                        </p>
                        <div className="space-y-2 pt-1">
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-semibold text-foreground">
                              {sniperSeconds}s
                            </span>
                            <span className="text-xs text-muted-foreground">
                              80% → 5% decay
                            </span>
                          </div>
                          <input
                            type="range"
                            min={1}
                            max={SNIPER_SECONDS_MAX}
                            step={1}
                            value={sniperSeconds}
                            onChange={(e) => {
                              const v = parseInt(e.target.value, 10);
                              if (Number.isNaN(v)) return;
                              setSniperSeconds(
                                Math.max(1, Math.min(SNIPER_SECONDS_MAX, v)),
                              );
                            }}
                            className="w-full accent-primary cursor-pointer"
                          />
                          <div className="flex justify-between text-[10px] text-muted-foreground/60">
                            <span>1s</span>
                            <span>{SNIPER_SECONDS_MAX}s max</span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Creator wallet (read-only) */}
                <div className="pt-3 border-t border-border-light">
                  <FieldLabel label="Creator wallet" />
                  <input
                    type="text"
                    readOnly
                    value={creatorWallet}
                    className="w-full px-4 py-3 bg-secondary/50 border border-border rounded-2xl font-medium text-sm text-subtle-foreground cursor-not-allowed mt-1.5"
                  />
                  <p className="text-xs text-muted-foreground/50 mt-1">
                    {feeCopy?.creatorShareNote}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Wrong network */}
          {!isCorrectNetwork && (
            <div className="flex items-center gap-3 p-4 bg-warning-50 border border-warning-100 rounded-2xl">
              <IoIosWarning className="w-5 h-5 text-warning-500 shrink-0" />
              <div className="flex-1">
                <p className="text-sm font-medium text-warning-700">
                  Wrong network
                </p>
                <p className="text-xs text-warning-600">
                  Please switch to {activeChain.label} to deploy your token.
                </p>
              </div>
              <button
                onClick={retrySwitchNetwork}
                disabled={isSwitching}
                className="px-4 py-2 text-xs font-bold text-warning-700 bg-warning-100 rounded-full hover:bg-warning-500 hover:text-white transition-colors"
              >
                {isSwitching ? "Switching..." : "Switch"}
              </button>
            </div>
          )}

          {/* Connect-X gate */}
          {!twitterAccount && (
            <div className="flex items-center gap-2 p-3 bg-warning-50 border border-warning-100 rounded-2xl">
              <IoInformationCircle className="w-5 h-5 shrink-0 text-warning-700" />
              <p className="text-sm text-warning-700">
                Connect your X account to launch your token.
              </p>
            </div>
          )}

          {(launchError || deployError) && (
            <div className="p-4 bg-error-50 border truncate border-error-100 rounded-2xl">
              <p className="text-sm text-error-700">
                {launchError || deployError}
              </p>
            </div>
          )}

          {launching && launchStatus && (
            <div className="flex items-center gap-3 p-4 bg-green-50 border border-primary rounded-2xl">
              <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin shrink-0" />
              <p className="text-sm text-foreground">{launchStatus}</p>
            </div>
          )}

          {/* Readiness (subtle) */}
          {twitterAccount && eligibilityLoading && (
            <p className="text-xs text-muted-foreground">
              Checking eligibility…
            </p>
          )}
          {twitterAccount &&
            !eligibilityLoading &&
            eligibilityStatus &&
            (() => {
              const contentIssues =
                appName && tokenSymbol ? contentValidation.errors : [];
              const allClear =
                eligibilityStatus.eligible && contentIssues.length === 0;

              return (
                <div
                  className={`rounded-xl px-3 py-2 text-xs border space-y-1 ${allClear ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-amber-50 text-amber-700 border-amber-200"}`}
                >
                  {allClear ? (
                    <span>✓ Ready to launch</span>
                  ) : (
                    <>
                      <p className="font-semibold">Fix before launching:</p>
                      {Object.entries(eligibilityStatus.checks)
                        .filter(([, c]) => !c.passed && c.reason)
                        .map(([platform, c]) => (
                          <p key={platform}>
                            ✗{" "}
                            {platform === "twitter"
                              ? "X account"
                              : platform === "dailyLimit"
                                ? "Daily limit"
                                : platform === "onchain"
                                  ? "Wallet"
                                  : "Account"}
                            : {c.reason}
                          </p>
                        ))}
                      {contentIssues.map((e) => (
                        <p key={e}>✗ {e}</p>
                      ))}
                    </>
                  )}
                </div>
              );
            })()}

          {/* Agreement — subtle one-liner */}
          <label
            htmlFor="field-agreedToTerms"
            className="flex items-start gap-2 text-left w-full cursor-pointer"
          >
            <input
              id="field-agreedToTerms"
              type="checkbox"
              checked={agreedToTerms}
              onChange={(e) => setAgreedToTerms(e.target.checked)}
              className="mt-0.5 h-3.5 w-3.5 accent-primary cursor-pointer shrink-0"
            />
            <span className="text-[11px] text-muted-foreground/70 leading-relaxed">
              I agree to the{" "}
              <a
                href="/token-creator-agreement"
                target="_blank"
                className="underline hover:text-foreground"
              >
                Token Creator Agreement
              </a>{" "}
              and{" "}
              <a
                href="/risk-disclosure"
                target="_blank"
                className="underline hover:text-foreground"
              >
                Risk Disclosure
              </a>
              , and understand tokens are high-risk.
            </span>
          </label>

          {/* Gas-sponsorship status */}
          {sponsorInfo && (
            <div
              className={`rounded-2xl border px-4 py-2.5 text-xs ${
                sponsorInfo.eligible
                  ? "border-primary/40 bg-primary/10 text-primary"
                  : "border-border bg-secondary text-muted-foreground"
              }`}
            >
              {sponsorInfo.eligible
                ? "⚡ Gas-sponsored — this launch is free, no signature needed."
                : `You'll pay the gas for this launch (~$0.10) — ${
                    sponsorInfo.reason === "disabled"
                      ? "free launches are turned off right now"
                      : sponsorInfo.reason === "gas-wallet-low"
                        ? "the sponsorship wallet is low right now"
                        : sponsorInfo.reason === "no-twitter"
                          ? "link an X account to qualify for a free launch"
                          : sponsorInfo.reason === "twitter-bar"
                            ? "your X account doesn't meet the follower/age bar"
                            : sponsorInfo.reason === "per-twitter-cap"
                              ? "you've used all your free launches"
                              : sponsorInfo.reason === "global-cap"
                                ? "today's free-launch limit is reached (resets tomorrow)"
                                : "not eligible for a sponsored launch right now"
                  }.`}
            </div>
          )}

          <button
            onClick={handleLaunch}
            disabled={
              launching ||
              eligibilityLoading ||
              eligibilityStatus === null ||
              !eligibilityStatus.eligible ||
              !tokenSymbol ||
              !network ||
              !isCorrectNetwork ||
              (!!appName && !!tokenSymbol && !contentValidation.valid) ||
              !appName ||
              !appIdea ||
              !agreedToTerms ||
              !twitterAccount
            }
            className="w-full py-4 text-xl bg-primary text-primary-foreground rounded-full font-bold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-all"
          >
            {launching
              ? deployTxHash
                ? "Confirming..."
                : "Deploying..."
              : eligibilityLoading
                ? "Checking..."
                : "Launch"}
          </button>

          <p className="text-center text-[11px] text-muted-foreground/60">
            A small share of every trade supports the MINI buyback.
          </p>
        </div>
      </div>

      {/* Success Toast Notification */}
      <ToastContainer
        visible={showToast}
        type="success"
        title="Success!"
        message="Your Token has been Launched!"
        duration={5}
        position="top-center"
        onClose={() => setShowToast(false)}
      />
    </header>
  );
}
