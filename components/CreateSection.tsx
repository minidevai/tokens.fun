"use client";

import { useEffect, useState } from "react";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import { IoIosWarning } from "react-icons/io";
import { FieldLabel, SectionHeader } from "./create/FieldBits";
import { IoCheckmarkOutline } from "react-icons/io5";
import { FiCopy } from "react-icons/fi";
import { useTokenDeployment } from "@/hooks/useTokenDeployment";
import { useEnsureBaseNetwork } from "@/hooks/useEnsureBaseNetwork";
import { FiArrowUpRight } from "react-icons/fi";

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
  const { isCorrectNetwork, isSwitching, switchError, retrySwitchNetwork } =
    useEnsureBaseNetwork();

  // Navigation state (Wizard layout)
  const [step, setStep] = useState<"create-token" | "success">("create-token");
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

  useEffect(() => {
    window.scrollTo({
      top: 0,
      behavior: "instant",
    });
  }, [step]);

  // App Section State
  const [appType, setAppType] = useState("Start from scratch");
  const [appName, setAppName] = useState("");
  const [appIdea, setAppIdea] = useState("");
  const [audience, setAudience] = useState("");

  // App Section: Scratch
  const [template, setTemplate] = useState("");
  const [appPrompt, setAppPrompt] = useState("");
  const [selectedTheme, setSelectedTheme] = useState("neo-brutalism");

  // App Section: Import
  const [category, setCategory] = useState("");
  const [isCategoryOpen, setIsCategoryOpen] = useState(false);
  const [appUrl, setAppUrl] = useState("");

  // Token Section State
  const [network, setNetwork] = useState("Base");
  const [tokenSymbol, setTokenSymbol] = useState("");
  const [appIconPreview, setAppIconPreview] = useState("");
  const [appIconUrl, setAppIconUrl] = useState("");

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
  const [rewardToken, setRewardToken] = useState<"WETH" | "TOKEN" | "BOTH">(
    "WETH",
  );
  const [rewardPercentage, setRewardPercentage] = useState("100");

  const [creatorWallet, setCreatorWallet] = useState("");
  const [creatorEmail, setCreatorEmail] = useState("");

  // Privy App ID for launchpad deployments
  const [privyAppId, setPrivyAppId] = useState("");

  const [copiedURL, setCopiedURL] = useState(false);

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

  // Launch state
  const [launching, setLaunching] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [launchStatus, setLaunchStatus] = useState("");
  const [deployedTokenAddress, setDeployedTokenAddress] = useState("");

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

  const copyToClipboard = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedURL(true);
      setTimeout(() => setCopiedURL(false), 1500);
    } catch (error) {
      console.error("Copy failed:", error);
    }
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setAppIconPreview(reader.result as string);
        setAppIconUrl(""); // Reset URL so it gets re-uploaded on launch
      };
      reader.readAsDataURL(file);
    }
  };

  const getWordCount = (str: string) =>
    str.trim() === "" ? 0 : str.trim().split(/\s+/).length;

  // Validation Check before proceeding to next section
  const canProceed = () => {
    if (activeSection === "app") {
      if (!appName || !appIdea || !audience) return false;
      if (appType === "Start from scratch") {
        if (!template || !appPrompt) return false;
        if (template === "Launchpad" && !privyAppId) return false;
      } else {
        if (!category || !appUrl) return false;
      }
    }
    // Socials and Revenue don't have hard blocks
    return true;
  };

  const handleNext = () => {
    if (!canProceed()) return;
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

    if (!isCorrectNetwork) {
      setLaunchError("Please switch to Base network to deploy your token.");
      return;
    }

    setLaunching(true);
    setLaunchError(null);
    clearError();

    try {
      let imageUrl = appIconUrl;
      if (appIconPreview && !appIconUrl) {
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
      setDeployedTokenAddress(tokenAddress);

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
            privyAppId: privyAppId || undefined,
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
          setLaunchError(
            `Token deployed but failed to save app idea: ${errData.error || "Unknown error"}. Your token is live at ${tokenAddress}.`,
          );
          setStep("success");
          setLaunching(false);
          setLaunchStatus("");
          return;
        }
      }

      // Reset form
      setAppName("");
      setAppIdea("");
      setAppPrompt("");
      setAppIconPreview("");
      setAppIconUrl("");
      setNetwork("Base");
      setTemplate("");
      setAudience("");
      setAppUrl("");
      setCategory("");
      setDuneQueryIds("");
      setAppType("Start from scratch");
      setPrivyAppId("");
      setTokenSymbol("");
      setEnableVault(false);
      setVaultPercentage(20);
      setVaultLockupDays(30);
      setVaultVestingDays(0);
      setShowMetadata(false);
      setTokenWebsite("");
      setTokenTwitter("");
      setTokenTelegram("");
      setTokenFarcaster("");
      setCreatorWallet("");
      setCreatorEmail("");
      setAgreedToTerms(false);
      setLaunchError(null);
      setLaunchStatus("");
      setStep("success");
      setActiveSection("none");
    } catch (error) {
      console.error("Launch failed:", error);
      setLaunchError(
        error instanceof Error
          ? error.message
          : "Launch failed. Please try again.",
      );
      setLaunchStatus("");
    } finally {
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
    <header className="flex-1 flex flex-col items-center bg-bg overflow-y-auto custom-scrollbar">
      {step === "create-token" ? (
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
                    Set up your app, connect your socials, configure how you
                    earn, and create your token.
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
                        Launch with a pre-built template and generate your app
                        for free. Takes ~5mins.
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
                        type="text"
                        placeholder="e.g., My App"
                        value={appName}
                        onChange={(e) => setAppName(e.target.value)}
                        className="w-full px-4 py-3 bg-bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-text transition-all"
                      />
                    </div>

                    {appType === "Start from scratch" && (
                      <>
                        <div className="space-y-1.5">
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
                                <img
                                  src={temp.icon}
                                  alt=""
                                  className="w-5 h-5"
                                />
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
                                placeholder={`Describe your ${template} in detail`}
                                value={appPrompt}
                                onChange={(e) => setAppPrompt(e.target.value)}
                                rows={4}
                                className="w-full px-4 py-3 bg-bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-text resize-none"
                              />
                            </div>

                            {template === "Launchpad" && (
                              <div className="space-y-1.5">
                                <FieldLabel label="Privy App ID" required />
                                <input
                                  type="text"
                                  placeholder="e.g., clxxxxxxxxxxxxxxxxx"
                                  value={privyAppId}
                                  onChange={(e) =>
                                    setPrivyAppId(e.target.value)
                                  }
                                  className="w-full px-4 py-3 bg-bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-text transition-all"
                                />
                                <p className="text-xs text-text-muted/50 mt-1">
                                  Create a Privy app at{" "}
                                  <a
                                    href="https://dashboard.privy.io"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-primary hover:underline"
                                  >
                                    dashboard.privy.io
                                  </a>{" "}
                                  and paste the App ID here. This is used for
                                  authentication on your deployed launchpad.
                                </p>
                              </div>
                            )}
                          </>
                        )}
                      </>
                    )}

                    {appType === "Import existing app" && (
                      <>
                        <div className="space-y-1.5 relative">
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
                        type="text"
                        placeholder="Describe your app"
                        value={appIdea}
                        onChange={(e) => setAppIdea(e.target.value)}
                        className="w-full px-4 py-3 bg-bg-secondary border border-border focus:ring-1 focus:ring-primary rounded-2xl text-sm outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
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
                      <div className="space-y-1.5">
                        <FieldLabel label="Theme" required />
                        <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                          {[
                            { id: "neo-brutalism", label: "Neo Brutalism" },
                            {
                              id: "minimalist-modern",
                              label: "Minimalist Modern",
                            },
                            { id: "trusted-blue", label: "Trusted Blue" },
                            { id: "minidev-sunset", label: "Minidev Sunset" },
                            { id: "cyberpunk-neon", label: "Cyberpunk Neon" },
                            { id: "emerald-abyss", label: "Emerald Abyss" },
                          ].map((theme) => (
                            <button
                              key={theme.id}
                              onClick={() => setSelectedTheme(theme.id)}
                              className={`px-4 py-3 text-sm font-medium rounded-full border transition-all ${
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
                        Connect your Twitter/X and any other channels. This is
                        how your early backers will find and follow you.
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
                            <p className="text-sm font-medium text-text">
                              Twitter / X
                            </p>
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
                          <FieldLabel label="Fee Structure" />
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
                                Buyback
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
                      <h2 className="text-3xl font-bold mb-2 text-text">
                        Token
                      </h2>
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

                    <div className="space-y-1.5">
                      <FieldLabel label="Image" optional />
                      <div className="flex items-center gap-4 p-4 bg-bg-secondary/40 border border-border border-dashed rounded-2xl">
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleImageChange}
                          className="hidden"
                          id="section-upload"
                        />
                        <label
                          htmlFor="section-upload"
                          className={`${appIconPreview ? "px-2" : "px-4"} ${appIconPreview ? "py-2" : "py-12"} bg-bg border border-border rounded-xl text-xs font-bold cursor-pointer hover:bg-bg-tertiary transition-colors`}
                        >
                          {!appIconPreview && <>Upload Image</>}
                          {appIconPreview && (
                            <img
                              src={appIconPreview}
                              className="w-24 h-24 rounded-lg object-cover"
                              alt="preview"
                            />
                          )}
                        </label>
                        {appIconPreview && (
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => {
                                setAppIconPreview("");
                                setAppIconUrl("");
                              }}
                              className="text-negative text-xs font-bold uppercase"
                            >
                              Remove
                            </button>
                          </div>
                        )}
                      </div>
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
                              onChange={(e) =>
                                setTokenFarcaster(e.target.value)
                              }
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
                            Vesting % of total supply &middot; Lockup in days
                            (min 7)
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

                    <div className="space-y-4 pt-8">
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
                        <div className="flex items-center gap-3 p-4 bg-amber-50 border border-amber-200 rounded-2xl">
                          <IoIosWarning className="w-5 h-5 text-amber-500 shrink-0" />
                          <div className="flex-1">
                            <p className="text-sm font-medium text-amber-800">
                              Wrong network
                            </p>
                            <p className="text-xs text-amber-600">
                              Please switch to Base to deploy your token.
                            </p>
                          </div>
                          <button
                            onClick={retrySwitchNetwork}
                            disabled={isSwitching}
                            className="px-4 py-2 text-xs font-bold text-amber-700 bg-amber-100 rounded-full hover:bg-amber-200 transition-colors"
                          >
                            {isSwitching ? "Switching..." : "Switch"}
                          </button>
                        </div>
                      )}

                      {(launchError || deployError) && (
                        <div className="p-4 bg-red-50 border border-red-200 rounded-2xl">
                          <p className="text-sm text-red-700">
                            {launchError || deployError}
                          </p>
                        </div>
                      )}

                      {launching && launchStatus && (
                        <div className="flex items-center gap-3 p-4 bg-blue-50 border border-blue-200 rounded-2xl">
                          <div className="w-4 h-4 border-2 border-blue-500 border-t-transparent rounded-full animate-spin shrink-0" />
                          <p className="text-sm text-blue-700">
                            {launchStatus}
                          </p>
                        </div>
                      )}

                      <div className="flex items-start gap-3 text-left w-full mt-4">
                        <input
                          type="checkbox"
                          id="terms-checkbox"
                          checked={agreedToTerms}
                          onChange={(e) => setAgreedToTerms(e.target.checked)}
                          className="mt-1 h-4 w-4 accent-primary cursor-pointer shrink-0"
                        />
                        <label
                          htmlFor="terms-checkbox"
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
                        disabled={
                          launching ||
                          !appName ||
                          !tokenSymbol ||
                          !appIdea ||
                          !agreedToTerms ||
                          !network ||
                          !creatorEmail ||
                          !isCorrectNetwork ||
                          (appType === "Start from scratch" &&
                            (!appPrompt || !template || !audience)) ||
                          (appType === "Start from scratch" &&
                            template === "Launchpad" &&
                            !privyAppId) ||
                          (appType === "Import existing app" && !appUrl)
                        }
                        className="w-full mt-4 py-4 text-xl bg-primary text-white rounded-full font-bold shadow-lg transition-all hover:bg-primary-hover disabled:opacity-20 active:scale-[0.98]"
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
                      disabled={!canProceed()}
                      className="flex items-center gap-2 text-text hover:text-primary transition-colors text-sm font-medium px-4 py-2 -mr-4 disabled:opacity-30 disabled:hover:text-text cursor-pointer disabled:cursor-not-allowed"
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
      ) : (
        /* Success State */
        <div className="max-w-2xl w-full space-y-8">
          <div className="bg-bg p-8 pt-10 space-y-6">
            <div className="py-12 flex flex-col items-center text-center animate-in zoom-in-95 duration-500">
              <div className="w-20 h-20 bg-success-50 rounded-full flex items-center justify-center border border-success-100 mb-6">
                <svg
                  className="w-10 h-10 text-primary"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={3}
                    d="M5 13l4 4L19 7"
                  />
                </svg>
              </div>
              <h2 className="text-3xl font-bold text-text">
                Launched Successfully
              </h2>
              <p className="text-text-muted mt-2 max-w-md">
                Your token has been deployed. The app will be generated once
                your token hits the volume threshold.
              </p>

              {launchError && (
                <div className="mt-3 p-3 bg-amber-50 border border-amber-200 rounded-2xl w-full">
                  <p className="text-xs text-amber-700">{launchError}</p>
                </div>
              )}

              {deployedTokenAddress && (
                <div className="flex flex-col gap-4 mt-6 w-full max-w-md">
                  {/* URL Copy Card */}
                  <div className="group relative flex items-center bg-bg-secondary border border-border rounded-2xl p-1.5 transition-all hover:border-gray-400">
                    <code className="flex-1 text-[13px] text-text-muted px-3 py-2 break-all font-mono leading-relaxed">
                      tokens.fun/coin/{deployedTokenAddress}
                    </code>

                    <button
                      onClick={() =>
                        copyToClipboard(
                          `tokens.fun/coin/${deployedTokenAddress}`,
                        )
                      }
                      className="flex items-center gap-2 px-4 py-2 bg-white border border-border rounded-xl text-xs font-semibold shadow-sm hover:bg-gray-50 active:scale-95 transition-all shrink-0"
                    >
                      {copiedURL ? (
                        <>
                          <IoCheckmarkOutline className="w-4 h-4 text-green-500" />
                          <span className="text-green-500">Copied</span>
                        </>
                      ) : (
                        <>
                          <FiCopy className="w-4 h-4 text-text" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* External Action Links */}
                  <div className="flex items-center justify-center gap-4 pt-2 px-1">
                    <a
                      href={`https://tokens.fun/coin/${deployedTokenAddress}`}
                      className="flex items-center gap-1.5 text-xs font-medium text-primary hover:opacity-80 transition-opacity"
                    >
                      <span>View on tokens.fun</span>
                      <FiArrowUpRight className="w-3 h-3" />
                    </a>
                    <div className="h-3 w-[1px] bg-border" /> {/* Separator */}
                    <a
                      href={`https://basescan.org/token/${deployedTokenAddress}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1.5 text-xs font-medium text-text-muted hover:text-text transition-colors"
                    >
                      <span>View on BaseScan</span>
                      <FiArrowUpRight className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              )}

              <button
                onClick={() => {
                  setStep("create-token");
                  setDeployedTokenAddress("");
                  setLaunchError(null);
                  setActiveSection("none");
                }}
                className="mt-6 px-8 py-3 bg-bg-secondary border border-border rounded-full font-bold text-sm hover:bg-bg-tertiary transition-colors"
              >
                Create Another
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
