"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import { validateTokenContent } from "@/lib/validation/tokenContent";
import { isBlockedAppUrl } from "@/lib/validation/appUrl";
import { X402_SPLIT } from "@/lib/config/x402SplitConfig";
import { IoIosWarning } from "react-icons/io";
import { FieldLabel, SectionHeader } from "../ui/FieldBits";
import { IoCheckmarkOutline, IoInformationCircle } from "react-icons/io5";
import { useTokenDeployment } from "@/hooks/useTokenDeployment";
import { useEnsureBaseNetwork } from "@/hooks/useEnsureBaseNetwork";
import { useEarnKit } from "@/hooks/useEarnKit";

// Cost per "Build it for me" generation. Mirrors the backend's
// IDEA_GENERATION_CREDIT_COST (default 10) — the env there is the source of
// truth, this is the UI-side display value so the disabled button can show
// the user how short they are. If the env on the backend changes, this
// constant should change too (or we surface it via /api/idea-cost).
const BUILD_IT_FOR_ME_CREDIT_COST = 10;
import { ToastContainer } from "../ui/ToastContainer";
import { TiArrowRightThick } from "react-icons/ti";
import { FaDiscord } from "react-icons/fa";
import ConnectWalletButton from "../ConnectWallet";

const SECTIONS = [
  {
    id: "app",
    name: "AGENT",
    subtitle:
      "Give your agent a name, a face, and a description, connect its socials, and name its token.",
  },
  {
    id: "socials",
    name: "SOCIALS",
    subtitle: "Connect your agent's X and any other channels.",
  },
  {
    id: "revenue",
    name: "REVENUE & BUYBACKS",
    subtitle:
      "Connect a wallet for your agent's x402 earnings, and choose how much flows back into your token.",
  },
  {
    id: "capabilities",
    name: "CAPABILITIES",
    subtitle: "Choose your agent's skills. More are coming soon.",
  },
  {
    id: "token",
    name: "TOKEN",
    subtitle: "Review and go live. Your token launches with liquidity instantly.",
  },
];

const THEME_DETAILS: Record<string, { colors: any; font: string }> = {
  "minidev-sunset": {
    colors: {
      bg: "oklch(1 0 0)",
      fg: "oklch(0.21 0.006 285.885)",
      primary: "oklch(0.7024 0.1972 44.56)",
      secondary: "oklch(0.442 0.017 285.786)",
      border: "oklch(0 0 0 / 10%)",
    },
    font: "Funnel Display",
  },
  "cyberpunk-neon": {
    colors: {
      bg: "oklch(0.1 0.04 160)",
      fg: "oklch(0.98 0.02 160)",
      primary: "oklch(0.85 0.28 145)",
      secondary: "oklch(0.6 0.08 150)",
      border: "oklch(0.4 0.15 150)",
    },
    font: "JetBrains Mono",
  },
  "minimalist-modern": {
    colors: {
      bg: "oklch(0.96 0.003 80)",
      fg: "oklch(0.32 0.005 80)",
      primary: "oklch(0.28 0.005 80)",
      secondary: "oklch(0.58 0.005 80)",
      border: "oklch(0.89 0.003 80)",
    },
    font: "Inter",
  },
  "trusted-blue": {
    colors: {
      bg: "oklch(1 0 0)",
      fg: "oklch(0.18 0.01 0)",
      primary: "oklch(0.55 0.25 260)",
      secondary: "oklch(0.52 0.01 0)",
      border: "oklch(0.93 0 0)",
    },
    font: "Inter",
  },
  "neo-brutalism": {
    colors: {
      bg: "#ffffff",
      fg: "#000000",
      primary: "#a370f7",
      secondary: "#555555",
      border: "#000000",
    },
    font: "Space Grotesk",
  },
};

export default function CreateSection({
  referralCode,
  mode,
}: {
  referralCode?: string;
  mode?: string;
}) {
  const {
    authenticated,
    login,
    user,
    linkFarcaster,
    linkTwitter,
    unlinkFarcaster,
    unlinkTwitter,
    getAccessToken,
  } = usePrivy();
  const { wallets } = useWallets();
  const {
    deployToken,
    txHash: deployTxHash,
    error: deployError,
    clearError,
  } = useTokenDeployment();
  const { isCorrectNetwork, isSwitching, retrySwitchNetwork } =
    useEnsureBaseNetwork();

  // EarnKit balance — used to disable Launch when "Build it for me" is
  // selected and the user doesn't have enough credits for the generation.
  // The button stays clickable for "Import my app" / launchpad-only flows
  // because those don't trigger generation server-side.
  const { balance: earnKitBalance } = useEarnKit();
  const currentCredits = earnKitBalance ? parseInt(earnKitBalance.credits, 10) : 0;
  const insufficientCreditsForBuild =
    !Number.isNaN(currentCredits) && currentCredits < BUILD_IT_FOR_ME_CREDIT_COST;

  // Navigation state (Wizard layout)
  const router = useRouter();
  const isImportMode = mode === "import";
  const [activeSection, setActiveSection] = useState<
    "none" | "app" | "socials" | "revenue" | "capabilities" | "token"
  >(isImportMode ? "app" : "none");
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
      setActiveSection(
        section as
          | "none"
          | "app"
          | "socials"
          | "revenue"
          | "capabilities"
          | "token",
      );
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
  const [appType, setAppType] = useState(
    isImportMode ? "Import my app" : "Build it for me",
  );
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
  const [network, setNetwork] = useState("Base");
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
  const [vaultPercentage, setVaultPercentage] = useState(20);
  const [vaultLockupDays, setVaultLockupDays] = useState(30);
  const [vaultVestingDays, setVaultVestingDays] = useState(0);
  const [vestingRecipients, setVestingRecipients] = useState<
    { address: string; percentage: number }[]
  >([]);

  // Social/Metadata State
  const [showMetadata, setShowMetadata] = useState(false);
  const [showInitialBuy, setShowInitialBuy] = useState(false);
  const [devBuyAmount, setDevBuyAmount] = useState("0.01");
  const [showVesting, setShowVesting] = useState(false);
  const [showRewards, setShowRewards] = useState(true);

  const [tokenWebsite, setTokenWebsite] = useState("");
  const [tokenTwitter, setTokenTwitter] = useState("");
  const [tokenTelegram, setTokenTelegram] = useState("");
  const [tokenFarcaster, setTokenFarcaster] = useState("");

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

  // ---- localStorage persistence for form draft ----
  const DRAFT_KEY = "crystals_create_draft";

  // Restore draft on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem(DRAFT_KEY);
      if (!saved) return;
      const draft = JSON.parse(saved);
      if (draft.appType && !isImportMode) setAppType(draft.appType);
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
  const farcasterAccount = user?.linkedAccounts?.find(
    (account: any) => account.type === "farcaster",
  ) as
    | {
        type: string;
        username?: string;
        displayName?: string;
        pfp?: string;
        fid?: number;
      }
    | undefined;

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
    if (!farcasterAccount && !twitterAccount) {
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
    return () => { cancelled = true; };
  }, [farcasterAccount, twitterAccount, activeSection, getAccessToken]);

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
        // Persist Cloudinary URL in draft
        try {
          const saved = localStorage.getItem(DRAFT_KEY);
          const draft = saved ? JSON.parse(saved) : {};
          draft.appIconUrl = data.url;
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

  const handleNext = () => {
    if (!canProceed()) {
      focusFirstEmptyField();
      return;
    }
    const currentIndex = SECTIONS.findIndex((s) => s.id === activeSection);
    if (currentIndex < SECTIONS.length - 1) {
      setActiveSection(SECTIONS[currentIndex + 1].id as any);
    }
  };

  const handleBack = () => {
    const currentIndex = SECTIONS.findIndex((s) => s.id === activeSection);
    if (currentIndex > 0) {
      setActiveSection(SECTIONS[currentIndex - 1].id as any);
    } else if (isImportMode) {
      // No selection screen to go back to — return to home
      router.push("/");
    } else {
      setActiveSection("none");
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
      if (!farcasterAccount && !twitterAccount) {
        setLaunchError(
          "Connect Farcaster or X on the Socials step before launching.",
        );
        setActiveSection("socials");
        return;
      }
      await handleAttachToExisting();
      return;
    }

    if (
      !appName ||
      !tokenSymbol ||
      !appIdea ||
      !agreedToTerms ||
      !network ||
      !creatorEmail ||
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
      setLaunchError("Please switch to Base network to deploy your token.");
      return;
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

      setLaunchStatus(
        "Deploying token on Base... Please confirm in your wallet.",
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

      const deployResult = await deployToken({
        name: appName,
        symbol: tokenSymbol,
        userWalletAddress: creatorWallet,
        description: appIdea || undefined,
        socialMediaUrls: socialUrls.length > 0 ? socialUrls : undefined,
        imageUrl: imageUrl || undefined,
        tokenURI: tokenURI || undefined,
        imageCID: imageCID || undefined,
        context: {
          interface: "Crystals",
          platform: "web",
        },
        devBuy:
          showInitialBuy && parseFloat(devBuyAmount) > 0
            ? { ethAmount: parseFloat(devBuyAmount) }
            : undefined,
        creatorVault: enableVault
          ? {
              vaultAmount: vaultPercentage,
              lockupDays: vaultLockupDays,
              vestingDays: vaultVestingDays || undefined,
              ...(vestingRecipients.length > 1
                ? {
                    // Convert supply-relative %s to shares of vested portion (must sum to 100%)
                    recipients: vestingRecipients.map((r) => ({
                      address: r.address,
                      percentage:
                        vaultPercentage > 0
                          ? (r.percentage / vaultPercentage) * 100
                          : 0,
                    })),
                  }
                : {
                    recipient:
                      vestingRecipients[0]?.address ||
                      rewardAddress ||
                      creatorWallet,
                  }),
            }
          : undefined,
        referrerWallet: effectiveReferrer,
        referralCode: effectiveReferrer ? referralCode : undefined,
        creatorFarcasterFid: farcasterAccount?.fid || undefined,
        creatorFarcasterUsername:
          farcasterAccount?.username ||
          farcasterAccount?.displayName ||
          undefined,
        creatorTwitterHandle: twitterAccount?.username || undefined,
        creatorTwitterUserId: twitterAccount?.subject || undefined,
        category: category || template || undefined,
        tokenSource: appType === "Import my app" ? "external" : "minidev",
        appUrl:
          appType === "Import my app" && appUrl.trim()
            ? appUrl.trim()
            : undefined,
        duneQueryIds: parsedDuneQueryIds,
        duneRevenueColumn:
          appType === "Import my app" && duneRevenueColumn.trim()
            ? duneRevenueColumn.trim()
            : undefined,
        customSlug:
          appType === "Build it for me" && customSlug.trim()
            ? customSlug.trim()
            : undefined,
        // LP-fee (token trading) buyback is decoupled from the agent buyback.
        // The configured buyback drives the x402 revenue split only (see the
        // /api/agents call below), so the on-chain LP deploy takes NO buyback
        // beneficiary — LP fees go to creator + Doppler protocol only. This
        // also avoids the Turnkey LP-buyback provisioning during deploy.
        buybackPercent: 0,
        creatorEmail: creatorEmail.trim() || undefined,
      });

      if (!deployResult.success || !deployResult.tokenAddress) {
        setLaunchError(
          deployResult.error || "Token deployment failed. Please try again.",
        );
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
              farcasterAccount?.username ||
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

      // Bring-your-own-agent → create the first-class `agents` row now that the
      // token (deployed_tokens) exists. Non-fatal: the coin is already live, so
      // a failure here just means the agent row can be created later.
      if (appType === "Import my app") {
        try {
          const agentAuthToken = await getAccessToken();
          await fetch("/api/agents", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(agentAuthToken
                ? { Authorization: `Bearer ${agentAuthToken}` }
                : {}),
            },
            body: JSON.stringify({
              tokenAddress,
              name: appName,
              symbol: tokenSymbol,
              imageUrl: imageUrl || undefined,
              description: appIdea || undefined,
              revenueWalletAddress: creatorWallet || undefined,
              creatorEmail: creatorEmail || undefined,
              buybackEnabled,
              buybackPercent,
              creatorFarcasterFid: farcasterAccount?.fid,
              creatorFarcasterUsername:
                farcasterAccount?.username ||
                farcasterAccount?.displayName ||
                undefined,
              creatorTwitterHandle: twitterAccount?.username,
              creatorTwitterUserId: twitterAccount?.subject,
              skills: ["build-apps"],
              // Bind the just-created skill key to this coin (x402 → split).
              agentApiKeyId: agentApiKeyId || undefined,
            }),
          });
        } catch (agentErr) {
          console.error("[CreateSection] Failed to create agent row:", agentErr);
        }
      }

      // Success path actions
      setLaunching(false);
      setLaunchStatus("");
      setShowToast(true);
      // Re-check eligibility so the daily limit badge reflects the new count
      setEligibilityStatus(null);
      setEligibilityLoading(true);
      getAccessToken().then(async (token) => {
        try {
          const res = await fetch("/api/check-eligibility", {
            method: "POST",
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          });
          if (res.ok) setEligibilityStatus(await res.json());
        } catch { /* non-fatal */ } finally { setEligibilityLoading(false); }
      });

      // Reset form data and flush draft
      clearDraft();
      setAppIconUrl("");
      setAppName("");
      setAppIdea("");
      setTokenSymbol("");
      setAppNiche("");
      setAppIconPreview("");
      setAppIconUrl("");
      setTemplate("");
      // Keep audience at its default (see useState init). Resetting to ""
      // would re-lock Next when the form is cleared, because the UI no
      // longer collects audience but canProceed still checks it.
      setAudience("Agents & Humans");
      setAppUrl("");
      setCategory("");
      setDuneQueryIds("");
      setCustomSlug("");
      setSlugAvailable(null);
      setAppType("Build it for me");
      setBuildMethod("");
      setActiveSection("none");

      // Redirect after showing the toast briefly. Prefer the new
      // /app/[id] surface — that's where the iframe + Continue Building +
      // Go Live live for newly-created apps. Fall back to /coin/[token]
      // when no minidev project exists (e.g. Import-my-app for an
      // existing token without a generated app).
      // Agent launches go to the agent page; the coin page redirects there
      // anyway, but route directly to avoid the extra hop.
      const redirectPath =
        appType === "Import my app"
          ? `/agent/${tokenAddress}`
          : createdMinidevProjectId
            ? `/app/${createdMinidevProjectId}`
            : `/coin/${tokenAddress}`;
      setTimeout(() => {
        window.location.href = `${window.location.origin}${redirectPath}`;
      }, 2000);
    } catch (error) {
      console.error("Launch failed:", error);
      setLaunchError(
        error instanceof Error
          ? error.message
          : "Launch failed. Please try again.",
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
      <div className="w-full justify-center">
        {activeSection === "none" ? (
          <div className="w-full flex flex-col items-center pb-20">
            <div className="relative overflow-hidden backdrop-blur-lg h-[30vh] w-full flex justify-center items-center">
              <div
                className="absolute inset-0"
                style={{
                  backgroundImage: `
                linear-gradient(to bottom, rgba(255, 255, 255, 0) 0%, rgba(255, 255, 255, 1) 90%),
                radial-gradient(circle, #d1d5db 1px, transparent 1px)
                `,
                  backgroundSize: "100% 100%, 15px 15px",
                }}
              />
              <div className="relative z-10 mt-10 w-full text-center">
                <h1 className="font-instrument-serif text-4xl sm:text-5xl md:text-6xl text-foreground">
                  Launch your agent
                </h1>
                <p className="my-5 md:my-6 px-1 text-sm md:text-lg text-muted-foreground">
                  Set up your agent, connect its socials, choose how it earns,
                  and create its token.
                </p>
              </div>
            </div>

            <div className="w-full max-w-4xl mx-auto px-4 md:px-8 mt-4 relative md:z-20">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* "Build it for me" is paused until the agent infra
                    (openclaw agents on our infra + the build-apps skill) ships.
                    Card is disabled with a "Coming soon" badge — logic is left
                    intact so it can be re-enabled by restoring the onClick. */}
                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  className="group relative flex flex-col items-center text-center gap-4 pt-10 pb-8 rounded-[3rem] select-none border border-border bg-secondary opacity-60 cursor-not-allowed transition-all duration-300"
                >
                  <span className="absolute top-5 right-6 text-[10px] font-bold uppercase tracking-widest text-muted-foreground bg-background border border-border rounded-full px-2.5 py-1">
                    Coming soon
                  </span>
                  <div className="w-16 h-16 flex items-center justify-center rounded-3xl bg-background border border-border">
                    <img
                      src="/images/start_from_scratch_icon.png"
                      alt="Build it for me"
                      className="w-8 h-8"
                    />
                  </div>
                  <div className="max-w-[280px]">
                    <h4 className="font-bold text-xl text-foreground transition-colors">
                      Build it for me
                    </h4>
                    <p className="text-sm text-muted-foreground mt-3 leading-relaxed">
                      We launch an agent for you on our infra and it builds your
                      apps. Coming soon.
                    </p>
                  </div>
                </button>

                <button
                  onClick={() => {
                    setAppType("Import my app");
                    setActiveSection("app");
                  }}
                  className="group relative flex flex-col items-center text-center gap-4 pt-10 pb-8 rounded-[3rem] select-none border border-border bg-secondary hover:border-border-hover transition-all duration-300"
                >
                  <div className="w-16 h-16 flex items-center justify-center rounded-3xl bg-background border border-border">
                    <img
                      src="/images/import_icon.png"
                      alt="Bring my own agent"
                      className="w-8 h-8"
                    />
                  </div>
                  <div className="max-w-[280px]">
                    <h4 className="font-bold text-xl text-foreground">
                      + Bring my own agent
                    </h4>
                    <p className="text-sm text-muted-foreground mt-3 leading-relaxed">
                      Already have an agent? Connect it and turn it into an agent
                      coin.
                    </p>
                  </div>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="w-full max-w-6xl mx-auto flex flex-col md:flex-row gap-8 lg:gap-16 px-4 sm:px-8 py-12 items-start">
            {/* Vertical Progress Sidebar */}
            <aside className="hidden md:flex flex-col w-56 shrink-0 pt-4 relative">
              {SECTIONS.map((sec, i) => {
                const isActive = activeSection === sec.id;
                const isCompleted =
                  SECTIONS.findIndex((s) => s.id === activeSection) > i;

                return (
                  <div
                    key={sec.id}
                    className="relative flex items-start gap-4 pb-12 last:pb-0"
                  >
                    {i !== SECTIONS.length - 1 && (
                      <div className="absolute left-[11px] top-[24px] bottom-0 w-[2px] bg-border group-last:hidden"></div>
                    )}
                    <div className="relative z-10 flex-shrink-0 flex items-center justify-center w-[24px] h-[24px] rounded-full bg-background border-2 border-border mt-[2px] overflow-hidden">
                      {isCompleted ? (
                        <div className="w-full h-full bg-border flex items-center justify-center">
                          <IoCheckmarkOutline className="w-3.5 h-3.5 text-muted-foreground" />
                        </div>
                      ) : isActive ? (
                        <div className="w-[8px] h-[8px] rounded-full bg-muted-foreground" />
                      ) : null}
                    </div>
                    <div className="flex flex-col mt-[4px]">
                      <span
                        className={`text-[12px] font-bold tracking-widest uppercase ${
                          isActive
                            ? "text-foreground"
                            : isCompleted
                              ? "text-muted-foreground"
                              : "text-muted-foreground/50"
                        }`}
                      >
                        {sec.name}
                      </span>
                    </div>
                  </div>
                );
              })}
            </aside>

            {/* Main Form Content */}
            <main className="flex-1 max-w-3xl bg-background md:bg-background md:border md:border-border rounded-[4rem] md:p-10 w-full md:shadow-sm">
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
                      <span className="font-medium text-primary">
                        {referralCode}
                      </span>
                    </p>
                  </div>
                )}
              {activeSection === "app" && (
                <div className="space-y-6 animate-in slide-in-from-right-4 duration-300">
                  <div className="mb-8">
                    <h2 className="text-3xl font-bold mb-2 text-foreground">
                      Your agent
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      Give your agent a name, a face, and a description, connect
                      its socials, and name its token.
                    </p>
                  </div>

                  {appType === "Build it for me" && (
                    <div className="space-y-4 mb-8">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <button
                          onClick={() => setBuildMethod("prompt")}
                          className={`group relative h-[180px] flex flex-col items-center text-center gap-4 pt-8 pb-6 rounded-[2rem] select-none border-2 transition-all duration-300 ${
                            buildMethod === "prompt"
                              ? "border-[#34C759]/60 bg-[#34C759]/10"
                              : "border-border bg-secondary hover:border-border-hover"
                          }`}
                        >
                          <div className="w-12 h-12 flex items-center justify-center rounded-2xl bg-background border border-border">
                            <img
                              src="/images/start_from_a_prompt.png"
                              alt="Prompt"
                              className="w-6"
                            />
                          </div>
                          <div className="max-w-[220px]">
                            <h4 className="font-bold text-lg text-foreground">
                              Start from a prompt
                            </h4>
                          </div>
                        </button>
                        <button
                          onClick={() => setBuildMethod("template")}
                          className={`group relative h-[180px] flex flex-col items-center text-center gap-4 pt-8 pb-6 rounded-[2rem] select-none border-2 transition-all duration-300 ${
                            buildMethod === "template"
                              ? "border-[#34C759]/60 bg-[#34C759]/10"
                              : "border-border bg-secondary hover:border-border-hover"
                          }`}
                        >
                          <div className="w-12 h-12 flex items-center justify-center rounded-2xl bg-background border border-border">
                            <img
                              src="/images/start_from_a_template.png"
                              alt="Template"
                              className="w-6"
                            />
                          </div>
                          <div className="max-w-[220px]">
                            <h4 className="font-bold text-lg text-foreground">
                              Start from a template
                            </h4>
                          </div>
                        </button>
                      </div>
                    </div>
                  )}

                  {!(appType === "Build it for me" && buildMethod === "") && (
                    <>
                      <div className="space-y-1.5">
                        <FieldLabel label="Agent Name" required />
                        <input
                          id="field-appName"
                          type="text"
                          placeholder="e.g., My Agent"
                          value={appName}
                          onChange={(e) => setAppName(e.target.value)}
                          className="w-full px-4 py-3 bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-foreground transition-all"
                        />
                        <p className="text-xs text-muted-foreground/50 mt-1">
                          Your agent&apos;s public name, this will also be the
                          name of your token.
                        </p>
                        {nameErrors.length > 0 && (
                          <ul className="mt-1 space-y-0.5">
                            {nameErrors.map((e) => (
                              <li key={e} className="text-xs text-red-600 flex items-center gap-1">
                                <span>⚠</span> {e}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex justify-between">
                          <FieldLabel label="Description" required />
                          <span
                            className={`text-[10px] font-bold ${getWordCount(appIdea) > 25 ? "text-destructive" : "text-muted-foreground"}`}
                          >
                            {getWordCount(appIdea)}/25 words
                          </span>
                        </div>
                        <textarea
                          id="field-appIdea"
                          placeholder={"Describe your agent"}
                          value={appIdea}
                          onChange={(e) => setAppIdea(e.target.value)}
                          rows={2}
                          className="w-full px-4 py-3 bg-secondary border border-border focus:ring-1 focus:ring-primary rounded-2xl text-sm outline-none resize-none"
                        />
                        <p className="text-xs text-muted-foreground/50 mt-1">
                          A short description shown on your token page. Tells
                          visitors what your agent does.
                        </p>
                        {descriptionErrors.length > 0 && (
                          <ul className="mt-1 space-y-0.5">
                            {descriptionErrors.map((e) => (
                              <li key={e} className="text-xs text-red-600 flex items-center gap-1">
                                <span>⚠</span> {e}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      {appType === "Build it for me" &&
                        buildMethod === "prompt" && (
                          <div
                            className="space-y-1.5 relative"
                            id="field-category"
                            tabIndex={-1}
                          >
                            <FieldLabel label="Category" required />
                            <div
                              onClick={() => setIsCategoryOpen(!isCategoryOpen)}
                              className="w-full px-4 py-3 bg-secondary border border-border rounded-2xl cursor-pointer flex justify-between items-center text-sm focus-within:ring-1 focus-within:ring-primary transition-all"
                            >
                              <span
                                className={
                                  category
                                    ? "text-foreground"
                                    : "text-muted-foreground"
                                }
                              >
                                {category || "Select a category"}
                              </span>
                              <svg
                                className={`w-4 h-4 text-foreground transition-transform ${isCategoryOpen ? "rotate-180" : ""}`}
                                fill="none"
                                viewBox="0 0 24 24"
                                stroke="currentColor"
                              >
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  strokeWidth={2}
                                  d="M19 9l-7 7-7-7"
                                />
                              </svg>
                            </div>
                            {isCategoryOpen && (
                              <div className="absolute top-full mt-2 w-full bg-background border border-border rounded-2xl shadow-lg z-50 overflow-hidden max-h-60 overflow-y-auto">
                                {[
                                  "crypto x AI",
                                  "Launchpad",
                                  "Prediction Market",
                                  "DeFi",
                                  "Stablecoin & Payments",
                                  "Utility",
                                  "SocialFi",
                                ].map((cat) => (
                                  <div
                                    key={cat}
                                    onClick={() => {
                                      setCategory(cat);
                                      setIsCategoryOpen(false);
                                    }}
                                    className="px-4 py-3 hover:bg-secondary cursor-pointer text-sm text-foreground"
                                  >
                                    {cat}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                      {appType === "Build it for me" &&
                        buildMethod === "prompt" && (
                          <>
                            <div className="space-y-1.5">
                              <FieldLabel label="App Prompt" required />
                              <textarea
                                id="field-appPrompt-describe"
                                placeholder="Describe the app you want to build in detail."
                                value={appPrompt}
                                onChange={(e) => setAppPrompt(e.target.value)}
                                rows={6}
                                className="w-full px-4 py-3 bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-foreground resize-none"
                              />
                              <p className="text-xs text-muted-foreground/50 mt-1">
                                Describe your app in detail without complicated
                                features. The more specific, the better your app
                                will be.
                              </p>
                            </div>

                            <div className="space-y-1.5">
                              <FieldLabel label="Custom Slug" optional />
                              <div className="relative">
                                <input
                                  type="text"
                                  placeholder="my-app"
                                  value={customSlug}
                                  onChange={(e) => {
                                    setSlugAvailable(null);
                                    setCustomSlug(
                                      e.target.value
                                        .toLowerCase()
                                        .replace(/[^a-z0-9-]/g, ""),
                                    );
                                  }}
                                  maxLength={30}
                                  className={`w-full px-4 py-3 bg-secondary border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-foreground transition-all pr-10 ${
                                    customSlug.trim() && slugAvailable === false
                                      ? "border-red-400"
                                      : customSlug.trim() &&
                                          slugAvailable === true
                                        ? "border-green-400"
                                        : "border-border"
                                  }`}
                                />
                                {slugChecking && (
                                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">
                                    …
                                  </span>
                                )}
                                {!slugChecking &&
                                  customSlug.trim() &&
                                  slugAvailable === true && (
                                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-green-400 text-xs">
                                      ✓
                                    </span>
                                  )}
                              </div>
                              {customSlug.trim() && slugAvailable === false && (
                                <p className="text-xs text-red-400 mt-1">
                                  {!/^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/.test(
                                    customSlug.trim(),
                                  )
                                    ? "Only lowercase letters, numbers, and hyphens. Min 3 chars."
                                    : "This slug is already taken."}
                                </p>
                              )}
                              {customSlug.trim() && slugAvailable !== false && (
                                <p className="text-xs text-muted-foreground/70 mt-1">
                                  Your app URL:{" "}
                                  <span className="text-foreground font-medium">
                                    {customSlug.trim()}.minidev.fun
                                  </span>
                                </p>
                              )}
                              {!customSlug.trim() && (
                                <p className="text-xs text-muted-foreground/50 mt-1">
                                  Leave blank to use the default URL. Must be
                                  unique if set.
                                </p>
                              )}
                            </div>
                          </>
                        )}

                      {appType === "Build it for me" &&
                        buildMethod === "template" && (
                          <>
                            <div
                              className={`space-y-1.5 outline-none rounded-xl p-1 -m-1 transition-all ${
                                !template
                                  ? "focus:ring-1 focus:p-3 focus:ring-red-500"
                                  : ""
                              }`}
                              id="field-template"
                              tabIndex={-1}
                            >
                              <FieldLabel label="Template" required />
                              <div className="flex flex-wrap gap-2">
                                {[
                                  {
                                    name: "Launchpad",
                                    icon: "/images/token.png",
                                  },
                                ].map((temp) => (
                                  <button
                                    key={temp.name}
                                    onClick={() => setTemplate(temp.name)}
                                    className={`flex items-center justify-center gap-2 px-6 py-3.5 min-w-[120px] text-sm font-medium rounded-full border transition-all ${
                                      template === temp.name
                                        ? "bg-[#34C759]/10 border-primary text-primary"
                                        : "bg-secondary border-border text-muted-foreground"
                                    }`}
                                  >
                                    <img
                                      src={temp.icon}
                                      alt=""
                                      className="w-5 h-5"
                                    />
                                    {temp.name}
                                  </button>
                                ))}
                                <p className="text-xs text-muted-foreground/50 mt-1">
                                  Choose a pre-built app as your starting point,
                                  then customize it for your specific niche or
                                  audience. <br />
                                  Want to go beyond templates? Apply to{" "}
                                  <a
                                    className="underline"
                                    href="https://tokens.fun/founders"
                                  >
                                    Token Founders
                                  </a>
                                  .
                                </p>
                              </div>
                            </div>
                            {template && (
                              <>
                                <div className="space-y-1.5">
                                  <FieldLabel label="YOUR NICHE" required />
                                  <textarea
                                    id="field-appNiche"
                                    placeholder={`Describe your ${template} in detail`}
                                    value={appNiche}
                                    onChange={(e) =>
                                      setAppNiche(e.target.value)
                                    }
                                    rows={4}
                                    className="w-full px-4 py-3 bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-foreground resize-none"
                                  />
                                  <p className="text-xs text-muted-foreground/50 mt-1">
                                    Describe the specific audience, niche or
                                    industry this app is for.
                                  </p>
                                </div>
                              </>
                            )}
                          </>
                        )}

                      {appType === "Import my app" && (
                        <>
                          {/* Bring-your-own-agent now always launches a fresh
                              coin (importTarget stays "new"). The attach paths
                              ("existing" / "external") and their selector were
                              removed from the wizard — that capability will move
                              to the agent page. The guarded blocks below are
                              unreachable and kept only for a later cleanup. */}
                          {importTarget === "existing" && (
                            <div className="space-y-1.5">
                              <FieldLabel label="Your tokens" required />
                              {loadingMyTokens ? (
                                <div className="w-full px-4 py-3 bg-secondary border border-border rounded-2xl text-sm text-muted-foreground">
                                  Loading your tokens…
                                </div>
                              ) : myTokens.length === 0 ? (
                                <div className="w-full px-4 py-3 bg-secondary border border-border rounded-2xl text-sm text-muted-foreground">
                                  You haven&apos;t launched any tokens yet.
                                  Switch to &quot;Launch a new token&quot; or
                                  &quot;Import by address&quot;.
                                </div>
                              ) : (
                                <select
                                  value={selectedExistingToken}
                                  onChange={(e) =>
                                    setSelectedExistingToken(e.target.value)
                                  }
                                  className="w-full px-4 py-3 bg-secondary border border-border rounded-2xl text-sm text-foreground focus:outline-none focus:border-gray-400"
                                >
                                  <option value="">Pick a token…</option>
                                  {myTokens.map((t) => (
                                    <option
                                      key={t.tokenAddress}
                                      value={t.tokenAddress}
                                    >
                                      {t.name} ({t.symbol})
                                    </option>
                                  ))}
                                </select>
                              )}
                              <p className="text-xs text-muted-foreground/50 mt-1">
                                The app will be added under this token and show
                                up on its coin page alongside any existing apps.
                              </p>
                            </div>
                          )}

                          {importTarget === "external" && (
                            <div className="space-y-1.5">
                              <FieldLabel
                                label="Token contract address"
                                required
                              />
                              <div className="flex gap-2">
                                <input
                                  type="text"
                                  placeholder="0x..."
                                  value={externalAddressInput}
                                  onChange={(e) => {
                                    const next = e.target.value.trim();
                                    setExternalAddressInput(next);
                                    setExternalError(null);
                                    // If the user edits the address after a
                                    // prior successful fetch, the old
                                    // selectedExistingToken no longer matches
                                    // what's in the field. Clearing it here
                                    // prevents a silent wrong-token attach if
                                    // the user never re-fetches (or a
                                    // re-fetch fails) — canProceed() will
                                    // block Next until a new Fetch succeeds.
                                    if (
                                      externalPreview &&
                                      next.toLowerCase() !==
                                        externalPreview.tokenAddress.toLowerCase()
                                    ) {
                                      setExternalPreview(null);
                                      setSelectedExistingToken("");
                                    }
                                  }}
                                  className="flex-1 px-4 py-3 bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-foreground transition-all"
                                />
                                <button
                                  type="button"
                                  disabled={
                                    externalLoading ||
                                    !/^0x[0-9a-fA-F]{40}$/.test(
                                      externalAddressInput,
                                    )
                                  }
                                  onClick={async () => {
                                    setExternalLoading(true);
                                    setExternalError(null);
                                    // Drop any prior fetch result before
                                    // kicking off a new one. If this fetch
                                    // fails, we must not leave a stale
                                    // selectedExistingToken from the
                                    // previous success — that would silently
                                    // attach the app to the wrong token.
                                    setExternalPreview(null);
                                    setSelectedExistingToken("");
                                    try {
                                      const authToken = await getAccessToken();
                                      const res = await fetch(
                                        "/api/v1/tokens/import",
                                        {
                                          method: "POST",
                                          headers: {
                                            "Content-Type": "application/json",
                                            ...(authToken
                                              ? {
                                                  Authorization: `Bearer ${authToken}`,
                                                }
                                              : {}),
                                          },
                                          body: JSON.stringify({
                                            tokenAddress: externalAddressInput,
                                          }),
                                        },
                                      );
                                      const data = await res
                                        .json()
                                        .catch(() => ({}));
                                      if (!res.ok) {
                                        // 403 = caller's wallet isn't the on-chain
                                        // deployer. Short, plain message — the
                                        // deployer address is logged server-side
                                        // (advanced users can check a block
                                        // explorer if they need it).
                                        if (res.status === 403) {
                                          const label =
                                            typeof data.name === "string" &&
                                            data.name
                                              ? typeof data.symbol ===
                                                  "string" && data.symbol
                                                ? `${data.name} (${data.symbol})`
                                                : data.name
                                              : "this token";
                                          setExternalError(
                                            `This wallet didn't deploy ${label}. Only the deployer can attach apps to it — switch wallets and try again.`,
                                          );
                                        } else {
                                          setExternalError(
                                            data.error ||
                                              `Failed to import token (HTTP ${res.status})`,
                                          );
                                        }
                                        return;
                                      }
                                      // Success: seed the preview + wire
                                      // the existing attach flow by setting
                                      // selectedExistingToken to the newly-
                                      // imported address.
                                      setExternalPreview({
                                        tokenAddress: data.tokenAddress,
                                        name: data.name,
                                        symbol: data.symbol,
                                        imageUrl: data.imageUrl ?? null,
                                      });
                                      setSelectedExistingToken(
                                        data.tokenAddress,
                                      );
                                    } catch (err) {
                                      setExternalError(
                                        err instanceof Error
                                          ? err.message
                                          : "Failed to import token",
                                      );
                                    } finally {
                                      setExternalLoading(false);
                                    }
                                  }}
                                  className="px-5 py-3 rounded-2xl bg-foreground text-background text-sm font-semibold disabled:opacity-50 transition-opacity"
                                >
                                  {externalLoading ? "Fetching…" : "Fetch"}
                                </button>
                              </div>
                              {externalError ? (
                                <p className="text-xs text-red-500">
                                  {externalError}
                                </p>
                              ) : null}
                              {externalPreview ? (
                                <div className="mt-2 flex items-center gap-3 p-3 rounded-2xl border border-primary/40 bg-[#34C759]/5">
                                  <div className="relative w-10 h-10 rounded-xl overflow-hidden border border-border bg-background shrink-0">
                                    {externalPreview.imageUrl ? (
                                      // eslint-disable-next-line @next/next/no-img-element
                                      <img
                                        src={externalPreview.imageUrl}
                                        alt={externalPreview.name}
                                        className="w-full h-full object-cover"
                                      />
                                    ) : (
                                      <div className="w-full h-full bg-gradient-to-br from-gray-100 to-gray-200" />
                                    )}
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className="text-sm font-semibold text-foreground truncate">
                                      {externalPreview.name}
                                    </div>
                                    <div className="text-xs text-muted-foreground truncate">
                                      {externalPreview.symbol} · imported
                                    </div>
                                  </div>
                                </div>
                              ) : null}
                              <p className="text-xs text-muted-foreground/50 mt-1">
                                We&apos;ll fetch the token&apos;s name, ticker
                                and image from on-chain data (via DexScreener).
                              </p>
                            </div>
                          )}

                          {/* No URL field: an agent isn't a website. The apps
                              it builds (which do have URLs) are added later via
                              the Skill. */}

                          {/* App image — optional, lands on token_apps.image_url.
                              Shown inline on app cards and the coin-page chip.
                              Reuses the existing appIconUrl state + Cloudinary
                              upload handler, which handleAttachToExisting
                              already forwards as imageUrl. */}
                          <div className="space-y-2">
                            <FieldLabel label="Agent Image" optional />
                            <div className="flex items-start gap-4 p-4 bg-secondary/40 border border-border border-dashed rounded-2xl">
                              {appIconPreview ? (
                                <div className="relative flex flex-col items-center gap-1.5 p-1">
                                  <img
                                    src={appIconPreview}
                                    alt="App icon preview"
                                    className="w-20 h-20 rounded-xl object-cover border border-border shadow-sm"
                                  />
                                  <span className="text-[10px] font-bold text-muted-foreground uppercase">
                                    Preview
                                  </span>
                                </div>
                              ) : null}
                              <div className="flex flex-col items-center gap-1.5">
                                <input
                                  type="file"
                                  accept="image/*"
                                  onChange={handleImageChange}
                                  className="hidden"
                                  id="app-image-upload-import"
                                />
                                <label
                                  htmlFor="app-image-upload-import"
                                  className="w-20 h-20 flex items-center justify-center bg-background border-2 border-dashed border-border rounded-xl hover:border-primary transition-colors cursor-pointer"
                                >
                                  <svg
                                    className="w-5 h-5 text-muted-foreground"
                                    fill="none"
                                    stroke="currentColor"
                                    viewBox="0 0 24 24"
                                  >
                                    <path
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      strokeWidth={2}
                                      d="M12 4v16m8-8H4"
                                    />
                                  </svg>
                                </label>
                                <span className="text-[10px] font-bold text-muted-foreground uppercase">
                                  Upload
                                </span>
                              </div>
                            </div>
                            {imageUploading ? (
                              <span className="text-[10px] text-muted-foreground animate-pulse">
                                Uploading...
                              </span>
                            ) : null}
                            {appIconPreview ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setAppIconPreview("");
                                  setAppIconUrl("");
                                  try {
                                    const saved =
                                      localStorage.getItem(DRAFT_KEY);
                                    if (saved) {
                                      const draft = JSON.parse(saved);
                                      delete draft.appIconUrl;
                                      localStorage.setItem(
                                        DRAFT_KEY,
                                        JSON.stringify(draft),
                                      );
                                    }
                                  } catch {
                                    /* ignore */
                                  }
                                }}
                                className="text-destructive text-[10px] font-bold uppercase tracking-widest"
                              >
                                Remove image
                              </button>
                            ) : null}
                            <p className="text-xs text-muted-foreground/50">
                              Square images look best. We&apos;ll use this as
                              the app icon on cards.
                            </p>
                          </div>
                        </>
                      )}

                      {/* Audience selector removed — irrelevant for agent coins.
                          `audience` stays at its default ("Agents & Humans") so
                          the (paused) build-it-for-me backend payload still has a
                          valid value; it's just no longer asked. */}

                      {appType === "Build it for me" &&
                        buildMethod === "template" && (
                          <div className="space-y-6">
                            <div className="space-y-1.5">
                              <FieldLabel label="VIBE" required />
                              <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                                {[
                                  { id: "minidev-sunset", label: "Sunset" },
                                  { id: "cyberpunk-neon", label: "Degen" },
                                  {
                                    id: "minimalist-modern",
                                    label: "Minimalist",
                                  },
                                  { id: "trusted-blue", label: "Trusted" },
                                  { id: "neo-brutalism", label: "Bold & Raw" },
                                ].map((theme) => (
                                  <button
                                    key={theme.id}
                                    onClick={() => setSelectedTheme(theme.id)}
                                    className={`px-4 py-3.5 text-sm font-medium rounded-full border transition-all ${
                                      selectedTheme === theme.id
                                        ? "bg-[#34C759]/10 border-primary text-primary"
                                        : "bg-secondary border-border text-muted-foreground"
                                    }`}
                                  >
                                    {theme.label}
                                  </button>
                                ))}
                              </div>
                              <p className="text-xs text-muted-foreground/50 mt-1">
                                Set the visual tone. This is how your app will
                                feel when people land on it.
                              </p>
                            </div>

                            {selectedTheme && THEME_DETAILS[selectedTheme] && (
                              <div className="flex flex-col sm:flex-row gap-6 p-5 bg-secondary border border-border rounded-2xl items-start sm:items-center">
                                <div className="flex-1 w-full">
                                  <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-3 block">
                                    Color Palette
                                  </span>
                                  <div className="flex w-full h-12 rounded-xl overflow-hidden border border-border shadow-sm">
                                    <div
                                      className="flex-1 relative group"
                                      style={{
                                        backgroundColor:
                                          THEME_DETAILS[selectedTheme].colors
                                            .bg,
                                      }}
                                    >
                                      <div className="opacity-0 group-hover:opacity-100 absolute inset-0 flex items-center justify-center bg-black/50 text-white text-[10px] font-bold transition-opacity">
                                        BG
                                      </div>
                                    </div>
                                    <div
                                      className="flex-1 relative group"
                                      style={{
                                        backgroundColor:
                                          THEME_DETAILS[selectedTheme].colors
                                            .fg,
                                      }}
                                    >
                                      <div className="opacity-0 group-hover:opacity-100 absolute inset-0 flex items-center justify-center bg-black/50 text-white text-[10px] font-bold transition-opacity">
                                        FG
                                      </div>
                                    </div>
                                    <div
                                      className="flex-1 relative group"
                                      style={{
                                        backgroundColor:
                                          THEME_DETAILS[selectedTheme].colors
                                            .primary,
                                      }}
                                    >
                                      <div className="opacity-0 group-hover:opacity-100 absolute inset-0 flex items-center justify-center bg-black/50 text-white text-[10px] font-bold transition-opacity">
                                        PRI
                                      </div>
                                    </div>
                                    <div
                                      className="flex-1 relative group"
                                      style={{
                                        backgroundColor:
                                          THEME_DETAILS[selectedTheme].colors
                                            .secondary,
                                      }}
                                    >
                                      <div className="opacity-0 group-hover:opacity-100 absolute inset-0 flex items-center justify-center bg-black/50 text-white text-[10px] font-bold transition-opacity">
                                        SEC
                                      </div>
                                    </div>
                                    <div
                                      className="flex-1 relative group"
                                      style={{
                                        backgroundColor:
                                          THEME_DETAILS[selectedTheme].colors
                                            .border,
                                      }}
                                    >
                                      <div className="opacity-0 group-hover:opacity-100 absolute inset-0 flex items-center justify-center bg-black/50 text-white text-[10px] font-bold transition-opacity">
                                        BRD
                                      </div>
                                    </div>
                                  </div>
                                </div>
                                <div className="w-full sm:w-1/3 border-t sm:border-t-0 sm:border-l border-border pt-4 sm:pt-0 sm:pl-6">
                                  <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-3 block">
                                    Font Family
                                  </span>
                                  <div className="h-12 flex items-center px-4 bg-background border border-border rounded-xl shadow-sm overflow-hidden">
                                    <span
                                      className="text-sm font-medium text-foreground truncate"
                                      style={{
                                        fontFamily:
                                          THEME_DETAILS[
                                            selectedTheme
                                          ].font.split(" / ")[0],
                                      }}
                                    >
                                      {THEME_DETAILS[selectedTheme].font}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            )}

                            <div className="space-y-1.5">
                              <FieldLabel label="Custom Slug" optional />
                              <div className="relative">
                                <input
                                  type="text"
                                  placeholder="my-app"
                                  value={customSlug}
                                  onChange={(e) => {
                                    setSlugAvailable(null);
                                    setCustomSlug(
                                      e.target.value
                                        .toLowerCase()
                                        .replace(/[^a-z0-9-]/g, ""),
                                    );
                                  }}
                                  maxLength={30}
                                  className={`w-full px-4 py-3 bg-secondary border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-foreground transition-all pr-10 ${
                                    customSlug.trim() && slugAvailable === false
                                      ? "border-red-400"
                                      : customSlug.trim() &&
                                          slugAvailable === true
                                        ? "border-green-400"
                                        : "border-border"
                                  }`}
                                />
                                {slugChecking && (
                                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">
                                    …
                                  </span>
                                )}
                                {!slugChecking &&
                                  customSlug.trim() &&
                                  slugAvailable === true && (
                                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-green-400 text-xs">
                                      ✓
                                    </span>
                                  )}
                              </div>
                              {customSlug.trim() && slugAvailable === false && (
                                <p className="text-xs text-red-400 mt-1">
                                  {!/^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/.test(
                                    customSlug.trim(),
                                  )
                                    ? "Only lowercase letters, numbers, and hyphens. Min 3 chars."
                                    : "This slug is already taken."}
                                </p>
                              )}
                              {customSlug.trim() && slugAvailable !== false && (
                                <p className="text-xs text-muted-foreground/70 mt-1">
                                  Your app URL:{" "}
                                  <span className="text-foreground font-medium">
                                    {customSlug.trim()}.minidev.fun
                                  </span>
                                </p>
                              )}
                              {!customSlug.trim() && (
                                <p className="text-xs text-muted-foreground/50 mt-1">
                                  Leave blank to use the default URL. Must be
                                  unique if set.
                                </p>
                              )}
                            </div>

                            <div className="p-5 bg-info-50 border border-info-100 rounded-2xl flex items-start gap-4 text-info-700">
                              <IoInformationCircle className="w-6 h-6 mt-0.5 shrink-0 text-info-500" />
                              <div className="text-xs leading-relaxed font-medium">
                                <p className="mb-2">
                                  We&apos;ll build and launch your app for you,
                                  automatically and for free. Our AI is designed
                                  to build onchain apps with monetisation built
                                  in.
                                </p>
                                <p>
                                  Once your app preview is live, you'll connect
                                  Privy (for login) and Supabase (for storage)
                                  to go fully live.
                                </p>
                              </div>
                            </div>
                          </div>
                        )}

                      {/* {appType === "Build it for me" &&
                        buildMethod === "prompt" && (
                          <div className="p-5 bg-info-50 border border-info-100 rounded-2xl flex items-start gap-4 text-info-700">
                            <IoInformationCircle className="w-6 h-6 mt-0.5 shrink-0 text-info-500" />
                            <div className="text-xs leading-relaxed font-medium">
                              <p className="mb-2">
                                We&apos;ll build your app the moment your token
                                hits $10k in trading volume.
                              </p>
                              <p>
                                Once live, you'll connect your own auth and
                                database to keep it running, then export to
                                GitHub and make it yours.
                              </p>
                            </div>
                          </div>
                        )} */}
                    </>
                  )}
                </div>
              )}

              {activeSection === "socials" && (
                <div className="space-y-6 animate-in slide-in-from-right-4 duration-300">
                  <div className="mb-8">
                    <h2 className="text-3xl font-bold mb-2 text-foreground">
                      Socials
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      Connect your Twitter/X and any other channels. This is how
                      your early backers will find and follow you.
                    </p>
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between p-3 bg-secondary/40 rounded-2xl border border-border-light">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full flex items-center justify-center">
                          <img
                            src={"/images/farcaster.svg"}
                            className="rounded-full w-8 h-8"
                            alt="Farcaster"
                          />
                        </div>
                        <div>
                          <p className="text-sm font-medium text-foreground">
                            Farcaster
                          </p>
                          <p className="text-xs text-muted-foreground/60">
                            {farcasterAccount
                              ? `@${farcasterAccount.username || farcasterAccount.displayName}`
                              : "Not connected"}
                          </p>
                        </div>
                      </div>
                      {farcasterAccount ? (
                        <button
                          onClick={() => unlinkFarcaster(farcasterAccount.fid!)}
                          className="px-4 py-2 text-red-400 text-xs font-bold rounded-full hover:bg-red-400/10 transition-colors cursor-pointer"
                        >
                          Disconnect
                        </button>
                      ) : (
                        <button
                          onClick={() => linkFarcaster()}
                          className="px-4 py-2 text-purple-600 text-xs font-bold rounded-full hover:bg-purple-600/10 transition-colors cursor-pointer"
                        >
                          Connect
                        </button>
                      )}
                    </div>

                    <div className="flex items-center justify-between p-3 bg-secondary/40 rounded-xl border border-border-light">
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
                          <p className="text-sm font-medium text-foreground">
                            X
                          </p>
                          <p className="text-xs text-muted-foreground/60">
                            {twitterAccount
                              ? `@${twitterAccount.username}`
                              : "Not connected"}
                          </p>
                        </div>
                      </div>
                      {twitterAccount ? (
                        <button
                          onClick={() =>
                            twitterAccount.subject &&
                            unlinkTwitter(twitterAccount.subject)
                          }
                          className="px-4 py-2 text-red-400 text-xs font-bold rounded-full hover:bg-red-400/10 transition-colors cursor-pointer"
                        >
                          Disconnect
                        </button>
                      ) : (
                        <button
                          onClick={() => {
                            localStorage.setItem(
                              "privy_oauth_return",
                              "/create",
                            );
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
                  </div>
                </div>
              )}

              {activeSection === "revenue" && (
                <div className="space-y-6 animate-in slide-in-from-right-4 duration-300">
                  <div className="mb-8">
                    <h2 className="text-3xl font-bold mb-2 text-foreground">
                      Revenue and buybacks
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      Connect a wallet for your agent&apos;s x402 earnings, and
                      choose how much flows back into your token. A share of your
                      agent&apos;s revenue automatically buys back your token,
                      onchain and verifiable.
                    </p>
                  </div>

                  {appType === "Build it for me" ? (
                    <>
                      <div className="space-y-1.5">
                        <FieldLabel label="Fee Recipient" />
                        <input
                          type="text"
                          readOnly
                          value={creatorWallet}
                          className="w-full px-4 py-3 bg-secondary/50 border border-border rounded-2xl font-medium text-sm text-subtle-foreground cursor-not-allowed"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <FieldLabel label="Token Buyback & Burn" optional />
                        <p className="text-xs text-muted-foreground mb-2">
                          % of your LP fee revenue auto-routed to a buyback
                          wallet that swaps fees into{" "}
                          <strong>your token</strong> and burns them. Leave
                          empty (0) to disable.
                        </p>
                        <div className="relative">
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            max={X402_SPLIT.userPercent}
                            placeholder="0"
                            value={buybackPercent === 0 ? "" : String(buybackPercent)}
                            onChange={(e) => {
                              const raw = e.target.value.trim();
                              if (raw === "") {
                                setBuybackPercent(0);
                                return;
                              }
                              const v = parseInt(raw, 10);
                              if (Number.isNaN(v)) return;
                              setBuybackPercent(
                                Math.max(0, Math.min(X402_SPLIT.userPercent, v)),
                              );
                            }}
                            className="w-full px-4 py-3 pr-10 bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-foreground"
                          />
                          <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm font-medium text-muted-foreground pointer-events-none">
                            %
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <FieldLabel label="Liquidity Fee Distribution" />
                        <p className="text-xs text-muted-foreground mb-2">
                          Trading fees are distributed to LP position holders
                          based on the shares below.
                        </p>
                        {/* x402 revenue split — dynamic, display only. The
                            on-chain split (0xSplits, deployed by earnkit) is the
                            source of truth. */}
                        <div className="space-y-2">
                          <div className="flex items-center justify-between p-3 bg-secondary/40 border border-border rounded-2xl">
                            <span className="text-xs text-muted-foreground">
                              Creator (you)
                            </span>
                            <span className="text-sm font-bold text-foreground">
                              {X402_SPLIT.userPercent - buybackPercent}%
                            </span>
                          </div>
                          {buybackPercent > 0 && (
                            <div className="flex items-center justify-between p-3 bg-primary/10 border border-primary/40 rounded-2xl">
                              <span className="text-xs text-foreground font-medium">
                                {tokenSymbol
                                  ? `${tokenSymbol.toUpperCase()} Buyback & Burn`
                                  : "Token Buyback & Burn"}
                              </span>
                              <span className="text-sm font-bold text-primary">
                                {buybackPercent}%
                              </span>
                            </div>
                          )}
                          <div className="flex items-center justify-between p-3 bg-secondary/40 border border-border rounded-2xl">
                            <span className="text-xs text-foreground font-medium">
                              MINI Buyback
                            </span>
                            <span className="text-sm font-bold text-primary">
                              {X402_SPLIT.miniBuybackPercent}%
                            </span>
                          </div>
                          <div className="flex items-center justify-between p-3 bg-secondary/40 border border-border rounded-2xl">
                            <span className="text-xs text-muted-foreground">
                              Platform Fee
                            </span>
                            <span className="text-sm font-bold text-foreground">
                              {X402_SPLIT.platformFeePercent}%
                            </span>
                          </div>
                        </div>
                        <p className="text-xs text-amber-500/90 font-medium mt-2">
                          ⚠ Fee splits are baked into the on-chain fee locker
                          at deployment and{" "}
                          <strong>cannot be changed once your token is live</strong>.
                        </p>
                      </div>

                      {/* <div className="space-y-1.5">
                        <FieldLabel label="App Revenue" />
                        <p className="text-xs text-muted-foreground mb-2">
                          Revenue splits for tokens launched within your
                          launchpad.
                        </p>
                        <div className="space-y-2">
                          <div className="flex items-center justify-between p-3 bg-secondary/40 border border-border rounded-2xl">
                            <span className="text-xs text-muted-foreground">
                              Token Creator
                            </span>
                            <span className="text-sm font-bold text-foreground">
                              50%
                            </span>
                          </div>
                          <div className="flex items-center justify-between p-3 bg-secondary/40 border border-border rounded-2xl">
                            <span className="text-xs text-muted-foreground">
                              Launchpad Owner (you)
                            </span>
                            <span className="text-sm font-bold text-foreground">
                              45%
                            </span>
                          </div>
                          <div className="flex items-center justify-between p-3 bg-secondary/40 border border-border rounded-2xl">
                            <span className="text-xs text-muted-foreground">
                              Doppler Protocol
                            </span>
                            <span className="text-sm font-bold text-foreground">
                              5%
                            </span>
                          </div>
                        </div>
                        <p className="text-xs text-muted-foreground/50 mt-1">
                          These splits apply to all tokens launched within your
                          launchpad.
                        </p>
                      </div> */}
                    </>
                  ) : (
                    <div className="space-y-4">
                      {/* Revenue wallet — the connected wallet that receives the
                          agent's earnings. Read-only (it's the signed-in wallet). */}
                      <div className="space-y-1.5">
                        <FieldLabel label="Revenue wallet" />
                        <input
                          type="text"
                          readOnly
                          value={creatorWallet}
                          className="w-full px-4 py-3 bg-secondary/50 border border-border rounded-2xl font-medium text-sm text-subtle-foreground cursor-not-allowed"
                        />
                        <p className="text-xs text-muted-foreground/50 mt-1">
                          This connected wallet will receive your agent&apos;s
                          revenue.
                        </p>
                      </div>

                      {/* Buyback — opt-in via a toggle. Only applies when
                          launching a fresh coin. When on, a share of revenue
                          buys back & burns the token. */}
                      {importTarget === "new" && (
                        <div className="space-y-3">
                          <div className="flex items-center justify-between gap-4 p-4 bg-secondary/40 border border-border rounded-2xl">
                            <div>
                              <p className="text-sm font-semibold text-foreground">
                                Token buyback &amp; burn
                              </p>
                              <p className="text-xs text-muted-foreground mt-0.5">
                                Use a share of revenue to buy back and burn your
                                token automatically.
                              </p>
                            </div>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={buybackEnabled}
                              onClick={() => {
                                const next = !buybackEnabled;
                                setBuybackEnabled(next);
                                // Default 0 — turning on just reveals the input;
                                // turning off resets the buyback to 0.
                                if (!next) setBuybackPercent(0);
                              }}
                              className={`relative shrink-0 inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                                buybackEnabled ? "bg-primary" : "bg-border"
                              }`}
                            >
                              <span
                                className={`inline-block h-5 w-5 transform rounded-full bg-background transition-transform ${
                                  buybackEnabled
                                    ? "translate-x-5"
                                    : "translate-x-0.5"
                                }`}
                              />
                            </button>
                          </div>

                          {buybackEnabled && (
                            <div className="space-y-1.5">
                              <FieldLabel label="Buyback %" optional />
                              <p className="text-xs text-muted-foreground mb-2">
                                % of revenue routed to a buyback wallet that
                                swaps fees into <strong>your token</strong> and
                                burns them. Comes out of your{" "}
                                {X402_SPLIT.userPercent}% share.
                              </p>
                              <div className="relative">
                                <input
                                  type="number"
                                  inputMode="numeric"
                                  min={0}
                                  max={X402_SPLIT.userPercent}
                                  placeholder="0"
                                  value={
                                    buybackPercent === 0
                                      ? ""
                                      : String(buybackPercent)
                                  }
                                  onChange={(e) => {
                                    const raw = e.target.value.trim();
                                    if (raw === "") {
                                      setBuybackPercent(0);
                                      return;
                                    }
                                    const v = parseInt(raw, 10);
                                    if (Number.isNaN(v)) return;
                                    setBuybackPercent(
                                      Math.max(
                                        0,
                                        Math.min(X402_SPLIT.userPercent, v),
                                      ),
                                    );
                                  }}
                                  className="w-full px-4 py-3 pr-10 bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-foreground"
                                />
                                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm font-medium text-muted-foreground pointer-events-none">
                                  %
                                </span>
                              </div>
                            </div>
                          )}

                          {/* x402 revenue split — always shown, regardless of
                              the toggle. Dynamic: the buyback is carved out of
                              the user's cut so the rows always sum to 100.
                              Display only; the on-chain split (0xSplits, deployed
                              by earnkit) is the source of truth. */}
                          <div className="space-y-2">
                            <div className="flex items-center justify-between p-2.5 bg-secondary/40 border border-border rounded-xl">
                              <span className="text-xs text-muted-foreground">
                                Creator (you)
                              </span>
                              <span className="text-sm font-bold text-foreground">
                                {X402_SPLIT.userPercent - buybackPercent}%
                              </span>
                            </div>
                            {buybackPercent > 0 && (
                              <div className="flex items-center justify-between p-2.5 bg-primary/10 border border-primary/40 rounded-xl">
                                <span className="text-xs text-foreground font-medium">
                                  {tokenSymbol
                                    ? `${tokenSymbol.toUpperCase()} Buyback & Burn`
                                    : "Token Buyback & Burn"}
                                </span>
                                <span className="text-sm font-bold text-primary">
                                  {buybackPercent}%
                                </span>
                              </div>
                            )}
                            <div className="flex items-center justify-between p-2.5 bg-secondary/40 border border-border rounded-xl">
                              <span className="text-xs text-muted-foreground">
                                MINI Buyback
                              </span>
                              <span className="text-sm font-bold text-foreground">
                                {X402_SPLIT.miniBuybackPercent}%
                              </span>
                            </div>
                            <div className="flex items-center justify-between p-2.5 bg-secondary/40 border border-border rounded-xl">
                              <span className="text-xs text-muted-foreground">
                                Platform Fee
                              </span>
                              <span className="text-sm font-bold text-foreground">
                                {X402_SPLIT.platformFeePercent}%
                              </span>
                            </div>
                          </div>
                          <p className="text-xs text-amber-500/90 font-medium mt-2">
                            ⚠ Fee splits are baked into the on-chain fee locker at
                            deployment and{" "}
                            <strong>
                              cannot be changed once your token is live
                            </strong>
                            .
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {activeSection === "capabilities" && (
                <div className="space-y-6 animate-in slide-in-from-right-4 duration-300">
                  <div className="mb-8">
                    <h2 className="text-3xl font-bold mb-2 text-foreground">
                      What your agent can do
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      Choose your agent&apos;s skills. More are coming soon.
                    </p>
                  </div>

                  {/* Build apps — the default skill */}
                  <div className="p-5 rounded-2xl border border-primary/40 bg-primary/5">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <h3 className="font-bold text-foreground">Build apps</h3>
                        <p className="text-sm text-muted-foreground mt-1">
                          Your agent designs and ships apps with x402 payments
                          built in, so it can earn onchain.
                        </p>
                      </div>
                      <span className="shrink-0 text-[10px] font-bold uppercase tracking-widest text-primary bg-background border border-primary/30 rounded-full px-2.5 py-1">
                        Default
                      </span>
                    </div>
                  </div>

                  {/* Skill hand-off — create an API key (same endpoint as the
                      navbar Skill dialog) and copy a ready-to-paste prompt the
                      agent can run to install the skill and start building. */}
                  <div className="p-5 rounded-2xl border border-border bg-secondary/40 space-y-5">
                    <div>
                      <h3 className="font-bold text-foreground text-sm">
                        Add the tokens.fun Skill
                      </h3>
                      <p className="text-sm text-muted-foreground mt-1">
                        Create a key, then send the prompt to your agent — it
                        installs the skill and starts building.
                      </p>
                    </div>

                    {/* Step 1 — Skill repo */}
                    <div className="space-y-2">
                      <span className="text-[11px] font-bold uppercase tracking-widest text-subtle-foreground">
                        Step 1 — Skill
                      </span>
                      <div className="flex items-center gap-2 p-3 bg-background border border-border rounded-xl">
                        <code className="text-xs text-subtle-foreground truncate flex-1">
                          github.com/minidevai/minidev-skills
                        </code>
                        <button
                          type="button"
                          onClick={() =>
                            copyToClipboard(
                              "https://github.com/minidevai/minidev-skills",
                              "skill",
                            )
                          }
                          className="shrink-0 text-xs font-semibold text-primary hover:underline"
                        >
                          {copiedField === "skill" ? "Copied ✓" : "Copy"}
                        </button>
                      </div>
                    </div>

                    {/* Step 2 — API key */}
                    <div className="space-y-2">
                      <span className="text-[11px] font-bold uppercase tracking-widest text-subtle-foreground">
                        Step 2 — API key
                      </span>
                      {agentApiKey ? (
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-2 p-3 bg-background border border-primary/40 rounded-xl">
                            <code className="text-xs font-mono text-foreground truncate flex-1">
                              {agentApiKey}
                            </code>
                            <button
                              type="button"
                              onClick={() =>
                                copyToClipboard(agentApiKey, "key")
                              }
                              className="shrink-0 text-xs font-semibold text-primary hover:underline"
                            >
                              {copiedField === "key" ? "Copied ✓" : "Copy"}
                            </button>
                          </div>
                          <p className="text-[11px] text-amber-500/90 font-medium">
                            Copy it now — it won&apos;t be shown again.
                          </p>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={createAgentApiKey}
                          disabled={agentApiKeyCreating}
                          className="w-full py-3 bg-primary text-primary-foreground rounded-full font-medium hover:bg-primary-hover transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                          {agentApiKeyCreating
                            ? "Creating…"
                            : "Create API key"}
                        </button>
                      )}
                      {agentApiKeyError && (
                        <p className="text-xs text-red-500">{agentApiKeyError}</p>
                      )}
                    </div>

                    {/* Step 3 — Prompt for the agent */}
                    <div className="space-y-2">
                      <span className="text-[11px] font-bold uppercase tracking-widest text-subtle-foreground">
                        Step 3 — Send this to your agent
                      </span>
                      <div className="p-3 bg-background border border-border rounded-xl">
                        <p className="text-xs text-muted-foreground whitespace-pre-wrap break-words">
                          {agentSkillPrompt}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          copyToClipboard(agentSkillPrompt, "prompt")
                        }
                        disabled={!agentApiKey}
                        className="text-xs font-semibold text-primary hover:underline disabled:opacity-50 disabled:no-underline disabled:cursor-not-allowed"
                      >
                        {copiedField === "prompt"
                          ? "Copied ✓"
                          : agentApiKey
                            ? "Copy prompt"
                            : "Create a key first"}
                      </button>
                    </div>
                  </div>

                  <p className="text-xs text-muted-foreground/60">
                    More skills are coming soon.
                  </p>
                </div>
              )}

              {activeSection === "token" &&
                appType === "Import my app" &&
                (importTarget === "existing" ||
                  importTarget === "external") && (
                  <div className="space-y-6 animate-in slide-in-from-right-4 duration-300">
                    <div className="mb-8">
                      <h2 className="text-3xl font-bold mb-2 text-foreground">
                        Token
                      </h2>
                      <p className="text-sm text-muted-foreground">
                        {importTarget === "existing"
                          ? "You're attaching this app to a token you already launched on tokens.fun — no new token will be deployed."
                          : "You're attaching this app to the imported token below. Details are pulled on-chain and read-only."}
                      </p>
                    </div>

                    {(() => {
                      const picked =
                        importTarget === "existing"
                          ? myTokens.find(
                              (t) =>
                                t.tokenAddress.toLowerCase() ===
                                selectedExistingToken.toLowerCase(),
                            )
                          : externalPreview;
                      if (!picked) {
                        return (
                          <div className="p-4 rounded-2xl border border-border bg-secondary/40 text-sm text-muted-foreground">
                            Go back to the App step and pick a token to attach
                            to.
                          </div>
                        );
                      }
                      return (
                        <div className="space-y-4">
                          <div className="flex items-center gap-4 p-4 rounded-2xl border border-border bg-secondary/40">
                            {picked.imageUrl ? (
                              <img
                                src={picked.imageUrl}
                                alt={picked.name}
                                className="w-16 h-16 rounded-xl object-cover border border-border"
                              />
                            ) : (
                              <div className="w-16 h-16 rounded-xl border border-border flex items-center justify-center text-xs text-muted-foreground">
                                No image
                              </div>
                            )}
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                                Token
                              </p>
                              <p className="text-sm font-bold text-foreground truncate">
                                {picked.name}{" "}
                                <span className="text-muted-foreground font-medium">
                                  ({picked.symbol})
                                </span>
                              </p>
                              <p className="text-[11px] text-muted-foreground truncate">
                                {picked.tokenAddress}
                              </p>
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                              <FieldLabel label="Token Name" />
                              <input
                                type="text"
                                value={picked.name}
                                readOnly
                                className="w-full px-4 py-3 bg-secondary/50 border border-border rounded-2xl font-medium text-sm text-subtle-foreground cursor-not-allowed"
                              />
                            </div>
                            <div className="space-y-1.5">
                              <FieldLabel label="Ticker" />
                              <input
                                type="text"
                                value={picked.symbol}
                                readOnly
                                className="w-full px-4 py-3 bg-secondary/50 border border-border rounded-2xl font-medium text-sm text-subtle-foreground cursor-not-allowed"
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {launchError && (
                      <div className="p-4 rounded-2xl border border-red-400/60 bg-red-400/10 text-sm text-red-500">
                        {launchError}
                      </div>
                    )}

                    <div className="p-6 rounded-[2rem] border border-[#34C759] space-y-4">
                      <p className="text-sm text-foreground leading-relaxed">
                        <span className="font-bold">
                          <FaDiscord className="inline-block align-middle mb-0.5 mr-1" />{" "}
                          Have any questions or need help?
                        </span>{" "}
                        Join our builder community on Discord — get support,
                        share feedback, and connect with other token creators.{" "}
                        <a
                          href="https://community.tokens.fun"
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label="Discord community"
                          className="inline-flex items-center font-bold underline underline-offset-2 decoration-1"
                        >
                          Join the community
                          <TiArrowRightThick className="inline-block ml-1" />
                        </a>
                      </p>
                    </div>

                    <div className="flex items-start gap-3 text-left w-full mt-4">
                      <input
                        id="field-agreedToTerms"
                        type="checkbox"
                        checked={agreedToTerms}
                        onChange={(e) => setAgreedToTerms(e.target.checked)}
                        className="mt-1 h-4 w-4 accent-primary cursor-pointer shrink-0"
                      />
                      <label
                        htmlFor="field-agreedToTerms"
                        className="text-xs text-muted-foreground leading-relaxed cursor-pointer"
                      >
                        I have read and agree to the{" "}
                        <a
                          href="/token-creator-agreement"
                          target="_blank"
                          className="text-primary hover:underline"
                        >
                          Token Creator Agreement
                        </a>{" "}
                        and{" "}
                        <a
                          href="/risk-disclosure"
                          target="_blank"
                          className="text-primary hover:underline"
                        >
                          Risk Disclosure
                        </a>
                        .
                      </label>
                    </div>

                    <button
                      onClick={handleLaunch}
                      disabled={launching || !agreedToTerms}
                      className={`w-full mt-4 py-4 text-xl bg-primary text-white rounded-full font-bold shadow-lg transition-all hover:bg-primary-hover active:scale-[0.98] ${
                        !agreedToTerms || launching ? "opacity-50" : ""
                      }`}
                    >
                      {launching ? "Launching…" : "Launch agent"}
                    </button>
                  </div>
                )}

              {activeSection === "token" &&
                !(
                  appType === "Import my app" &&
                  (importTarget === "existing" || importTarget === "external")
                ) && (
                  <div className="space-y-6 animate-in slide-in-from-right-4 duration-300">
                    <div className="mb-8">
                      <h2 className="text-3xl font-bold mb-2 text-foreground">
                        Launch
                      </h2>
                      <p className="text-sm text-muted-foreground">
                        Review and go live. Your token launches with liquidity
                        instantly.
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <FieldLabel label="Network" required />
                      <div className="flex flex-wrap gap-2">
                        {[{ name: "Base", icon: "/images/base.png" }].map(
                          (net) => (
                            <button
                              key={net.name}
                              onClick={() => setNetwork(net.name)}
                              className={`flex items-center justify-center gap-2 px-6 py-3.5 min-w-[120px] text-sm font-medium rounded-full border transition-all ${
                                network === net.name
                                  ? "bg-[#34C759]/10 border-primary text-primary"
                                  : "bg-secondary border-border text-muted-foreground"
                              }`}
                            >
                              <img src={net.icon} alt="" className="w-4 h-4" />
                              {net.name}
                            </button>
                          ),
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <FieldLabel label="Token Name" />
                        <input
                          type="text"
                          value={appName}
                          disabled
                          placeholder="eg. App Name Token"
                          className="w-full px-4 py-3 bg-secondary/50 border border-border rounded-2xl font-medium text-sm text-subtle-foreground cursor-not-allowed"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <FieldLabel label="Ticker" required />
                        <input
                          id="field-tokenSymbol"
                          type="text"
                          placeholder="e.g., MTK"
                          value={tokenSymbol}
                          onChange={(e) =>
                            setTokenSymbol(e.target.value.toUpperCase())
                          }
                          className="w-full px-4 py-3 bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-foreground transition-all"
                        />
                        {symbolErrors.length > 0 && (
                          <ul className="mt-1 space-y-0.5">
                            {symbolErrors.map((e) => (
                              <li key={e} className="text-xs text-red-600 flex items-center gap-1">
                                <span>⚠</span> {e}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <FieldLabel label="Token Image" />
                      <div className="flex items-start gap-4 p-4 bg-secondary/40 border border-border border-dashed rounded-2xl">
                        {/* Generated image option */}
                        <button
                          type="button"
                          onClick={() => setUseGeneratedImage(true)}
                          className={`relative flex flex-col items-center gap-1.5 group ${
                            useGeneratedImage
                              ? "ring-2 ring-primary rounded-2xl p-1"
                              : "p-1"
                          }`}
                        >
                          <img
                            src={generatedImageUrl}
                            alt="Generated preview"
                            className="w-20 h-20 rounded-xl object-cover border border-border shadow-sm transition-transform group-hover:scale-105"
                          />
                          <span className="text-[10px] font-bold text-muted-foreground uppercase">
                            Auto
                          </span>
                        </button>

                        {/* Uploaded image option */}
                        {appIconPreview && (
                          <button
                            type="button"
                            onClick={() => setUseGeneratedImage(false)}
                            className={`relative flex flex-col items-center gap-1.5 group ${
                              !useGeneratedImage
                                ? "ring-2 ring-primary rounded-2xl p-1"
                                : "p-1"
                            }`}
                          >
                            <img
                              src={appIconPreview}
                              alt="Uploaded preview"
                              className="w-20 h-20 rounded-xl object-cover border border-border shadow-sm transition-transform group-hover:scale-105"
                            />
                            <span className="text-[10px] font-bold text-muted-foreground uppercase">
                              Yours
                            </span>
                          </button>
                        )}

                        {/* Upload button */}
                        <div className="flex flex-col items-center gap-1.5">
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleImageChange}
                            className="hidden"
                            id="section-upload"
                          />
                          <label
                            htmlFor="section-upload"
                            className="w-20 h-20 flex items-center justify-center bg-background border-2 border-dashed border-border rounded-xl hover:border-primary transition-colors cursor-pointer"
                          >
                            <svg
                              className="w-5 h-5 text-muted-foreground"
                              fill="none"
                              stroke="currentColor"
                              viewBox="0 0 24 24"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M12 4v16m8-8H4"
                              />
                            </svg>
                          </label>
                          <span className="text-[10px] font-bold text-muted-foreground uppercase">
                            Upload
                          </span>
                        </div>
                      </div>

                      {/* Upload status + remove */}
                      {/* {imageUploading && (
                        <span className="text-[10px] text-muted-foreground animate-pulse">
                          Uploading...
                        </span>
                      )} */}
                      {appIconPreview && (
                        <button
                          onClick={() => {
                            setAppIconPreview("");
                            setAppIconUrl("");
                            setUseGeneratedImage(true);
                            // Clear from draft too
                            try {
                              const saved = localStorage.getItem(DRAFT_KEY);
                              if (saved) {
                                const draft = JSON.parse(saved);
                                delete draft.appIconUrl;
                                localStorage.setItem(
                                  DRAFT_KEY,
                                  JSON.stringify(draft),
                                );
                              }
                            } catch {
                              /* ignore */
                            }
                          }}
                          className="text-destructive text-[10px] font-bold uppercase tracking-widest cursor-pointer"
                        >
                          Remove uploaded image
                        </button>
                      )}
                    </div>

                    <div className="space-y-3">
                      <SectionHeader
                        title="Token Metadata (optional)"
                        isOpen={showMetadata}
                        onToggle={() => setShowMetadata(!showMetadata)}
                      />
                      {showMetadata && (
                        <div className="pt-2">
                          <div className="grid grid-cols-2 gap-3">
                            <input
                              type="url"
                              placeholder="Website URL"
                              value={tokenWebsite}
                              onChange={(e) => setTokenWebsite(e.target.value)}
                              className="px-3 py-2 bg-secondary border border-border rounded-xl text-xs text-foreground"
                            />
                            <input
                              type="url"
                              placeholder="Twitter/X URL"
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
                            <input
                              type="url"
                              placeholder="Farcaster URL"
                              value={tokenFarcaster}
                              onChange={(e) =>
                                setTokenFarcaster(e.target.value)
                              }
                              className="px-3 py-2 bg-secondary border border-border rounded-xl text-xs text-foreground"
                            />
                          </div>
                        </div>
                      )}

                      {/* Initial Buy hidden — Doppler has no atomic DevBuy, creators buy via swap modal */}

                      <SectionHeader
                        title="Token Vesting (optional)"
                        isOpen={showVesting}
                        onToggle={() => setShowVesting(!showVesting)}
                      />
                      {showVesting && (
                        <div className="space-y-4 pt-1 animate-in fade-in slide-in-from-top-2">
                          <div className="grid grid-cols-3 gap-3">
                            <div className="space-y-1">
                              <label className="text-xs text-muted-foreground">
                                % of Supply
                              </label>
                              <input
                                type="number"
                                min={1}
                                max={100}
                                placeholder="e.g., 20"
                                value={vaultPercentage || ""}
                                onChange={(e) => {
                                  setVaultPercentage(
                                    parseInt(e.target.value) || 0,
                                  );
                                  setEnableVault(true);
                                }}
                                className="w-full px-4 py-3 bg-secondary border border-border rounded-xl text-sm placeholder:text-muted-foreground"
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="text-xs text-muted-foreground">
                                Cliff (days)
                              </label>
                              <input
                                type="number"
                                min={1}
                                max={3650}
                                placeholder="e.g., 30"
                                value={vaultLockupDays || ""}
                                onChange={(e) => {
                                  setVaultLockupDays(
                                    parseInt(e.target.value) || 0,
                                  );
                                  setEnableVault(true);
                                }}
                                className="w-full px-4 py-3 bg-secondary border border-border rounded-xl text-sm placeholder:text-muted-foreground"
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="text-xs text-muted-foreground">
                                Vesting (days)
                              </label>
                              <input
                                type="number"
                                min={0}
                                max={3650}
                                placeholder="0"
                                value={vaultVestingDays || ""}
                                onChange={(e) => {
                                  setVaultVestingDays(
                                    parseInt(e.target.value) || 0,
                                  );
                                  setEnableVault(true);
                                }}
                                className="w-full px-4 py-3 bg-secondary border border-border rounded-xl text-sm placeholder:text-muted-foreground"
                              />
                            </div>
                          </div>
                          <p className="text-xs text-muted-foreground/50">
                            Tokens are locked during the cliff period, then
                            unlock linearly over the vesting period.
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
                                Recipients
                              </label>
                              <button
                                type="button"
                                onClick={() => {
                                  if (vestingRecipients.length === 0) {
                                    setVestingRecipients([
                                      {
                                        address: creatorWallet,
                                        percentage: vaultPercentage || 0,
                                      },
                                    ]);
                                  } else {
                                    setVestingRecipients([
                                      ...vestingRecipients,
                                      { address: "", percentage: 0 },
                                    ]);
                                  }
                                }}
                                className="text-xs text-primary hover:underline"
                              >
                                + Add recipient
                              </button>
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
                                        percentage:
                                          parseFloat(e.target.value) || 0,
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
                              Each recipient&apos;s share is a % of total
                              supply. Must sum to {vaultPercentage || 0}%.
                              Defaults to your wallet if no recipients are
                              added.
                            </p>
                          </div>
                        </div>
                      )}

                      <SectionHeader
                        title="Reward Recipient"
                        isOpen={showRewards}
                        onToggle={() => setShowRewards(!showRewards)}
                      />
                      {showRewards && (
                        <div className="space-y-3 pt-1 animate-in fade-in slide-in-from-top-2">
                          <input
                            type="text"
                            placeholder="0x..."
                            value={rewardAddress}
                            onChange={(e) => setRewardAddress(e.target.value)}
                            className="w-full px-4 py-3 bg-secondary border border-border rounded-xl text-xs"
                          />
                          <p className="text-xs text-muted-foreground/50">
                            Wallet that receives your share of trading fees
                            (paid in WETH).
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <FieldLabel label="Email" required />
                      <input
                        type="email"
                        id="field-creatorEmail"
                        placeholder="you@example.com"
                        value={creatorEmail}
                        onChange={(e) => setCreatorEmail(e.target.value)}
                        className="w-full px-4 py-3 bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-foreground"
                      />
                      <p className="text-xs text-muted-foreground/50 mt-1">
                        We&apos;ll send you updates about your app and token
                        activity.
                      </p>
                    </div>

                    <div className="pt-6 border-t border-border-light">
                      <FieldLabel label="Creator Wallet" />
                      <input
                        type="text"
                        readOnly
                        value={creatorWallet}
                        className="w-full px-4 py-3 bg-secondary/50 border border-border rounded-2xl font-medium text-sm text-subtle-foreground cursor-not-allowed mt-1.5"
                      />
                      <p className="text-xs text-muted-foreground/50 mt-1">
                        You will receive{" "}
                        {100 - buybackPercent - 5 - (referrerWallet ? 5 : 0)}%
                        of LP fees from this token
                        {buybackPercent > 0
                          ? `, with ${buybackPercent}% auto-buying back & burning ${
                              tokenSymbol ? tokenSymbol.toUpperCase() : "your token"
                            }.`
                          : "."}
                      </p>
                    </div>

                    <div className="space-y-4 pt-2">
                      {/* Referral badge moved to top of form */}

                      {!isCorrectNetwork && (
                        <div className="flex items-center gap-3 p-4 bg-warning-50 border border-warning-100 rounded-2xl">
                          <IoIosWarning className="w-5 h-5 text-warning-500 shrink-0" />
                          <div className="flex-1">
                            <p className="text-sm font-medium text-warning-700">
                              Wrong network
                            </p>
                            <p className="text-xs text-warning-600">
                              Please switch to Base to deploy your token.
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

                      {!farcasterAccount && !twitterAccount && (
                        <div className="flex items-center gap-2 p-3 bg-warning-50 border border-warning-100 rounded-2xl">
                          <IoInformationCircle className="w-6 h-6 mt-0.5 shrink-0 text-warning-700" />
                          <p className="text-sm text-warning-700">
                            Connect at least one social account (Farcaster or X)
                            to launch your token.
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
                          <p className="text-sm text-foreground">
                            {launchStatus}
                          </p>
                        </div>
                      )}

                      {/* Launch readiness panel — eligibility/daily-limit/content
                          checks only apply when a NEW token is being deployed.
                          Attaching an app to an existing or imported token
                          (Import my app + existing/external) skips those gates. */}
                      {!(appType === "Import my app" && (importTarget === "existing" || importTarget === "external")) && (farcasterAccount || twitterAccount) && eligibilityLoading && (
                        <p className="text-xs text-muted-foreground">Checking account eligibility…</p>
                      )}
                      {!(appType === "Import my app" && (importTarget === "existing" || importTarget === "external")) && (farcasterAccount || twitterAccount) && !eligibilityLoading && eligibilityStatus && (() => {
                        const appUrlBlocked = appType === "Import my app" && !!appUrl && isBlockedAppUrl(appUrl);
                        const contentIssues = appName && tokenSymbol ? contentValidation.errors : [];
                        const allClear = eligibilityStatus.eligible && contentIssues.length === 0 && !appUrlBlocked;

                        return (
                          <div className={`rounded-xl px-3 py-2 text-xs border space-y-1 ${allClear ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-amber-50 text-amber-700 border-amber-200"}`}>
                            {allClear ? (
                              <span>✓ All checks passed — ready to launch</span>
                            ) : (
                              <>
                                <p className="font-semibold">Fix the following before launching:</p>

                                {/* Account checks */}
                                {Object.entries(eligibilityStatus.checks)
                                  .filter(([, c]) => !c.passed && c.reason)
                                  .map(([platform, c]) => (
                                    <p key={platform}>
                                      ✗ {platform === "twitter" ? "X account" : platform === "farcaster" ? "Farcaster account" : platform === "dailyLimit" ? "Daily limit" : "Wallet"}: {c.reason}
                                    </p>
                                  ))}
                                {eligibilityStatus.checks.twitter && !eligibilityStatus.checks.farcaster && !eligibilityStatus.checks.twitter.passed && (
                                  <p className="opacity-75 pl-3">→ Try connecting your Farcaster account instead.</p>
                                )}
                                {eligibilityStatus.checks.farcaster && !eligibilityStatus.checks.twitter && !eligibilityStatus.checks.farcaster.passed && (
                                  <p className="opacity-75 pl-3">→ Try connecting your X account instead.</p>
                                )}

                                {/* Content issues */}
                                {contentIssues.map((e) => (
                                  <p key={e}>✗ {e}</p>
                                ))}

                                {/* App URL */}
                                {appUrlBlocked && (
                                  <p>✗ App URL: Social media and messaging links are not allowed — use a real app URL.</p>
                                )}
                              </>
                            )}
                          </div>
                        );
                      })()}

                      {/* Attach-flow inline App URL warning (since the readiness
                          panel above is skipped). The blocked-list still applies
                          — we don't want social/messaging URLs on app cards. */}
                      {appType === "Import my app" && (importTarget === "existing" || importTarget === "external") && appUrl && isBlockedAppUrl(appUrl) && (
                        <div className="rounded-xl px-3 py-2 text-xs border space-y-1 bg-amber-50 text-amber-700 border-amber-200">
                          <p>✗ App URL: Social media and messaging links are not allowed — use a real app URL.</p>
                        </div>
                      )}

                      <div className="p-6 rounded-[2rem] border border-[#34C759] space-y-4">
                        <p className="text-sm text-foreground leading-relaxed">
                          <span className="font-bold">
                            <FaDiscord className="inline-block align-middle mb-0.5 mr-1" />{" "}
                            Have any questions or need help?
                          </span>{" "}
                          Join our builder community on Discord — get support,
                          share feedback, and connect with other token creators.{" "}
                          <a
                            href="https://community.tokens.fun"
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="Discord community"
                            className="inline-flex items-center font-bold underline underline-offset-2 decoration-1"
                          >
                            Join the community
                            <TiArrowRightThick className="inline-block ml-1" />
                          </a>
                        </p>
                      </div>

                      <div className="flex items-start gap-3 text-left w-full mt-4">
                        <input
                          id="field-agreedToTerms"
                          type="checkbox"
                          checked={agreedToTerms}
                          onChange={(e) => setAgreedToTerms(e.target.checked)}
                          className="mt-1 h-4 w-4 accent-primary cursor-pointer shrink-0"
                        />
                        <label
                          htmlFor="field-agreedToTerms"
                          className="text-xs text-muted-foreground leading-relaxed cursor-pointer"
                        >
                          I have read and agree to the{" "}
                          <a
                            href="/token-creator-agreement"
                            target="_blank"
                            className="text-primary hover:underline"
                          >
                            Token Creator Agreement
                          </a>{" "}
                          and{" "}
                          <a
                            href="/risk-disclosure"
                            target="_blank"
                            className="text-primary hover:underline"
                          >
                            Risk Disclosure
                          </a>
                          . I understand tokens are high-risk and I may lose my
                          entire investment.
                        </label>
                      </div>

                      <button
                        onClick={handleLaunch}
                        disabled={
                          launching ||
                          // Skip eligibility/content/network gates when attaching
                          // an app to an existing/imported token (no token deploy).
                          (!(appType === "Import my app" && (importTarget === "existing" || importTarget === "external")) && (
                            eligibilityLoading ||
                            eligibilityStatus === null ||
                            !eligibilityStatus.eligible ||
                            !tokenSymbol ||
                            !network ||
                            !creatorEmail ||
                            !isCorrectNetwork ||
                            (!!appName && !!tokenSymbol && !contentValidation.valid)
                          )) ||
                          !appName ||
                          !appIdea ||
                          !agreedToTerms ||
                          (!farcasterAccount && !twitterAccount) ||
                          (appType === "Build it for me" &&
                            buildMethod === "template" &&
                            (!appPrompt || !template)) ||
                          // Insufficient EarnKit credits — backend's
                          // /api/internal/idea would 402 anyway. Block client-
                          // side so the user gets a clear UI hint with a path
                          // to resolve (the credit-shortfall message below)
                          // rather than a network error after submit.
                          (appType === "Build it for me" && insufficientCreditsForBuild)
                        }
                        className="w-full mt-4 py-4 text-xl bg-primary text-primary-foreground rounded-full font-bold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-all"
                      >
                        {launching
                          ? deployTxHash
                            ? "Confirming..."
                            : "Deploying..."
                          : eligibilityLoading && !(appType === "Import my app" && (importTarget === "existing" || importTarget === "external"))
                            ? "Checking eligibility..."
                            : "Launch agent"}
                      </button>

                      <p className="mt-3 text-center text-xs text-muted-foreground">
                        A small share of every trade supports the MINI buyback.
                      </p>

                      {/* Credit shortfall hint — only for the "Build it for me"
                          path (Import / launchpad-only flows don't generate so
                          they don't consume credits). Subtle styling: matches
                          the button width, sits directly under, doesn't shout.
                          Top-up lives in the BalanceChip dropdown in the navbar
                          (no dedicated /credits page), so we direct the user
                          there rather than to a 404. */}
                      {appType === "Build it for me" && insufficientCreditsForBuild && (
                        <p className="w-full mt-2 text-center text-xs text-muted-foreground">
                          You have{" "}
                          <span className="font-semibold text-foreground">{currentCredits}</span>{" "}
                          credits and need{" "}
                          <span className="font-semibold text-foreground">{BUILD_IT_FOR_ME_CREDIT_COST}</span>{" "}
                          to build an app. Top up via the credits chip in the navbar.
                        </p>
                      )}
                    </div>
                  </div>
                )}

              {/* Back and Next Controls */}
              <div className="flex justify-between items-center mt-12 pt-6 border-t border-border">
                <button
                  onClick={handleBack}
                  className="flex items-center gap-2 text-foreground hover:text-primary transition-colors text-sm font-medium px-4 py-2 -ml-4 cursor-pointer"
                >
                  <svg
                    className="w-4 h-4"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M15 19l-7-7 7-7"
                    />
                  </svg>
                  Back
                </button>

                {activeSection !== "token" && (
                  <button
                    onClick={handleNext}
                    className={`flex items-center gap-2 transition-colors text-sm font-medium px-4 py-2 -mr-4 ${
                      !canProceed()
                        ? "opacity-50 text-foreground hover:text-foreground cursor-not-allowed"
                        : "text-foreground hover:text-primary cursor-pointer"
                    }`}
                  >
                    Next
                    <svg
                      className="w-4 h-4"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M9 5l7 7-7 7"
                      />
                    </svg>
                  </button>
                )}
              </div>
            </main>
          </div>
        )}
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
