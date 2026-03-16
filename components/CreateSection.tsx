"use client";

import { useEffect, useState } from "react";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import { IoIosWarning } from "react-icons/io";
import { FieldLabel, SectionHeader } from "./create/FieldBits";
import { IoCheckmarkOutline } from "react-icons/io5";
import { FiCopy } from "react-icons/fi";
import { useTokenDeployment } from "@/hooks/useTokenDeployment";
import { useEnsureBaseNetwork } from "@/hooks/useEnsureBaseNetwork";

export default function CreateSection({ referralCode }: { referralCode?: string }) {
  const { authenticated, login, user, linkFarcaster, linkTwitter } = usePrivy();
  const { wallets } = useWallets();
  const { deployToken, txHash: deployTxHash, error: deployError, clearError } = useTokenDeployment();
  const { isCorrectNetwork, isSwitching, switchError, retrySwitchNetwork } = useEnsureBaseNetwork();

  // Navigation state (Original Modal Logic)
  const [step, setStep] = useState<"create-token" | "success">("create-token");
  const [agreedToTerms, setAgreedToTerms] = useState(false);

  // Original Modal Content State
  const [appIdea, setAppIdea] = useState("");
  const [appPrompt, setAppPrompt] = useState("");
  const [appIconPreview, setAppIconPreview] = useState(""); // local preview (base64)
  const [appIconUrl, setAppIconUrl] = useState(""); // uploaded Cloudinary URL
  const [tokenName, setTokenName] = useState("");
  const [tokenSymbol, setTokenSymbol] = useState("");

  // Mode toggle: "minidev" (build with minidev) or "external" (already have an app)
  const [mode, setMode] = useState<"minidev" | "external">("minidev");

  // External app fields
  const [appUrl, setAppUrl] = useState("");
  const [duneQueryIds, setDuneQueryIds] = useState("");

  // New Toggle States
  const [network, setNetwork] = useState("Base");
  const [template, setTemplate] = useState("");
  const [audience, setAudience] = useState("");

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

  // Original Vault/Config State
  const [enableVault, setEnableVault] = useState(false);
  const [vaultPercentage, setVaultPercentage] = useState(20);
  const [vaultLockupDays, setVaultLockupDays] = useState(30);
  const [vaultVestingDays, setVaultVestingDays] = useState(0);

  // Original Social/Metadata State
  const [showMetadata, setShowMetadata] = useState(false);
  const [showInitialBuy, setShowInitialBuy] = useState(false);
  const [devBuyAmount, setDevBuyAmount] = useState("0.01");
  const [showVesting, setShowVesting] = useState(false);
  const [showRewards, setShowRewards] = useState(false);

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

  // Derive connected social accounts from Privy user
  const farcasterAccount = user?.linkedAccounts?.find(
    (account: any) => account.type === "farcaster"
  ) as { type: string; username?: string; displayName?: string; pfp?: string; fid?: number } | undefined;

  const twitterAccount = user?.linkedAccounts?.find(
    (account: any) => account.type === "twitter_oauth"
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
          const blob = await fetch(appIconPreview).then(r => r.blob());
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
      setLaunchStatus("Deploying token on Base... Please confirm in your wallet.");

      const socialUrls: string[] = [];
      if (tokenWebsite) socialUrls.push(tokenWebsite);
      if (tokenTwitter) socialUrls.push(tokenTwitter);
      if (tokenTelegram) socialUrls.push(tokenTelegram);
      if (tokenFarcaster) socialUrls.push(tokenFarcaster);

      // Parse Dune query IDs for external mode
      const parsedDuneQueryIds = mode === "external" && duneQueryIds.trim()
        ? duneQueryIds.split(",").map((id) => id.trim()).filter(Boolean)
        : undefined;

      // Determine effective referrer: block self-referral and exclude template tokens
      const isTemplateToken = mode === "minidev" && !!template;
      const isSelfReferral = referrerWallet && referrerWallet.toLowerCase() === creatorWallet.toLowerCase();
      const effectiveReferrer = referrerWallet && !isTemplateToken && !isSelfReferral
        ? referrerWallet
        : undefined;

      const deployResult = await deployToken({
        name: tokenName,
        symbol: tokenSymbol,
        userWalletAddress: creatorWallet,
        description: appIdea || undefined,
        socialMediaUrls: socialUrls.length > 0 ? socialUrls : undefined,
        imageUrl: imageUrl || undefined,
        context: {
          interface: "Crystals",
          platform: "web",
        },
        devBuy: showInitialBuy && parseFloat(devBuyAmount) > 0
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
        tokenSource: mode === "external" ? "external" : "minidev",
        appUrl: mode === "external" && appUrl.trim() ? appUrl.trim() : undefined,
        duneQueryIds: parsedDuneQueryIds,
      });

      if (!deployResult.success || !deployResult.tokenAddress) {
        setLaunchError(deployResult.error || "Token deployment failed. Please try again.");
        setLaunching(false);
        setLaunchStatus("");
        return;
      }

      const tokenAddress = deployResult.tokenAddress;
      setDeployedTokenAddress(tokenAddress);

      // Step 3: Save idea to minidev backend (skip for external apps)
      if (mode === "minidev") {
        setLaunchStatus("Saving your app idea...");

        const minidevApiUrl = process.env.NEXT_PUBLIC_MINIDEV_INTERNAL_API_URL || "https://api.minidev.fun";
        const minidevApiKey = process.env.NEXT_PUBLIC_MINIDEV_INTERNAL_API_KEY || "";

        const fullPrompt = getFullPrompt();

        const ideaRes = await fetch(`${minidevApiUrl}/api/internal/idea`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-internal-api-key": minidevApiKey,
          },
          body: JSON.stringify({
            tokenAddress,
            tokenName,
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
          }),
        });

        if (!ideaRes.ok) {
          const errData = await ideaRes.json().catch(() => ({}));
          console.error("Failed to save idea:", errData);
          setLaunchError(`Token deployed but failed to save app idea: ${errData.error || 'Unknown error'}. Your token is live at ${tokenAddress}.`);
          setStep("success");
          setLaunching(false);
          setLaunchStatus("");
          return;
        }
      }

      // Reset form
      setAppIdea("");
      setAppPrompt("");
      setAppIconPreview("");
      setAppIconUrl("");
      setTokenName("");
      setNetwork("Base");
      setTemplate("");
      setAudience("");
      setAppUrl("");
      setDuneQueryIds("");
      setMode("minidev");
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
      setAgreedToTerms(false);
      setLaunchError(null);
      setLaunchStatus("");
      setStep("success");
    } catch (error) {
      console.error("Launch failed:", error);
      setLaunchError(error instanceof Error ? error.message : "Launch failed. Please try again.");
      setLaunchStatus("");
    } finally {
      setLaunching(false);
    }
  };

  const [copiedURL, setCopiedURL] = useState(false);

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

  useEffect(() => {
    if (authenticated && user?.wallet?.address && !creatorWallet) {
      setCreatorWallet(user.wallet.address);
    }
    if (authenticated && user?.email?.address && !creatorEmail) {
      setCreatorEmail(user.email.address);
    }
  }, [authenticated, user, creatorWallet, creatorEmail]);

  const getWordCount = (str: string) =>
    str.trim() === "" ? 0 : str.trim().split(/\s+/).length;

  // Layout logic for non-authenticated state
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
    <header className="flex-1 flex flex-col items-center pb-10 px-4 md:px-0 bg-bg overflow-y-auto custom-scrollbar">
      {step === "create-token" ? (
        <>
          <div className="w-full">
            <div
              className="
            relative overflow-hidden backdrop-blur-lg
            h-[25vh] flex justify-center items-center
          "
            >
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
                <h1
                  className="
                  font-title font-bold
                  text-3xl sm:text-4xl md:text-5xl
                "
                >
                  Launch your onchain startup
                </h1>
              </div>
            </div>
          </div>
          <div className="max-w-3xl w-full space-y-8">
            <div className="bg-bg p-8 pt-10 space-y-6">
              {/* Mode Toggle */}
              <div className="flex justify-center">
                <div className="inline-flex rounded-full border border-border bg-bg-secondary p-1">
                  <button
                    onClick={() => setMode("minidev")}
                    className={`px-5 py-2 text-sm font-medium rounded-full transition-all ${
                      mode === "minidev"
                        ? "bg-primary text-white shadow-sm"
                        : "text-text-muted hover:text-text"
                    }`}
                  >
                    Build with Minidev
                  </button>
                  <button
                    onClick={() => setMode("external")}
                    className={`px-5 py-2 text-sm font-medium rounded-full transition-all ${
                      mode === "external"
                        ? "bg-primary text-white shadow-sm"
                        : "text-text-muted hover:text-text"
                    }`}
                  >
                    I already have an app
                  </button>
                </div>
              </div>

              {/* Referral Banner - hidden for self-referral and template tokens */}
              {referralCode && referrerWallet &&
                !(mode === "minidev" && !!template) &&
                !(creatorWallet && referrerWallet.toLowerCase() === creatorWallet.toLowerCase()) && (
                <div className="flex items-center gap-3 p-3 bg-primary/5 border border-primary/20 rounded-2xl">
                  <div className="w-2 h-2 bg-primary rounded-full shrink-0" />
                  <p className="text-sm text-text">
                    Referred by: <span className="font-medium text-primary">{referralCode}</span>
                  </p>
                </div>
              )}

              {/* Network */}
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

              {/* Token Basics */}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <FieldLabel label="Name" required />
                  <input
                    type="text"
                    placeholder="e.g., My App Token"
                    value={tokenName}
                    onChange={(e) => setTokenName(e.target.value)}
                    className="w-full px-4 py-3 bg-bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-text transition-all"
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

              {/* Icon Upload */}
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
                        onClick={() => setAppIconPreview("")}
                        className="text-negative text-xs font-bold uppercase"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Descriptions */}
              <div className="space-y-4">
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

                {/* Minidev-only fields: Template, Prompt, Audience */}
                {mode === "minidev" && (
                  <>
                    {/* Template */}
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
                          <div className="flex items-center gap-2 w-full px-4 py-3 bg-bg-secondary border border-border rounded-2xl focus-within:ring-1 focus-within:ring-primary">
                            <span className="text-sm text-text whitespace-nowrap">Build a launchpad for</span>
                            <input
                              type="text"
                              placeholder="your token/project..."
                              value={appPrompt.replace("Build a launchpad for ", "")}
                              onChange={(e) => setAppPrompt("Build a launchpad for " + e.target.value)}
                              className="flex-1 bg-transparent outline-none text-sm text-text"
                            />
                          </div>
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
                              <a href="https://dashboard.privy.io" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                                dashboard.privy.io
                              </a>{" "}
                              and paste the App ID here. This is used for authentication on your deployed launchpad.
                            </p>
                          </div>
                        )}
                      </>
                    )}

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
                  </>
                )}

                {/* External app fields */}
                {mode === "external" && (
                  <>
                    <div className="space-y-1.5">
                      <FieldLabel label="App Link" required />
                      <input
                        type="url"
                        placeholder="https://yourapp.com"
                        value={appUrl}
                        onChange={(e) => setAppUrl(e.target.value)}
                        className="w-full px-4 py-3 bg-bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-text transition-all"
                      />
                      <p className="text-xs text-text-muted/50 mt-1">
                        Your app&apos;s URL. This is used to render the app preview on the token detail page.
                      </p>
                    </div>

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
                        Paste your Dune query IDs to track app revenue (comma-separated).
                      </p>
                    </div>
                  </>
                )}
              </div>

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
                      <p className="text-sm font-medium text-text">Farcaster</p>
                      <p className="text-xs text-text-muted/60">
                        {farcasterAccount
                          ? `@${farcasterAccount.username || farcasterAccount.displayName}`
                          : "Not connected"}
                      </p>
                    </div>
                  </div>
                  {farcasterAccount ? (
                    <span className="px-4 py-2 text-primary text-xs font-bold">Connected</span>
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
                    <span className="px-4 py-2 text-text text-xs font-bold">Connected</span>
                  ) : (
                    <button
                      onClick={() => linkTwitter()}
                      className="px-4 py-2 text-text text-xs font-bold rounded-full hover:bg-text/10 transition-colors"
                    >
                      Connect
                    </button>
                  )}
                </div>
              </div>

              {/* Advanced Accordions */}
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
                      placeholder="Vesting %"
                      className="px-4 py-3 bg-bg-secondary border border-border rounded-xl text-sm"
                    />
                    <input
                      type="number"
                      placeholder="Lockup Days"
                      className="px-4 py-3 bg-bg-secondary border border-border rounded-xl text-sm"
                    />
                  </div>
                )}

                <SectionHeader
                  title="Reward Recipients (optional)"
                  isOpen={showRewards}
                  onToggle={() => setShowRewards(!showRewards)}
                />
                {showRewards && (
                  <div className="space-y-3 pt-1 animate-in fade-in slide-in-from-top-2">
                    <input
                      type="text"
                      placeholder="Recipient Wallet Address"
                      value={rewardAddress}
                      onChange={(e) => setRewardAddress(e.target.value)}
                      className="w-full px-4 py-3 bg-bg-secondary border border-border rounded-xl text-xs font-mono"
                    />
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
                  className="w-full px-4 py-3 bg-bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-hidden text-sm text-text"
                />
                <p className="text-xs text-text-muted/50 mt-1">
                  We&apos;ll send you updates about your app and token activity.
                </p>
              </div>

              {/* Creator Wallet Info */}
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

              {/* Network Warning */}
              {!isCorrectNetwork && (
                <div className="flex items-center gap-3 p-4 bg-amber-50 border border-amber-200 rounded-2xl">
                  <IoIosWarning className="w-5 h-5 text-amber-500 shrink-0" />
                  <div className="flex-1">
                    <p className="text-sm font-medium text-amber-800">Wrong network</p>
                    <p className="text-xs text-amber-600">Please switch to Base to deploy your token.</p>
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
                  <p className="text-sm text-red-700">{launchError || deployError}</p>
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
                    . I understand tokens are high-risk and I may lose my entire
                    investment.
                  </label>
                </div>
                <button
                  onClick={handleLaunch}
                  disabled={
                    launching ||
                    !tokenName ||
                    !tokenSymbol ||
                    !appIdea ||
                    !agreedToTerms ||
                    !network ||
                    !creatorEmail ||
                    !isCorrectNetwork ||
                    (mode === "minidev" && (!appPrompt || !template || !audience)) ||
                    (mode === "minidev" && template === "Launchpad" && !privyAppId) ||
                    (mode === "external" && !appUrl)
                  }
                  className="w-full py-4 text-xl bg-primary text-white rounded-full font-bold shadow-lg transition-all hover:bg-primary-hover disabled:opacity-20 active:scale-[0.98]"
                >
                  {launching ? (deployTxHash ? "Confirming..." : "Deploying...") : "Launch"}
                </button>
              </div>
            </div>
          </div>
        </>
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
