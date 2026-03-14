"use client";

import { useEffect, useState } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { IoIosWarning } from "react-icons/io";
import { FieldLabel, SectionHeader } from "./create/FieldBits";
import { IoCheckmarkOutline } from "react-icons/io5";
import { FiCopy } from "react-icons/fi";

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

export default function CreateSection() {
  const { authenticated, login, user } = usePrivy();

  // Navigation state (Original Modal Logic + New Sections)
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

  // App Section: Import
  const [category, setCategory] = useState("");
  const [isCategoryOpen, setIsCategoryOpen] = useState(false);
  const [appUrl, setAppUrl] = useState("");

  // Socials Section State
  const [farcasterConnected, setFarcasterConnected] = useState(false);
  const [twitterConnected, setTwitterConnected] = useState(false);

  // Revenue Section State
  const [platformFee, setPlatformFee] = useState("60");
  const [userFee, setUserFee] = useState("40");
  const [duneUrl, setDuneUrl] = useState("");

  // Token Section State
  const [network, setNetwork] = useState("Base");
  const [tokenSymbol, setTokenSymbol] = useState("");
  const [appIconPreview, setAppIconPreview] = useState("");

  // Original Vault/Config State
  const [enableVault, setEnableVault] = useState(false);
  const [vaultPercentage, setVaultPercentage] = useState(20);
  const [vaultLockupDays, setVaultLockupDays] = useState(30);
  const [vaultVestingDays, setVaultVestingDays] = useState(0);

  // Original Social/Metadata State
  const [showMetadata, setShowMetadata] = useState(false);
  const [showInitialBuy, setShowInitialBuy] = useState(false);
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
  const [feeRecipient, setFeeRecipient] = useState("");
  const [copiedURL, setCopiedURL] = useState(false);

  useEffect(() => {
    if (authenticated && user?.wallet?.address && !creatorWallet) {
      setCreatorWallet(user.wallet.address);
    }
  }, [authenticated, user, creatorWallet]);

  const copyToClipboard = async (text: string, type: "url") => {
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
      reader.onloadend = () => setAppIconPreview(reader.result as string);
      reader.readAsDataURL(file);
    }
  };

  const getWordCount = (str: string) =>
    str.trim() === "" ? 0 : str.trim().split(/\s+/).length;

  const handlePlatformFeeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setPlatformFee(val);
    const num = parseInt(val) || 0;
    setUserFee(Math.max(0, 100 - num).toString());
  };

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
    return farcasterConnected || twitterConnected ? 100 : 0;
  };

  const getRevenueProgress = () => {
    if (appType === "Start from scratch") {
      let filled = 0;
      if (feeRecipient) filled++;
      if (
        platformFee &&
        userFee &&
        parseInt(platformFee) + parseInt(userFee) === 100
      )
        filled++;
      return (filled / 2) * 100;
    } else {
      return duneUrl ? 100 : 0;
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

  const isReadyToLaunch =
    appProgress === 100 &&
    revenueProgress === 100 &&
    tokenProgress === 100 &&
    agreedToTerms;

  const handleLaunch = async () => {
    setStep("create-token");
    setAppName("");
    setAppIdea("");
    setAppPrompt("");
    setAppIconPreview("");
    setNetwork("Base");
    setTemplate("");
    setCategory("");
    setAppUrl("");
    setAudience("");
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
    setStep("success");
    setActiveSection("none");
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
                <div className="relative overflow-hidden backdrop-blur-lg h-[25vh] flex justify-center items-center">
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
                    <h1 className="font-title font-bold text-3xl sm:text-4xl md:text-5xl">
                      Launch your onchain startup
                    </h1>
                  </div>
                </div>
              </div>

              <div className="w-full max-w-2xl mx-auto space-y-4 px-4 md:px-0 sm:px-8 pt-4 md:pt-6 pb-8">
                {/* Section Cards */}
                {[
                  { id: "app", name: "App", progress: appProgress },
                  { id: "socials", name: "Socials", progress: socialsProgress },
                  { id: "revenue", name: "Revenue", progress: revenueProgress },
                  { id: "token", name: "Token", progress: tokenProgress },
                ].map((sec) => (
                  <button
                    key={sec.id}
                    onClick={() => setActiveSection(sec.id as any)}
                    className="w-full flex items-center justify-between p-6 bg-bg-secondary border border-border rounded-3xl hover:border-primary/50 transition-all group"
                  >
                    <span className="font-bold text-lg text-text group-hover:text-primary transition-colors">
                      {sec.name}
                    </span>
                    <CircularProgress value={sec.progress} />
                  </button>
                ))}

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
                    disabled={!isReadyToLaunch}
                    className="w-full py-4 text-xl bg-primary text-white rounded-full font-bold shadow-lg transition-all hover:bg-primary-hover disabled:opacity-20 active:scale-[0.98]"
                  >
                    Launch
                  </button>
                </div>
              </div>
            </>
          )}
          <div className="max-w-2xl px-4 md:px-0 mx-auto w-full">
            {activeSection === "app" && (
              <div className="bg-bg py-8 px-1 lg:px-0 pt-10 space-y-6 animate-in slide-in-from-right-4 duration-300">
                <SectionTopHeader title="App Details" />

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
                          {farcasterConnected ? "Connected" : "Not connected"}
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={() => setFarcasterConnected(!farcasterConnected)}
                      className={`px-4 py-2 text-xs font-bold rounded-full transition-colors ${
                        farcasterConnected
                          ? "bg-bg border border-border text-text-muted hover:bg-negative/10 hover:text-negative"
                          : "text-purple-600 hover:bg-primary/30"
                      }`}
                    >
                      {farcasterConnected ? "Disconnect" : "Connect"}
                    </button>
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
                          {twitterConnected ? "Connected" : "Not connected"}
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={() => setTwitterConnected(!twitterConnected)}
                      className={`px-4 py-2 text-xs font-bold rounded-full transition-colors ${
                        twitterConnected
                          ? "bg-bg border border-border text-text-muted hover:bg-negative/10 hover:text-negative"
                          : "text-text hover:opacity-90"
                      }`}
                    >
                      {twitterConnected ? "Disconnect" : "Connect"}
                    </button>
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
                <SectionTopHeader title="Revenue Setup" />

                {appType === "Start from scratch" ? (
                  <>
                    <div className="space-y-1.5">
                      <FieldLabel label="Fee Recipient" required />
                      <input
                        type="text"
                        placeholder="0x..."
                        value={feeRecipient}
                        onChange={(e) => setFeeRecipient(e.target.value)}
                        className="w-full px-4 py-3 bg-bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-text transition-all"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <FieldLabel label="Fee Split (%)" required />
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <span className="text-xs text-text-muted mb-1 block">
                            Platform
                          </span>
                          <input
                            type="number"
                            placeholder="60"
                            value={platformFee}
                            onChange={handlePlatformFeeChange}
                            min="0"
                            max="100"
                            className="w-full px-4 py-3 bg-bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-text transition-all"
                          />
                        </div>
                        <div>
                          <span className="text-xs text-text-muted mb-1 block">
                            User
                          </span>
                          <input
                            type="number"
                            placeholder="40"
                            value={userFee}
                            disabled
                            className="w-full px-4 py-3 bg-bg-secondary/50 border border-border rounded-2xl font-medium text-sm text-text-subtle cursor-not-allowed"
                          />
                        </div>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="space-y-1.5">
                    <FieldLabel label="Dune Query URL" required />
                    <input
                      type="url"
                      placeholder="https://dune.com/queries/1234567/app-revenue"
                      value={duneUrl}
                      onChange={(e) => setDuneUrl(e.target.value)}
                      className="w-full px-4 py-3 bg-bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-text transition-all"
                    />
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
                          onClick={() => setAppIconPreview("")}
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
                        placeholder="ETH Amount"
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
                      <div className="grid grid-cols-3 gap-2">
                        {["WETH", "TOKEN", "BOTH"].map((opt) => (
                          <button
                            key={opt}
                            onClick={() => setRewardToken(opt as any)}
                            className={`py-3 text-[10px] font-bold rounded-full border transition-all ${
                              rewardToken === opt
                                ? "bg-[#34C759]/10 border-primary text-primary"
                                : "bg-bg-secondary border-border text-text-muted"
                            }`}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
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
                your token hits 100k MCAP.
              </p>
              <div className="flex items-center mt-5 gap-2">
                <code className="flex-1 text-xs text-foreground px-4 py-3 rounded-2xl border border-border break-all font-mono">
                  https://tokens.fun/coin/0x92C6...8cD0
                </code>
                <button
                  onClick={() => copyToClipboard("", "url")}
                  className="p-3 border border-border rounded-xl hover:bg-gray-100 transition-colors"
                >
                  {copiedURL ? (
                    <IoCheckmarkOutline className="w-4 h-4 text-primary" />
                  ) : (
                    <FiCopy className="w-4 h-4 text-foreground" />
                  )}
                </button>
              </div>
              <button
                onClick={() => setStep("create-token")}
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
