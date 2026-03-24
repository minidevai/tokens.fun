"use client";

import { useEffect, useMemo, useState } from "react";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import { IoIosWarning } from "react-icons/io";
import { FieldLabel, SectionHeader } from "./create/FieldBits";
import { IoCheckmarkOutline, IoInformationCircle } from "react-icons/io5";
import { useTokenDeployment } from "@/hooks/useTokenDeployment";
import { useEnsureBaseNetwork } from "@/hooks/useEnsureBaseNetwork";
import { ToastContainer } from "./ToastContainer";

const SECTIONS = [
  {
    id: "app",
    name: "APP",
    subtitle: "Give your startup a name, description, and configure details.",
  },
  {
    id: "socials",
    name: "SOCIALS",
    subtitle: "Connect your Twitter/X and any other channels.",
  },
  {
    id: "revenue",
    name: "REVENUE",
    subtitle: "Choose how your app makes money.",
  },
  {
    id: "token",
    name: "TOKEN",
    subtitle: "Your token is created alongside your app.",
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
}: {
  referralCode?: string;
}) {
  const { authenticated, login, user, linkFarcaster, linkTwitter } = usePrivy();
  const { wallets } = useWallets();
  const {
    deployToken,
    txHash: deployTxHash,
    error: deployError,
    clearError,
  } = useTokenDeployment();
  const { isCorrectNetwork, isSwitching, retrySwitchNetwork } =
    useEnsureBaseNetwork();

  // Navigation state (Wizard layout)
  const [activeSection, setActiveSection] = useState<
    "none" | "app" | "socials" | "revenue" | "token"
  >("none");
  const [agreedToTerms, setAgreedToTerms] = useState(false);

  useEffect(() => {
    window.scrollTo({
      top: 0,
      behavior: "instant",
    });
  }, [activeSection]);

  // App Section State
  const [appType, setAppType] = useState("Start from scratch");
  const [appName, setAppName] = useState("");
  const [appIdea, setAppIdea] = useState("");
  const [audience, setAudience] = useState("");

  // App Section: Scratch
  const [template, setTemplate] = useState("");
  const [appPrompt, setAppPrompt] = useState("");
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
  const [useGeneratedImage, setUseGeneratedImage] = useState(true);

  // Revenue Section State (Import mode)
  const [duneQueryIds, setDuneQueryIds] = useState("");

  // Vault/Config State
  const [enableVault, setEnableVault] = useState(false);
  const [vaultPercentage, setVaultPercentage] = useState(20);
  const [vaultLockupDays, setVaultLockupDays] = useState(30);
  const [vaultVestingDays, setVaultVestingDays] = useState(0);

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
  ) as { type: string; username?: string; name?: string } | undefined;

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
      fetch(`/api/referral/lookup?code=${referralCode}`)
        .then((res) => res.json())
        .then((data) => {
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
      setAppPrompt("Build a launchpad for ");
    }
  }, [template]);

  // Compute the full prompt with audience modifier
  const getFullPrompt = () => {
    let prompt = appPrompt;
    if (audience === "Agents & Humans") {
      prompt += " Focusing on both agents and human audience.";
    } else if (audience === "Agents Only") {
      prompt += " Focusing only on agent audience.";
    }
    return prompt;
  };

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

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setAppIconPreview(reader.result as string);
        setAppIconUrl(""); // Reset URL so it gets re-uploaded on launch
        setUseGeneratedImage(false);
      };
      reader.readAsDataURL(file);
    }
  };

  // Auto-generated image URL based on ticker
  const generatedImageUrl = useMemo(() => {
    const ticker = tokenSymbol.trim() || "TOKEN";
    const params = new URLSearchParams({ ticker });
    return `/api/token-image?${params.toString()}`;
  }, [tokenSymbol]);

  const getWordCount = (str: string) =>
    str.trim() === "" ? 0 : str.trim().split(/\s+/).length;

  // Validation Check before proceeding to next section
  const canProceed = () => {
    if (activeSection === "app") {
      if (!appName || !appIdea || !audience) return false;
      if (appType === "Start from scratch") {
        if (!template || !appPrompt) return false;
      } else {
        if (!category || !appUrl) return false;
      }
    }
    // Socials and Revenue don't have hard blocks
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
      if (checkAndFocus("field-appName", !appName)) return;
      if (appType === "Start from scratch") {
        if (checkAndFocus("field-template", !template)) return;
        if (checkAndFocus("field-appPrompt", !!template && !appPrompt)) return;
      } else {
        if (checkAndFocus("field-category", !category)) return;
        if (checkAndFocus("field-appUrl", !appUrl)) return;
      }
      if (checkAndFocus("field-appIdea", !appIdea)) return;
      if (checkAndFocus("field-audience", !audience)) return;
    } else if (activeSection === "token") {
      if (checkAndFocus("field-tokenSymbol", !tokenSymbol)) return;
      if (checkAndFocus("field-creatorEmail", !creatorEmail)) return;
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
    } else {
      setActiveSection("none");
    }
  };

  const handleLaunch = async () => {
    if (!authenticated || !wallets.length) {
      login();
      return;
    }

    if (
      !appName ||
      !tokenSymbol ||
      !appIdea ||
      !agreedToTerms ||
      !network ||
      !creatorEmail ||
      (appType === "Start from scratch" &&
        (!appPrompt || !template || !audience)) ||
      (appType === "Import existing app" && !appUrl)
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

      if (useGeneratedImage) {
        // Use the auto-generated image — fetch it as a blob and upload to Cloudinary
        setLaunchStatus("Generating token image...");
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
            body: formData,
          });

          if (uploadRes.ok) {
            const uploadData = await uploadRes.json();
            imageUrl = uploadData.url;
            setAppIconUrl(imageUrl);
          }
        } catch (uploadErr) {
          console.error("Generated image upload failed:", uploadErr);
        }
      } else if (appIconPreview && !appIconUrl) {
        // User uploaded their own image
        setLaunchStatus("Uploading image...");
        try {
          const blob = await fetch(appIconPreview).then((r) => r.blob());
          const file = new File([blob], "token-image.png", { type: blob.type });
          const formData = new FormData();
          formData.append("file", file);

          const uploadRes = await fetch("/api/upload-image", {
            method: "POST",
            body: formData,
          });

          if (uploadRes.ok) {
            const uploadData = await uploadRes.json();
            imageUrl = uploadData.url;
            setAppIconUrl(imageUrl);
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
        appType === "Import existing app" && duneQueryIds.trim()
          ? duneQueryIds
              .split(",")
              .map((id) => id.trim())
              .filter(Boolean)
          : undefined;

      const isTemplateToken = appType === "Start from scratch" && !!template;
      const isSelfReferral =
        referrerWallet &&
        referrerWallet.toLowerCase() === creatorWallet.toLowerCase();
      const effectiveReferrer =
        referrerWallet && !isTemplateToken && !isSelfReferral
          ? referrerWallet
          : undefined;

      const deployResult = await deployToken({
        name: appName,
        symbol: tokenSymbol,
        userWalletAddress: creatorWallet,
        description: appIdea || undefined,
        socialMediaUrls: socialUrls.length > 0 ? socialUrls : undefined,
        imageUrl: imageUrl || undefined,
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
        creatorTwitterUserId: (twitterAccount as any)?.userId || undefined,
        tokenSource: appType === "Import existing app" ? "external" : "minidev",
        appUrl:
          appType === "Import existing app" && appUrl.trim()
            ? appUrl.trim()
            : undefined,
        duneQueryIds: parsedDuneQueryIds,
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

      if (appType === "Start from scratch") {
        setLaunchStatus("Saving your app idea...");

        const fullPrompt = getFullPrompt();

        const ideaRes = await fetch("/api/save-idea", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            tokenAddress,
            tokenName: appName,
            tokenSymbol,
            description: appIdea,
            appPrompt: fullPrompt,
            template,
            audience,
            creatorWallet,
            rewardRecipientWallet: rewardAddress || creatorWallet,
            creatorEmail: creatorEmail || undefined,
            imageUrl: imageUrl || undefined,
            website: tokenWebsite || undefined,
            twitter: tokenTwitter || undefined,
            telegram: tokenTelegram || undefined,
            farcaster: tokenFarcaster || undefined,
            theme: selectedTheme || undefined,
          }),
        });

        if (!ideaRes.ok) {
          const errData = await ideaRes.json().catch(() => ({}));
          console.error("Failed to save idea:", errData);
        }
      }

      // Success path actions
      setLaunching(false);
      setLaunchStatus("");
      setShowToast(true);

      // Reset form data
      setAppName("");
      setAppIdea("");
      setTokenSymbol("");
      setAppPrompt("");
      setAppIconPreview("");
      setAppIconUrl("");
      setTemplate("");
      setAudience("");
      setAppUrl("");
      setCategory("");
      setDuneQueryIds("");
      setAppType("Start from scratch");
      setActiveSection("none");

      // Redirect after showing the toast briefly
      setTimeout(() => {
        window.location.href = `https://tokens.fun/coin/${tokenAddress}`;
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

  if (!authenticated) {
    return (
      <div className="flex-1 flex items-center justify-center p-6 pt-20">
        <div className="max-w-md w-full bg-bg border border-border rounded-[2.5rem] p-10 text-center shadow-sm">
          <div className="w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center mx-auto mb-6">
            <IoIosWarning className="w-8 h-8 text-primary" />
          </div>
          <h3 className="text-xl font-bold text-text mb-2">Wallet Required</h3>
          <p className="text-sm text-text-muted mb-8">
            Please connect your wallet to access the token creation suite.
          </p>
          <button
            onClick={() => login()}
            className="w-full py-4 bg-primary text-white rounded-full font-bold shadow-lg hover:bg-primary-hover transition-all active:scale-95"
          >
            Connect Wallet
          </button>
        </div>
      </div>
    );
  }

  return (
    <header className="flex-1 flex flex-col items-center bg-bg overflow-y-auto custom-scrollbar relative">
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
                <h1 className="font-instrument-serif text-4xl sm:text-5xl md:text-6xl text-text">
                  Launch your onchain startup
                </h1>
                <p className="my-5 md:my-6 px-1 text-sm md:text-lg text-text-muted">
                  Set up your app, connect your socials, configure how you earn,
                  and create your token.
                </p>
              </div>
            </div>

            <div className="w-full max-w-4xl mx-auto px-4 md:px-8 mt-4 relative z-20">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <button
                  onClick={() => {
                    setAppType("Start from scratch");
                    setActiveSection("app");
                  }}
                  className="group relative flex flex-col items-center text-center gap-4 pt-10 pb-8 rounded-[3rem] select-none border border-border bg-bg-secondary hover:border-gray-400 transition-all duration-300"
                >
                  <div className="w-16 h-16 flex items-center justify-center rounded-3xl bg-bg border border-border">
                    <img
                      src="/images/start_from_scratch_icon.png"
                      alt="Start from scratch"
                      className="w-8 h-8 transition-all"
                    />
                  </div>
                  <div className="max-w-[280px]">
                    <h4 className="font-bold text-xl text-text transition-colors">
                      Start from scratch
                    </h4>
                    <p className="text-sm text-text-muted mt-3 leading-relaxed">
                      Launch with a pre-built template and generate your app for
                      free. Takes ~5mins.
                    </p>
                  </div>
                </button>

                <button
                  onClick={() => {
                    setAppType("Import existing app");
                    setActiveSection("app");
                  }}
                  className="group relative flex flex-col items-center text-center gap-4 pt-10 pb-8 rounded-[3rem] select-none border border-border bg-bg-secondary hover:border-gray-400 transition-all duration-300"
                >
                  <div className="w-16 h-16 flex items-center justify-center rounded-3xl bg-bg border border-border">
                    <img
                      src="/images/import_icon.png"
                      alt="Import existing app"
                      className="w-8 h-8"
                    />
                  </div>
                  <div className="max-w-[280px]">
                    <h4 className="font-bold text-xl text-text">
                      Import existing app
                    </h4>
                    <p className="text-sm text-text-muted mt-3 leading-relaxed">
                      Bring your live app, landing page, or demo and turn it
                      into an onchain startup.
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
                    <div className="relative z-10 flex-shrink-0 flex items-center justify-center w-[24px] h-[24px] rounded-full bg-bg border-2 border-border-light mt-[2px] overflow-hidden">
                      {isCompleted ? (
                        <div className="w-full h-full bg-border flex items-center justify-center">
                          <IoCheckmarkOutline className="w-3.5 h-3.5 text-text-muted" />
                        </div>
                      ) : isActive ? (
                        <div className="w-[8px] h-[8px] rounded-full bg-text-muted" />
                      ) : null}
                    </div>
                    <div className="flex flex-col mt-[4px]">
                      <span
                        className={`text-[12px] font-bold tracking-widest uppercase ${
                          isActive
                            ? "text-text"
                            : isCompleted
                              ? "text-text-muted"
                              : "text-text-muted/50"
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
            <main className="flex-1 max-w-3xl bg-bg md:bg-bg-secondary/20 md:border md:border-border rounded-[4rem] md:p-10 w-full shadow-sm">
              {activeSection === "app" && (
                <div className="space-y-6 animate-in slide-in-from-right-4 duration-300">
                  <div className="mb-8">
                    <h2 className="text-3xl font-bold mb-2 text-text">App</h2>
                    <p className="text-sm text-text-muted">
                      Give your startup a name, description, and configure
                      details for: {appType}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <FieldLabel label="App Name" required />
                    <input
                      id="field-appName"
                      type="text"
                      placeholder="e.g., My App"
                      value={appName}
                      onChange={(e) => setAppName(e.target.value)}
                      className="w-full px-4 py-3 bg-bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-text transition-all"
                    />
                  </div>

                  {appType === "Start from scratch" && (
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
                            { name: "Launchpad", icon: "/images/token.png" },
                          ].map((temp) => (
                            <button
                              key={temp.name}
                              onClick={() => setTemplate(temp.name)}
                              className={`flex items-center justify-center gap-2 px-6 py-3.5 min-w-[120px] text-sm font-medium rounded-full border transition-all ${
                                template === temp.name
                                  ? "bg-[#34C759]/10 border-primary text-primary"
                                  : "bg-bg-secondary border-border text-text-muted"
                              }`}
                            >
                              <img src={temp.icon} alt="" className="w-5 h-5" />
                              {temp.name}
                            </button>
                          ))}
                        </div>
                      </div>
                      {template && (
                        <>
                          <div className="space-y-1.5">
                            <FieldLabel label="App Prompt" required />
                            <textarea
                              id="field-appPrompt"
                              placeholder={`Describe your ${template} in detail`}
                              value={appPrompt}
                              onChange={(e) => setAppPrompt(e.target.value)}
                              rows={4}
                              className="w-full px-4 py-3 bg-bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-text resize-none"
                            />
                          </div>
                        </>
                      )}
                    </>
                  )}

                  {appType === "Import existing app" && (
                    <>
                      <div
                        className="space-y-1.5 relative"
                        id="field-category"
                        tabIndex={-1}
                      >
                        <FieldLabel label="Category" required />
                        <div
                          onClick={() => setIsCategoryOpen(!isCategoryOpen)}
                          className="w-full px-4 py-3 bg-bg-secondary border border-border rounded-2xl cursor-pointer flex justify-between items-center text-sm focus-within:ring-1 focus-within:ring-primary transition-all"
                        >
                          <span
                            className={
                              category ? "text-text" : "text-text-muted"
                            }
                          >
                            {category || "Select a category"}
                          </span>
                          <svg
                            className={`w-4 h-4 text-text transition-transform ${isCategoryOpen ? "rotate-180" : ""}`}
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
                          <div className="absolute top-full mt-2 w-full bg-bg border border-border rounded-2xl shadow-lg z-50 overflow-hidden max-h-60 overflow-y-auto">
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
                                className="px-4 py-3 hover:bg-bg-secondary cursor-pointer text-sm text-text"
                              >
                                {cat}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="space-y-1.5">
                        <FieldLabel label="App URL" required />
                        <input
                          id="field-appUrl"
                          type="url"
                          placeholder="https://yourapp.com"
                          value={appUrl}
                          onChange={(e) => setAppUrl(e.target.value)}
                          className="w-full px-4 py-3 bg-bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-text transition-all"
                        />
                      </div>
                    </>
                  )}

                  <div className="space-y-1.5">
                    <div className="flex justify-between">
                      <FieldLabel label="Description" required />
                      <span
                        className={`text-[10px] font-bold ${getWordCount(appIdea) > 10 ? "text-negative" : "text-text-muted"}`}
                      >
                        {getWordCount(appIdea)}/10 words
                      </span>
                    </div>
                    <input
                      id="field-appIdea"
                      type="text"
                      placeholder="Describe your app"
                      value={appIdea}
                      onChange={(e) => setAppIdea(e.target.value)}
                      className="w-full px-4 py-3 bg-bg-secondary border border-border focus:ring-1 focus:ring-primary rounded-2xl text-sm outline-none"
                    />
                  </div>

                  <div
                    className={`space-y-1.5 outline-none rounded-xl p-1 -m-1 transition-all ${
                      !audience
                        ? "focus:ring-1 focus:p-3 focus:ring-red-500"
                        : ""
                    }`}
                    id="field-audience"
                    tabIndex={-1}
                  >
                    <FieldLabel label="Audience" required />
                    <div className="flex flex-wrap gap-2">
                      {["Agents & Humans", "Agents Only"].map((aud) => (
                        <button
                          key={aud}
                          onClick={() => setAudience(aud)}
                          className={`flex items-center justify-center px-6 py-3.5 min-w-[120px] text-sm font-medium rounded-full border transition-all ${
                            audience === aud
                              ? "bg-[#34C759]/10 border-primary text-primary"
                              : "bg-bg-secondary border-border text-text-muted"
                          }`}
                        >
                          {aud}
                        </button>
                      ))}
                    </div>
                  </div>

                  {appType === "Start from scratch" && (
                    <div className="space-y-6">
                      <div className="space-y-1.5">
                        <FieldLabel label="Theme" required />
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
                            // { id: "emerald-abyss", label: "Emerald Abyss" },
                          ].map((theme) => (
                            <button
                              key={theme.id}
                              onClick={() => setSelectedTheme(theme.id)}
                              className={`px-4 py-3.5 text-sm font-medium rounded-full border transition-all ${
                                selectedTheme === theme.id
                                  ? "bg-[#34C759]/10 border-primary text-primary"
                                  : "bg-bg-secondary border-border text-text-muted"
                              }`}
                            >
                              {theme.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {selectedTheme && THEME_DETAILS[selectedTheme] && (
                        <div className="flex flex-col sm:flex-row gap-6 p-5 bg-bg-secondary border border-border rounded-2xl items-start sm:items-center">
                          <div className="flex-1 w-full">
                            <span className="text-xs font-bold text-text-muted uppercase tracking-wider mb-3 block">
                              Color Palette
                            </span>
                            <div className="flex w-full h-12 rounded-xl overflow-hidden border border-border shadow-sm">
                              <div
                                className="flex-1 relative group"
                                style={{
                                  backgroundColor:
                                    THEME_DETAILS[selectedTheme].colors.bg,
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
                                    THEME_DETAILS[selectedTheme].colors.fg,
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
                                    THEME_DETAILS[selectedTheme].colors.primary,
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
                                    THEME_DETAILS[selectedTheme].colors.border,
                                }}
                              >
                                <div className="opacity-0 group-hover:opacity-100 absolute inset-0 flex items-center justify-center bg-black/50 text-white text-[10px] font-bold transition-opacity">
                                  BRD
                                </div>
                              </div>
                            </div>
                          </div>
                          <div className="w-full sm:w-1/3 border-t sm:border-t-0 sm:border-l border-border pt-4 sm:pt-0 sm:pl-6">
                            <span className="text-xs font-bold text-text-muted uppercase tracking-wider mb-3 block">
                              Font Family
                            </span>
                            <div className="h-12 flex items-center px-4 bg-bg border border-border rounded-xl shadow-sm overflow-hidden">
                              <span
                                className="text-sm font-medium text-text truncate"
                                style={{
                                  fontFamily:
                                    THEME_DETAILS[selectedTheme].font.split(
                                      " / ",
                                    )[0],
                                }}
                              >
                                {THEME_DETAILS[selectedTheme].font}
                              </span>
                            </div>
                          </div>
                        </div>
                      )}

                      <div className="p-5 bg-info-50 border border-info-100 rounded-2xl flex items-start gap-4 text-info-700">
                        <IoInformationCircle className="w-6 h-6 mt-0.5 shrink-0 text-info-500" />
                        <div className="text-xs leading-relaxed font-medium">
                          <p className="mb-2">
                            Once your token hits $10K in trading volume, we'll
                            build and launch your app for you, automatically and
                            for free. Our AI is designed to build onchain apps
                            with monetisation built in.
                          </p>
                          <p>
                            Once your app preview is live, you'll connect Privy
                            (for login) and Supabase (for storage) to go fully
                            live.
                          </p>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {activeSection === "socials" && (
                <div className="space-y-6 animate-in slide-in-from-right-4 duration-300">
                  <div className="mb-8">
                    <h2 className="text-3xl font-bold mb-2 text-text">
                      Socials
                    </h2>
                    <p className="text-sm text-text-muted">
                      Connect your Twitter/X and any other channels. This is how
                      your early backers will find and follow you.
                    </p>
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between p-3 bg-bg-secondary/40 rounded-xl border border-border-light">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full flex items-center justify-center">
                          <img
                            src={"/images/farcaster.svg"}
                            className="rounded-full w-8 h-8"
                            alt="Farcaster"
                          />
                        </div>
                        <div>
                          <p className="text-sm font-medium text-text">
                            Farcaster
                          </p>
                          <p className="text-xs text-text-muted/60">
                            {farcasterAccount
                              ? `@${farcasterAccount.username || farcasterAccount.displayName}`
                              : "Not connected"}
                          </p>
                        </div>
                      </div>
                      {farcasterAccount ? (
                        <span className="px-4 py-2 text-primary text-xs font-bold">
                          Connected
                        </span>
                      ) : (
                        <button
                          onClick={() => linkFarcaster()}
                          className="px-4 py-2 text-purple-600 text-xs font-bold rounded-full hover:bg-purple-600/10 transition-colors"
                        >
                          Connect
                        </button>
                      )}
                    </div>

                    <div className="flex items-center justify-between p-3 bg-bg-secondary/40 rounded-xl border border-border-light">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full flex items-center justify-center">
                          <svg
                            className="w-4 h-4 text-text"
                            viewBox="0 0 24 24"
                            fill="currentColor"
                          >
                            <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                          </svg>
                        </div>
                        <div>
                          <p className="text-sm font-medium text-text">X</p>
                          <p className="text-xs text-text-muted/60">
                            {twitterAccount
                              ? `@${twitterAccount.username}`
                              : "Not connected"}
                          </p>
                        </div>
                      </div>
                      {twitterAccount ? (
                        <span className="px-4 py-2 text-text text-xs font-bold">
                          Connected
                        </span>
                      ) : (
                        <button
                          onClick={() => linkTwitter()}
                          className="px-4 py-2 text-text text-xs font-bold rounded-full hover:bg-black/10 transition-colors"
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
                    <h2 className="text-3xl font-bold mb-2 text-text">
                      Revenue
                    </h2>
                    <p className="text-sm text-text-muted">
                      Choose how your app makes money. This is built in, you
                      don't need to set up payments or integrate anything
                      separately.
                    </p>
                  </div>

                  {appType === "Start from scratch" ? (
                    <>
                      <div className="space-y-1.5">
                        <FieldLabel label="Fee Recipient" />
                        <input
                          type="text"
                          readOnly
                          value={creatorWallet}
                          className="w-full px-4 py-3 bg-bg-secondary/50 border border-border rounded-2xl font-medium text-sm text-text-subtle cursor-not-allowed"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <FieldLabel label="Token Revenue" />
                        <div className="grid grid-cols-3 gap-4">
                          <div className="p-3 bg-bg-secondary/40 border border-border rounded-2xl text-center">
                            <span className="text-xs text-text-muted block mb-1">
                              Creator
                            </span>
                            <span className="text-sm font-bold text-text">
                              40%
                            </span>
                          </div>
                          <div className="p-3 bg-bg-secondary/40 border border-border rounded-2xl text-center">
                            <span className="text-xs text-text-muted block mb-1">
                              MINI Buyback
                            </span>
                            <span className="text-sm font-bold text-text">
                              10%
                            </span>
                          </div>
                          <div className="p-3 bg-bg-secondary/40 border border-border rounded-2xl text-center">
                            <span className="text-xs text-text-muted block mb-1">
                              Platform
                            </span>
                            <span className="text-sm font-bold text-text">
                              50%
                            </span>
                          </div>
                        </div>
                        <p className="text-xs text-text-muted/50 mt-1">
                          Fee splits are set by the contract and cannot be
                          changed.
                        </p>
                      </div>

                      <div className="space-y-1.5">
                        <FieldLabel label="App Revenue" />
                        <div className="grid grid-cols-2 gap-4">
                          <div className="p-3 bg-bg-secondary/40 border border-border rounded-2xl text-center">
                            <span className="text-xs text-text-muted block mb-1">
                              Creator
                            </span>
                            <span className="text-sm font-bold text-text">
                              90%
                            </span>
                          </div>
                          <div className="p-3 bg-bg-secondary/40 border border-border rounded-2xl text-center">
                            <span className="text-xs text-text-muted block mb-1">
                              {tokenSymbol || "Token"} Buyback
                            </span>
                            <span className="text-sm font-bold text-text">
                              10%
                            </span>
                          </div>
                        </div>
                        <p className="text-xs text-text-muted/50 mt-1">
                          Fee splits are set by the contract and cannot be
                          changed.
                        </p>
                      </div>
                    </>
                  ) : (
                    <div className="space-y-1.5">
                      <FieldLabel label="Revenue Tracking" optional />
                      <input
                        type="text"
                        placeholder="e.g., 12345, 67890"
                        value={duneQueryIds}
                        onChange={(e) => setDuneQueryIds(e.target.value)}
                        className="w-full px-4 py-3 bg-bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-text transition-all"
                      />
                      <p className="text-xs text-text-muted/50 mt-1">
                        Paste your Dune query IDs to track app revenue
                        (comma-separated).
                      </p>
                    </div>
                  )}
                </div>
              )}

              {activeSection === "token" && (
                <div className="space-y-6 animate-in slide-in-from-right-4 duration-300">
                  <div className="mb-8">
                    <h2 className="text-3xl font-bold mb-2 text-text">Token</h2>
                    <p className="text-sm text-text-muted">
                      Your token is created alongside your app. Give it a name
                      and ticker.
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
                                : "bg-bg-secondary border-border text-text-muted"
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
                        className="w-full px-4 py-3 bg-bg-secondary/50 border border-border rounded-2xl font-medium text-sm text-text-subtle cursor-not-allowed"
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
                        className="w-full px-4 py-3 bg-bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-text transition-all"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <FieldLabel label="Token Image" />
                    <div className="flex items-start gap-4 p-4 bg-bg-secondary/40 border border-border border-dashed rounded-2xl">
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
                        <span className="text-[10px] font-bold text-text-muted uppercase">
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
                          <span className="text-[10px] font-bold text-text-muted uppercase">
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
                          className="w-20 h-20 flex items-center justify-center bg-bg border-2 border-dashed border-border rounded-xl hover:border-primary hover:bg-bg-tertiary transition-colors cursor-pointer"
                        >
                          <svg
                            className="w-5 h-5 text-text-muted"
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
                        <span className="text-[10px] font-bold text-text-muted uppercase">
                          Upload
                        </span>
                      </div>
                    </div>

                    {/* Remove uploaded image */}
                    {appIconPreview && (
                      <button
                        onClick={() => {
                          setAppIconPreview("");
                          setAppIconUrl("");
                          setUseGeneratedImage(true);
                        }}
                        className="text-negative text-[10px] font-bold uppercase tracking-widest"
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
                            className="px-3 py-2 bg-bg-secondary border border-border rounded-xl text-xs text-text"
                          />
                          <input
                            type="url"
                            placeholder="Twitter/X URL"
                            value={tokenTwitter}
                            onChange={(e) => setTokenTwitter(e.target.value)}
                            className="px-3 py-2 bg-bg-secondary border border-border rounded-xl text-xs text-text"
                          />
                          <input
                            type="url"
                            placeholder="Telegram URL"
                            value={tokenTelegram}
                            onChange={(e) => setTokenTelegram(e.target.value)}
                            className="px-3 py-2 bg-bg-secondary border border-border rounded-xl text-xs text-text"
                          />
                          <input
                            type="url"
                            placeholder="Farcaster URL"
                            value={tokenFarcaster}
                            onChange={(e) => setTokenFarcaster(e.target.value)}
                            className="px-3 py-2 bg-bg-secondary border border-border rounded-xl text-xs text-text"
                          />
                        </div>
                      </div>
                    )}

                    <SectionHeader
                      title="Initial Buy (optional)"
                      isOpen={showInitialBuy}
                      onToggle={() => setShowInitialBuy(!showInitialBuy)}
                    />
                    {showInitialBuy && (
                      <div className="pt-1 animate-in fade-in slide-in-from-top-2">
                        <input
                          type="number"
                          step="0.001"
                          min="0"
                          placeholder="ETH Amount"
                          value={devBuyAmount}
                          onChange={(e) => setDevBuyAmount(e.target.value)}
                          className="w-full px-4 py-3 bg-bg-secondary border border-border rounded-xl text-sm"
                        />
                      </div>
                    )}

                    <SectionHeader
                      title="Token Vesting (optional)"
                      isOpen={showVesting}
                      onToggle={() => setShowVesting(!showVesting)}
                    />
                    {showVesting && (
                      <div className="grid grid-cols-2 gap-3 pt-1 animate-in fade-in slide-in-from-top-2">
                        <input
                          type="number"
                          placeholder="e.g., 20"
                          value={vaultPercentage || ""}
                          onChange={(e) => {
                            setVaultPercentage(parseInt(e.target.value) || 0);
                            setEnableVault(true);
                          }}
                          className="px-4 py-3 bg-bg-secondary border border-border rounded-xl text-sm placeholder:text-text-muted"
                        />
                        <input
                          type="number"
                          placeholder="e.g., 30"
                          value={vaultLockupDays || ""}
                          onChange={(e) => {
                            setVaultLockupDays(parseInt(e.target.value) || 0);
                            setEnableVault(true);
                          }}
                          className="px-4 py-3 bg-bg-secondary border border-border rounded-xl text-sm placeholder:text-text-muted"
                        />
                        <p className="text-xs text-text-muted/50 col-span-2">
                          Vesting % of total supply &middot; Lockup in days (min
                          7)
                        </p>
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
                          className="w-full px-4 py-3 bg-bg-secondary border border-border rounded-xl text-xs font-mono"
                        />
                        <p className="text-xs text-text-muted/50">
                          Wallet that receives your share of trading fees (paid
                          in WETH).
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <FieldLabel label="Email" required />
                    <input
                      id="field-creatorEmail"
                      type="email"
                      placeholder="you@example.com"
                      value={creatorEmail}
                      onChange={(e) => setCreatorEmail(e.target.value)}
                      className="w-full px-4 py-3 bg-bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-text"
                    />
                    <p className="text-xs text-text-muted/50 mt-1">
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
                      className="w-full px-4 py-3 bg-bg-secondary/50 border border-border rounded-2xl font-medium text-sm text-text-subtle cursor-not-allowed mt-1.5"
                    />
                    <p className="text-xs text-text-muted/50 mt-1">
                      You will receive 40% of trading fees from this token.
                    </p>
                  </div>

                  <div className="space-y-4 pt-2">
                    {referralCode &&
                      referrerWallet &&
                      !(appType === "Start from scratch" && !!template) &&
                      !(
                        creatorWallet &&
                        referrerWallet.toLowerCase() ===
                          creatorWallet.toLowerCase()
                      ) && (
                        <div className="flex items-center gap-3 p-3 bg-primary/5 border border-primary/20 rounded-2xl">
                          <div className="w-2 h-2 bg-primary rounded-full shrink-0" />
                          <p className="text-sm text-text">
                            Referred by:{" "}
                            <span className="font-medium text-primary">
                              {referralCode}
                            </span>
                          </p>
                        </div>
                      )}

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
                        <p className="text-sm text-text">{launchStatus}</p>
                      </div>
                    )}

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
                        className="text-xs text-text-muted leading-relaxed cursor-pointer"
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
                      disabled={launching}
                      className={`w-full mt-4 py-4 text-xl bg-primary text-white rounded-full font-bold shadow-lg transition-all hover:bg-primary-hover active:scale-[0.98] ${
                        !appName ||
                        !tokenSymbol ||
                        !appIdea ||
                        !agreedToTerms ||
                        !network ||
                        !creatorEmail ||
                        !isCorrectNetwork ||
                        (appType === "Start from scratch" &&
                          (!appPrompt || !template || !audience)) ||
                        (appType === "Import existing app" && !appUrl)
                          ? "opacity-50"
                          : ""
                      }`}
                    >
                      {launching
                        ? deployTxHash
                          ? "Confirming..."
                          : "Deploying..."
                        : "Launch"}
                    </button>
                  </div>
                </div>
              )}

              {/* Back and Next Controls */}
              <div className="flex justify-between items-center mt-12 pt-6 border-t border-border">
                <button
                  onClick={handleBack}
                  className="flex items-center gap-2 text-text hover:text-primary transition-colors text-sm font-medium px-4 py-2 -ml-4"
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
                    className={`flex items-center gap-2 transition-colors text-sm font-medium px-4 py-2 -mr-4 cursor-pointer ${
                      !canProceed()
                        ? "opacity-50 text-text hover:text-text"
                        : "text-text hover:text-primary"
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
