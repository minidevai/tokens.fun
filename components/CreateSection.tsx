"use client";

import { useEffect, useState } from "react";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import { IoIosWarning } from "react-icons/io";
import { FieldLabel, SectionHeader } from "./create/FieldBits";
import { IoCheckmarkOutline } from "react-icons/io5";
import { FiCopy } from "react-icons/fi";
import { useTokenDeployment } from "@/hooks/useTokenDeployment";
import { useEnsureBaseNetwork } from "@/hooks/useEnsureBaseNetwork";

// Helper component for circular progress
const CircularProgress = ({ value }: { value: number }) => {
  const radius = 10;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (value / 100) * circumference;
  const isComplete = value === 100;

  return (
    <svg className="w-6 h-6 transform -rotate-90" viewBox="0 0 24 24">
      <circle
        className="text-border"
        strokeWidth="2"
        stroke="currentColor"
        fill="transparent"
        r={radius}
        cx="12"
        cy="12"
      />
      <circle
        className={`transition-all duration-500 ease-in-out ${isComplete ? "text-[#34C759]" : "text-primary"}`}
        strokeWidth="2"
        strokeDasharray={circumference}
        strokeDashoffset={strokeDashoffset}
        strokeLinecap="round"
        stroke="currentColor"
        fill="transparent"
        r={radius}
        cx="12"
        cy="12"
      />
    </svg>
  );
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
  const { isCorrectNetwork, isSwitching, switchError, retrySwitchNetwork } =
    useEnsureBaseNetwork();

  // Navigation state (Sectioned layout)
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

  // Progress Calculations
  const getAppProgress = () => {
    let total = 5;
    let filled = 0;
    if (appName) filled++;
    if (appIdea) filled++;
    if (audience) filled++;

    if (appType === "Start from scratch") {
      if (template) filled++;
      if (appPrompt) filled++;
    } else {
      if (category) filled++;
      if (appUrl) filled++;
    }
    return Math.min(100, (filled / total) * 100);
  };

  const getSocialsProgress = () => {
    return farcasterAccount || twitterAccount ? 100 : 0;
  };

  const getRevenueProgress = () => {
    if (appType === "Start from scratch") {
      // Fee structure is fixed by the contract, so revenue is always "complete" for scratch
      return creatorWallet ? 100 : 0;
    } else {
      return duneQueryIds ? 100 : 0;
    }
  };

  const getTokenProgress = () => {
    let total = 3;
    let filled = 0;
    if (network) filled++;
    if (appName) filled++;
    if (tokenSymbol) filled++;
    return (filled / total) * 100;
  };

  const appProgress = getAppProgress();
  const socialsProgress = getSocialsProgress();
  const revenueProgress = getRevenueProgress();
  const tokenProgress = getTokenProgress();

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
      // Step 1: Upload image to Cloudinary if local preview exists but no URL yet
      let imageUrl = appIconUrl;
      if (appIconPreview && !appIconUrl) {
        setLaunchStatus("Uploading image...");
        try {
          // Convert base64 to File for upload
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
          // Non-critical: if upload fails, proceed without image
        } catch (uploadErr) {
          console.error("Image upload failed:", uploadErr);
        }
      }

      // Step 2: Deploy token on-chain (user signs tx, pays gas)
      setLaunchStatus(
        "Deploying token on Base... Please confirm in your wallet.",
      );

      const socialUrls: string[] = [];
      if (tokenWebsite) socialUrls.push(tokenWebsite);
      if (tokenTwitter) socialUrls.push(tokenTwitter);
      if (tokenTelegram) socialUrls.push(tokenTelegram);
      if (tokenFarcaster) socialUrls.push(tokenFarcaster);

      // Parse Dune query IDs for import mode
      const parsedDuneQueryIds =
        appType === "Import existing app" && duneQueryIds.trim()
          ? duneQueryIds
              .split(",")
              .map((id) => id.trim())
              .filter(Boolean)
          : undefined;

      // Determine effective referrer: block self-referral and exclude template tokens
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

      // Step 3: Save idea to minidev backend (skip for import apps)
      if (appType === "Start from scratch") {
        setLaunchStatus("Saving your app idea...");

        const minidevApiUrl =
          process.env.NEXT_PUBLIC_MINIDEV_INTERNAL_API_URL ||
          "https://api.minidev.fun";
        const minidevApiKey =
          process.env.NEXT_PUBLIC_MINIDEV_INTERNAL_API_KEY || "";

        const fullPrompt = getFullPrompt();

        const ideaRes = await fetch(`${minidevApiUrl}/api/internal/idea`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-internal-api-key": minidevApiKey,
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

  // Common Header for sections
  const SectionTopHeader = ({ title }: { title: string }) => (
    <div className="flex items-center gap-4 mb-8">
      <button
        onClick={() => setActiveSection("none")}
        className="p-3 bg-bg-secondary border border-border rounded-full hover:bg-bg-tertiary transition-colors"
      >
        <svg
          className="w-5 h-5 text-text"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M10 19l-7-7m0 0l7-7m-7 7h18"
          />
        </svg>
      </button>
      <h2 className="text-2xl font-bold text-text">{title}</h2>
    </div>
  );

  return (
    <header className="flex-1 flex flex-col items-center bg-bg overflow-y-auto custom-scrollbar">
      {step === "create-token" ? (
        <div className="w-full justify-center">
          {activeSection === "none" && (
            <>
              <div className="w-full">
                <div className="relative overflow-hidden backdrop-blur-lg h-[30vh] flex justify-center items-center">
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
                    <h1 className="font-title font-bold text-3xl sm:text-4xl md:text-[2.75rem]">
                      Launch your onchain startup
                    </h1>
                    <p className="my-5 md:my-6 px-1 text-sm md:text-lg text-text-muted">
                      Set up your app, connect your socials, configure how you
                      earn, and create your token.{" "}
                      <br className="hidden md:block" />
                      Takes less than 5 minutes.
                    </p>
                  </div>
                </div>
              </div>

              <div className="w-full max-w-2xl mx-auto space-y-4 px-4 md:px-0 sm:px-8 pt-4 md:pt-6 pb-8">
                {/* Section Cards */}
                {[
                  {
                    id: "app",
                    name: "App",
                    subtitle:
                      "Give your startup a name, description, and choose a template or import your own.",
                    progress: appProgress,
                  },
                  {
                    id: "socials",
                    name: "Socials",
                    subtitle:
                      "Connect your Twitter/X and any other channels. This is how your early backers will find and follow you.",
                    progress: socialsProgress,
                  },
                  {
                    id: "revenue",
                    name: "Revenue",
                    subtitle:
                      "Choose how your app makes money. This is built in, you don't need to set up payments or integrate anything separately.",
                    progress: revenueProgress,
                  },
                  {
                    id: "token",
                    name: "Token",
                    subtitle:
                      "Your token is created alongside your app. Give it a name and ticker.",
                    progress: tokenProgress,
                  },
                ].map((sec) => (
                  <button
                    key={sec.id}
                    onClick={() => setActiveSection(sec.id as any)}
                    className="w-full flex items-center justify-between p-6 bg-bg-secondary border border-border rounded-3xl hover:border-gray-400 transition-all group"
                  >
                    <div className="font-bold max-w-xl text-start text-lg text-text leading-snug">
                      {sec.name}
                      <br />
                      <span className="font-normal text-[0.825rem] text-text-muted">
                        {sec.subtitle}
                      </span>
                    </div>
                    <CircularProgress value={sec.progress} />
                  </button>
                ))}

                {/* Referral Banner */}
                {referralCode &&
                  referrerWallet &&
                  !(appType === "Start from scratch" && !!template) &&
                  !(
                    creatorWallet &&
                    referrerWallet.toLowerCase() === creatorWallet.toLowerCase()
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

                {/* Network Warning */}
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

                {/* Error Display */}
                {(launchError || deployError) && (
                  <div className="p-4 bg-red-50 border border-red-200 rounded-2xl">
                    <p className="text-sm text-red-700">
                      {launchError || deployError}
                    </p>
                  </div>
                )}

                {/* Deployment Status */}
                {launching && launchStatus && (
                  <div className="flex items-center gap-3 p-4 bg-blue-50 border border-blue-200 rounded-2xl">
                    <div className="w-4 h-4 border-2 border-blue-500 border-t-transparent rounded-full animate-spin shrink-0" />
                    <p className="text-sm text-blue-700">{launchStatus}</p>
                  </div>
                )}

                {/* Terms & Action */}
                <div className="space-y-4 pt-6">
                  <div className="flex items-start gap-3 text-left w-full">
                    <input
                      type="checkbox"
                      id="terms-checkbox"
                      checked={agreedToTerms}
                      onChange={(e) => setAgreedToTerms(e.target.checked)}
                      className="mt-1 h-4 w-4 accent-primary cursor-pointer"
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
                    className="w-full py-4 text-xl bg-primary text-white rounded-full font-bold shadow-lg transition-all hover:bg-primary-hover disabled:opacity-20 active:scale-[0.98]"
                  >
                    {launching
                      ? deployTxHash
                        ? "Confirming..."
                        : "Deploying..."
                      : "Launch"}
                  </button>
                </div>
              </div>
            </>
          )}
          <div className="max-w-2xl px-4 md:px-0 mx-auto w-full">
            {activeSection === "app" && (
              <div className="bg-bg py-8 px-1 lg:px-0 pt-10 space-y-6 animate-in slide-in-from-right-4 duration-300">
                <SectionTopHeader title="App" />

                {/* App Type */}
                <div className="space-y-1.5">
                  <FieldLabel label="App Type" required />
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {[
                      {
                        name: "Start from scratch",
                        description:
                          "Launch with a pre-built template and generate your app for free.",
                        icon: "/images/start_from_scratch_icon.png",
                      },
                      {
                        name: "Import existing app",
                        description:
                          "Bring your live app, landing page, or demo and turn it into an onchain startup.",
                        icon: "/images/import_icon.png",
                      },
                    ].map((app) => {
                      const isSelected = appType === app.name;
                      return (
                        <button
                          key={app.name}
                          onClick={() => setAppType(app.name)}
                          className={`group relative flex flex-col items-center text-center gap-4 pt-8 pb-6 rounded-[3rem] select-none border transition-all duration-300 ${
                            isSelected
                              ? "bg-[#34C759]/10 border-primary"
                              : "bg-bg-secondary border-border hover:border-text-muted/30"
                          }`}
                        >
                          <div
                            className={`w-12 h-12 flex items-center justify-center rounded-2xl transition-colors ${isSelected ? "bg-primary" : "bg-bg border border-border"}`}
                          >
                            <img
                              src={app.icon}
                              alt={app.name}
                              className={`w-[1.65rem] h-[1.65rem] transition-all ${isSelected ? "brightness-0 invert-[1]" : ""}`}
                            />
                          </div>
                          <div className="max-w-[240px]">
                            <h4
                              className={`font-bold text-lg ${isSelected ? "text-primary" : "text-text"}`}
                            >
                              {app.name}
                            </h4>
                            <p className="text-sm text-text-muted mt-2 leading-relaxed">
                              {app.description}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* App Name */}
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
                        {[{ name: "Launchpad", icon: "/images/token.png" }].map(
                          (temp) => (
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
                          ),
                        )}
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
                              onChange={(e) => setPrivyAppId(e.target.value)}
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
                          className={category ? "text-text" : "text-text-muted"}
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

                {/* Audience */}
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

                {/* Theme Selection - only for Start from scratch */}
                {appType === "Start from scratch" && (
                  <div className="space-y-1.5">
                    <FieldLabel label="Theme" required />
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                      {[
                        { id: "neo-brutalism", label: "Neo Brutalism" },
                        { id: "minimalist-modern", label: "Minimalist Modern" },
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

                <button
                  onClick={() => setActiveSection("none")}
                  className="w-full mt-6 py-4 bg-primary text-white rounded-full font-bold shadow-lg transition-all hover:bg-primary-hover active:scale-[0.98]"
                >
                  Save App Details
                </button>
              </div>
            )}

            {activeSection === "socials" && (
              <div className="bg-bg py-8 px-1 lg:px-0 pt-10 space-y-6 animate-in slide-in-from-right-4 duration-300">
                <SectionTopHeader title="Socials" />

                <div className="space-y-3">
                  {/* Farcaster */}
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

                  {/* Twitter */}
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

                <button
                  onClick={() => setActiveSection("none")}
                  className="w-full mt-6 py-4 bg-primary text-white rounded-full font-bold shadow-lg transition-all hover:bg-primary-hover active:scale-[0.98]"
                >
                  Save Socials
                </button>
              </div>
            )}

            {activeSection === "revenue" && (
              <div className="bg-bg py-8 px-1 lg:px-0 pt-10 space-y-6 animate-in slide-in-from-right-4 duration-300">
                <SectionTopHeader title="Revenue" />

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

                <button
                  onClick={() => setActiveSection("none")}
                  className="w-full mt-6 py-4 bg-primary text-white rounded-full font-bold shadow-lg transition-all hover:bg-primary-hover active:scale-[0.98]"
                >
                  Save Revenue Details
                </button>
              </div>
            )}

            {activeSection === "token" && (
              <div className="bg-bg py-8 px-1 lg:px-0 pt-10 space-y-6 animate-in slide-in-from-right-4 duration-300">
                <SectionTopHeader title="Token" />

                <div className="space-y-1.5">
                  <FieldLabel label="Network" required />
                  <div className="flex flex-wrap gap-2">
                    {[{ name: "Base", icon: "/images/base.png" }].map((net) => (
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
                    ))}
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
                        Wallet that receives your share of trading fees (paid in
                        WETH).
                      </p>
                    </div>
                  )}
                </div>

                {/* Email for Updates */}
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

                <button
                  onClick={() => setActiveSection("none")}
                  className="w-full mt-6 py-4 bg-primary text-white rounded-full font-bold shadow-lg transition-all hover:bg-primary-hover active:scale-[0.98]"
                >
                  Save Token Details
                </button>
              </div>
            )}
          </div>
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
                <>
                  <div className="flex items-center mt-5 gap-2 w-full max-w-md">
                    <code className="flex-1 text-xs text-foreground px-4 py-3 rounded-2xl border border-border break-all font-mono text-left">
                      {deployedTokenAddress}
                    </code>
                    <button
                      onClick={() => copyToClipboard(deployedTokenAddress)}
                      className="p-3 border border-border rounded-xl hover:bg-gray-100 transition-colors shrink-0"
                    >
                      {copiedURL ? (
                        <IoCheckmarkOutline className="w-4 h-4 text-primary" />
                      ) : (
                        <FiCopy className="w-4 h-4 text-foreground" />
                      )}
                    </button>
                  </div>
                  <a
                    href={`https://basescan.org/token/${deployedTokenAddress}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 text-xs text-primary hover:underline"
                  >
                    View on BaseScan
                  </a>
                </>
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
