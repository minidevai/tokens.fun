"use client";

import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent } from "./ui/dialog";
import { usePrivy } from "@privy-io/react-auth";
import { IoIosWarning } from "react-icons/io";
import { FieldLabel, SectionHeader } from "./create/FieldBits";

interface CreateModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function CreateModal({ isOpen, onClose }: CreateModalProps) {
  const { authenticated, login, user } = usePrivy();

  // Navigation state - Now only two steps
  const [step, setStep] = useState<"create-token" | "success">("create-token");

  // Whether the user chose the generated image explicitly (or hasn't uploaded)
  const [useGeneratedImage, setUseGeneratedImage] = useState(true);

  const [agreedToTerms, setAgreedToTerms] = useState(false);

  // Step 1: Idea state
  const [appIdea, setAppIdea] = useState("");
  const [appPrompt, setAppPrompt] = useState("");
  const [appIconPreview, setAppIconPreview] = useState("");

  // Step 2: Token state
  const [tokenName, setTokenName] = useState("");
  const [tokenSymbol, setTokenSymbol] = useState("");

  // Vault configuration state
  const [enableVault, setEnableVault] = useState(false);
  const [vaultPercentage, setVaultPercentage] = useState(20);
  const [vaultLockupDays, setVaultLockupDays] = useState(30);
  const [vaultVestingDays, setVaultVestingDays] = useState(0);

  // Social links state
  const [showSocialLinks, setShowSocialLinks] = useState(false);
  const [tokenWebsite, setTokenWebsite] = useState("");
  const [tokenTwitter, setTokenTwitter] = useState("");
  const [tokenTelegram, setTokenTelegram] = useState("");
  const [tokenFarcaster, setTokenFarcaster] = useState("");

  // Example state additions for CreateModal.tsx
  const [showMetadata, setShowMetadata] = useState(false);
  const [showInitialBuy, setShowInitialBuy] = useState(false);
  const [showVesting, setShowVesting] = useState(false);
  const [showRewards, setShowRewards] = useState(false);

  // Reward Recipient State
  const [rewardAddress, setRewardAddress] = useState("");
  const [rewardToken, setRewardToken] = useState<"WETH" | "CLANKER" | "BOTH">(
    "WETH",
  );
  const [rewardPercentage, setRewardPercentage] = useState("100");

  const [creatorWallet, setCreatorWallet] = useState("");

  const handleClose = () => {
    // Reset state on close
    setStep("create-token");
    setAppIdea("");
    setAppPrompt("");
    setAppIconPreview("");
    setTokenName("");
    setTokenSymbol("");
    setEnableVault(false);
    setVaultPercentage(20);
    setVaultLockupDays(30);
    setVaultVestingDays(0);
    setShowSocialLinks(false);
    setTokenWebsite("");
    setTokenTwitter("");
    setTokenTelegram("");
    setTokenFarcaster("");
    setCreatorWallet("");
    setUseGeneratedImage(true);
    setAgreedToTerms(false);
    // Reset file input
    const fileInput = document.getElementById("app-icon-upload") as HTMLInputElement;
    if (fileInput) fileInput.value = "";
    onClose();
  };

  // Build the generated image URL from the token name
  const generatedImageUrl = useMemo(() => {
    const name = tokenName.trim() || tokenSymbol.trim() || "TOKEN";
    const params = new URLSearchParams({ name });
    return `/api/token-image?${params.toString()}`;
  }, [tokenName, tokenSymbol]);

  const handleLaunch = async () => {
    // 1. Determine the final image URL based on user's selection
    let finalImageUrl: string;

    if (!useGeneratedImage && appIconPreview) {
      // User chose their uploaded image
      finalImageUrl = appIconPreview;
    } else {
      // Use the auto-generated image
      const params = new URLSearchParams({ name: tokenName || "TOKEN" });
      finalImageUrl = `${window.location.origin}/api/token-image?${params.toString()}`;
    }

    console.log("Launching with Image:", finalImageUrl);

    // 2. Here you would typically send finalImageUrl to your backend/EarnKit
    // For now, we proceed to success step
    setStep("success");
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setAppIconPreview(reader.result as string);
        setUseGeneratedImage(false);
      };
      reader.readAsDataURL(file);
    }
  };

  const walletAddress = user?.wallet?.address;

  useEffect(() => {
    if (authenticated && walletAddress && !creatorWallet) {
      setCreatorWallet(walletAddress);
    }
  }, [authenticated, walletAddress, creatorWallet]);

  // Helper for word count
  const getWordCount = (str: string) => {
    return str.trim() === "" ? 0 : str.trim().split(/\s+/).length;
  };

  // Helper for progress bar - Now updated for 2 steps
  const getStepNumber = () => {
    if (step === "create-token") return 1;
    return 2;
  };

  const getStepDescription = () => {
    switch (step) {
      case "create-token":
        return "Tell us about your app and deploy your token";
      case "success":
        return "Your token is saved!";
      default:
        return "";
    }
  };

  return (
    <>
      {!authenticated ? (
        /* WALLET REQUIRED UI */
        <Dialog open={isOpen} onOpenChange={handleClose}>
          <DialogContent className="max-w-xl bg-bg p-0 overflow-hidden border border-border rounded-[3rem] shadow-2xl flex flex-col max-h-[90vh]">
            <div className="flex flex-col items-center justify-center py-10 text-center space-y-4">
              <IoIosWarning className="w-14 text-warning-500 h-14 bg-primary/10 flex items-center justify-center mb-2" />
              <h3 className="text-lg font-bold text-text">
                Wallet Connection Required
              </h3>
              <p className="text-sm text-text-muted max-w-xs">
                You need to connect your wallet to deploy a token and set up
                your creator vault.
              </p>
              <button
                onClick={() => login()}
                className="px-8 py-3 bg-primary text-white rounded-full font-bold shadow-lg hover:scale-105 transition-transform"
              >
                Connect Wallet
              </button>
            </div>
          </DialogContent>
        </Dialog>
      ) : (
        <Dialog open={isOpen} onOpenChange={handleClose}>
          <DialogContent className="max-w-xl bg-bg p-0 overflow-hidden border border-border rounded-[3rem] shadow-2xl flex flex-col max-h-[90vh]">
            {/* Header Section */}
            <div className="bg-bg/50 px-8 py-6 border-b border-border-light">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-full flex items-center justify-center shrink-0">
                    <img src={"/images/token.png"} className="h-9 w-9" />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-text">
                      Create New Token
                    </h2>
                    <p className="text-text-muted text-sm">
                      {getStepDescription()}
                    </p>
                  </div>
                </div>
              </div>

              {/* Progress Step Indicators - Updated for 2 steps */}
              <div className="flex items-center gap-2 mt-6">
                {[1, 2].map((stepIdx) => (
                  <div
                    key={stepIdx}
                    className={`h-1.5 flex-1 rounded-full transition-all ${
                      getStepNumber() >= stepIdx ? "bg-primary" : "bg-gray-200"
                    }`}
                  />
                ))}
              </div>
            </div>

            {/* Content Section */}
            <div className="p-8 overflow-y-auto flex-1 bg-bg custom-scrollbar">
              {/* Step 1: Combined Idea & Create Token */}
              {step === "create-token" && (
                <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4">
                  {/* APP IDEA SECTION (Formerly Step 1) */}
                  <div className="space-y-5">
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-text-muted uppercase">
                          Name <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="text"
                          placeholder="e.g., My App Token"
                          value={tokenName}
                          onChange={(e) => setTokenName(e.target.value)}
                          maxLength={50}
                          className="w-full px-4 py-3 bg-bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-text"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-text-muted uppercase">
                          Ticker <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="text"
                          placeholder="e.g., MTK"
                          value={tokenSymbol}
                          onChange={(e) =>
                            setTokenSymbol(e.target.value.toUpperCase())
                          }
                          maxLength={10}
                          className="w-full px-4 py-3 bg-bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-text"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="text-xs font-bold text-text-muted uppercase tracking-widest">
                        Token Image
                      </label>

                      {/* Image preview & selection */}
                      <div className="flex items-start gap-4">
                        {/* Generated image option */}
                        <button
                          type="button"
                          onClick={() => {
                            setUseGeneratedImage(true);
                          }}
                          className={`relative flex flex-col items-center gap-1.5 group ${
                            useGeneratedImage
                              ? "ring-2 ring-primary rounded-2xl"
                              : ""
                          }`}
                        >
                          <img
                            src={generatedImageUrl}
                            alt="Generated preview"
                            className="w-16 h-16 rounded-xl object-cover border-2 border-border shadow-sm transition-transform group-hover:scale-105"
                          />
                          <span className="text-[10px] font-bold text-text-muted uppercase">
                            Auto
                          </span>
                        </button>

                        {/* Uploaded image option (if uploaded) */}
                        {appIconPreview && (
                          <button
                            type="button"
                            onClick={() => setUseGeneratedImage(false)}
                            className={`relative flex flex-col items-center gap-1.5 group ${
                              !useGeneratedImage
                                ? "ring-2 ring-primary rounded-2xl"
                                : ""
                            }`}
                          >
                            <img
                              src={appIconPreview}
                              alt="Uploaded preview"
                              className="w-16 h-16 rounded-xl object-cover border-2 border-border shadow-sm transition-transform group-hover:scale-105"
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
                            id="app-icon-upload"
                          />
                          <label
                            htmlFor="app-icon-upload"
                            className="w-16 h-16 flex items-center justify-center bg-bg-secondary border-2 border-dashed border-border rounded-xl hover:border-primary hover:bg-bg transition-colors cursor-pointer"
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
                            setUseGeneratedImage(true);
                          }}
                          className="text-red-500 hover:text-red-600 text-[10px] font-bold uppercase tracking-widest"
                        >
                          Remove uploaded image
                        </button>
                      )}
                    </div>

                    <div className="space-y-2">
                      <label className="text-xs font-bold text-text-muted uppercase tracking-widest flex justify-between">
                        <span>
                          Description <span className="text-red-500">*</span>
                        </span>
                        <span
                          className={`text-[10px] font-normal ${getWordCount(appIdea) > 10 ? "text-red-500" : "text-text-muted"}`}
                        >
                          {getWordCount(appIdea)}/10 words
                        </span>
                      </label>
                      <textarea
                        placeholder="Describe your app"
                        value={appIdea}
                        onChange={(e) => setAppIdea(e.target.value)}
                        rows={2}
                        className="w-full px-4 py-4 bg-bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-text resize-none shadow-sm"
                      />
                    </div>

                    <div className="space-y-2">
                      <label className="text-xs font-bold text-text-muted uppercase tracking-widest">
                        App Prompt <span className="text-red-500">*</span>
                      </label>
                      <textarea
                        placeholder="Describe your app in detail"
                        value={appPrompt}
                        onChange={(e) => setAppPrompt(e.target.value)}
                        rows={3}
                        className="w-full px-4 py-4 bg-bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-text resize-none shadow-sm"
                      />
                    </div>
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
                          <p className="text-sm font-medium text-text">
                            Farcaster
                          </p>
                          <p className="text-xs text-text-muted/60">
                            Not connected
                          </p>
                        </div>
                      </div>
                      <button className="px-4 py-2 text-purple-600 text-xs font-bold rounded-full hover:bg-primary/30 transition-colors">
                        Connect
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
                            Not connected
                          </p>
                        </div>
                      </div>
                      <button className="px-4 py-2 text-text text-xs font-bold rounded-full hover:opacity-90 transition-colors">
                        Connect
                      </button>
                    </div>
                  </div>

                  {/* <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 mb-4">
                    <div className="flex items-start gap-3">
                      <svg
                        className="w-5 h-5 text-blue-700 flex-shrink-0 mt-0.5"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                        />
                      </svg>
                      <div>
                        <p className="text-sm font-medium text-blue-700">
                          Generation Fee
                        </p>
                        <p className="text-xs text-blue-500 mt-1">
                          You'll be charged{" "}
                          <span className="font-bold">$10 USD</span> to deploy
                          your app and token.
                        </p>
                      </div>
                    </div>
                  </div> */}

                  {/* Creator Vault Configuration */}
                  {/* <div className="pt-4 border-t border-border-light">
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <h4 className="text-sm font-bold text-text">
                          Creator Vault
                        </h4>
                        <p className="text-xs text-text-muted">
                          Lock tokens for a specified period
                        </p>
                      </div>
                      <button
                        onClick={() => setEnableVault(!enableVault)}
                        className={`relative inline-flex h-5 w-10 items-center rounded-full transition-colors ${
                          enableVault ? "bg-primary" : "bg-gray-200"
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-bg transition-transform ${
                            enableVault ? "translate-x-6" : "translate-x-1"
                          }`}
                        />
                      </button>
                    </div>

                    {enableVault && (
                      <div className="space-y-4 p-4 bg-bg/40 rounded-2xl border border-border-light">
                        <div>
                          <label className="block text-xs font-bold text-text-muted uppercase mb-2">
                            Vault Percentage (1-100%)
                          </label>
                          <div className="flex items-center gap-4">
                            <input
                              type="number"
                              min={1}
                              max={100}
                              value={vaultPercentage}
                              onChange={(e) =>
                                setVaultPercentage(
                                  parseInt(e.target.value) || 1,
                                )
                              }
                              className="w-16 px-2 py-1.5 bg-bg-secondary border border-border rounded-xl text-xs font-bold text-text"
                            />
                            <input
                              type="range"
                              min={1}
                              max={100}
                              value={vaultPercentage}
                              onChange={(e) =>
                                setVaultPercentage(parseInt(e.target.value))
                              }
                              className="flex-1 h-1.5 bg-bg-secondary rounded-lg appearance-none cursor-pointer accent-primary"
                            />
                            <span className="text-xs font-bold text-text w-10">
                              {vaultPercentage}%
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs font-bold text-text-muted uppercase mb-1">
                              Lockup Days (min 7)
                            </label>
                            <input
                              type="number"
                              min={7}
                              value={vaultLockupDays}
                              onChange={(e) =>
                                setVaultLockupDays(
                                  parseInt(e.target.value) || 7,
                                )
                              }
                              className="w-full px-3 py-2 bg-bg-secondary border border-border rounded-xl text-sm text-text"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-text-muted uppercase mb-1">
                              Vesting Days{" "}
                              <span className="opacity-40">(optional)</span>
                            </label>
                            <input
                              type="number"
                              min={0}
                              value={vaultVestingDays}
                              onChange={(e) =>
                                setVaultVestingDays(
                                  parseInt(e.target.value) || 0,
                                )
                              }
                              className="w-full px-3 py-2 bg-bg-secondary border border-border rounded-xl text-sm text-text"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div> */}

                  {/* 1. Token Metadata Accordion (formerly Builder Socials) */}
                  <div>
                    <SectionHeader
                      title="Token Metadata (Optional)"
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
                  </div>

                  {/* 2. Initial Buy Accordion (formerly Dev Buy) */}
                  <div>
                    <SectionHeader
                      title="Initial Buy (Optional)"
                      isOpen={showInitialBuy}
                      onToggle={() => setShowInitialBuy(!showInitialBuy)}
                    />
                    {showInitialBuy && (
                      <div className="mt-4 space-y-4 p-4 bg-bg-secondary/40 rounded-2xl border border-border-light">
                        <div className="flex items-center gap-3">
                          <input
                            type="checkbox"
                            id="enableInitialBuy"
                            className="w-4 h-4 rounded border-gray-300 text-primary focus:ring-primary"
                          />
                          <label
                            htmlFor="enableInitialBuy"
                            className="text-sm text-text font-medium cursor-pointer"
                          >
                            Purchase tokens at launch
                          </label>
                        </div>
                        <div className="space-y-1.5">
                          <FieldLabel label="ETH Amount" />
                          <input
                            type="number"
                            step="0.01"
                            placeholder="0.1"
                            className="w-full px-4 py-3 bg-bg-secondary border border-border rounded-xl focus:ring-1 focus:ring-primary outline-none text-sm text-text"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 3. Token Vesting Accordion (formerly Creator Vault) */}
                  <div>
                    <SectionHeader
                      title="Token Vesting (Optional)"
                      isOpen={showVesting}
                      onToggle={() => setShowVesting(!showVesting)}
                    />
                    {showVesting && (
                      <div className="mt-4 space-y-4 p-4 bg-bg-secondary/40 rounded-2xl border border-border-light">
                        <div className="grid grid-cols-2 gap-4">
                          <div className="space-y-1.5">
                            <FieldLabel label="Vesting %" />
                            <input
                              type="number"
                              placeholder="20"
                              className="w-full px-4 py-3 bg-bg-secondary border border-border rounded-xl focus:ring-1 focus:ring-primary outline-none text-sm text-text"
                            />
                          </div>
                          <div className="space-y-1.5">
                            <FieldLabel label="Lockup (Days)" />
                            <input
                              type="number"
                              placeholder="30"
                              className="w-full px-4 py-3 bg-bg-secondary border border-border rounded-xl focus:ring-1 focus:ring-primary outline-none text-sm text-text"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 4. Reward Recipients Accordion (Based on Image) */}
                  <div>
                    <SectionHeader
                      title="Reward Recipients (Optional)"
                      isOpen={showRewards}
                      onToggle={() => setShowRewards(!showRewards)}
                    />
                    {showRewards && (
                      <div className="mt-4 space-y-5 p-4 bg-bg-secondary/40 rounded-2xl border border-border-light">
                        <div className="space-y-1.5">
                          <FieldLabel label="Admin Address" />
                          <input
                            type="text"
                            readOnly
                            value={creatorWallet}
                            className="w-full px-4 py-3 bg-bg-secondary/50 border border-border rounded-xl text-xs font-mono text-text-muted"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <FieldLabel label="Reward Recipient Address" />
                          <input
                            type="text"
                            placeholder="0x..."
                            className="w-full px-4 py-3 bg-bg-secondary border border-border rounded-xl focus:ring-1 focus:ring-primary outline-none text-xs font-mono text-text"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <FieldLabel label="Reward Token" />
                          <div className="grid grid-cols-3 gap-2">
                            {[
                              { label: "WETH", value: "WETH" },
                              { label: "$Your Token", value: "CLANKER" },
                              { label: "Both", value: "BOTH" },
                            ].map((opt) => {
                              const isSelected = rewardToken === opt.value;

                              return (
                                <button
                                  key={opt.value}
                                  onClick={() =>
                                    setRewardToken(
                                      opt.value as "WETH" | "CLANKER" | "BOTH",
                                    )
                                  }
                                  className={`py-3 text-[10px] font-bold rounded-xl border transition-all ${
                                    isSelected
                                      ? "bg-primary/10 border-primary text-primary" // Highlighted style
                                      : "bg-bg-secondary border-border text-text-muted hover:border-primary/50" // Default style
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <FieldLabel label="Reward Percentage" />
                          <div className="relative">
                            <input
                              type="number"
                              defaultValue="100"
                              className="w-full px-4 py-3 bg-bg-secondary border border-border rounded-xl focus:ring-1 focus:ring-primary outline-none text-sm text-text"
                            />
                            <span className="absolute right-4 top-1/2 -translate-y-1/2 text-text-muted text-sm">
                              %
                            </span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Creator Wallet Info */}
                  <div className="bg-primary/5 rounded-2xl p-4 border border-primary/10">
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-text-muted uppercase">
                        Creator Wallet <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        placeholder="0x..."
                        value={creatorWallet}
                        disabled={authenticated}
                        onChange={(e) => setCreatorWallet(e.target.value)}
                        className="w-full px-4 py-3 bg-bg-secondary border border-border-light rounded-2xl focus:ring-1 focus:ring-primary outline-none font-mono text-sm text-text-subtle"
                      />
                      <p className="text-xs text-text-muted/50 mt-1">
                        You will receive 40% of trading fees from this token.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Step 2: Success */}
              {step === "success" && (
                <div className="flex flex-col items-center justify-center space-y-6 py-12 animate-in zoom-in-95 duration-300">
                  <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center">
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
                  <div className="text-center max-w-sm space-y-2">
                    <h3 className="text-2xl font-bold text-text">
                      Saved Successfully!
                    </h3>
                    <p className="text-text-muted leading-relaxed">
                      Your token has launched. You'll be notified once your app
                      has been generated.
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Footer Section */}
            <div className="px-8 py-5 border-t border-border-light bg-bg/50">
              {step === "create-token" && (
                <div className="max-w-md mx-auto flex flex-col items-center space-y-4">
                  {/* 1. Terms and Conditions Checkbox */}
                  <div className="flex items-start gap-3 text-left w-full">
                    <input
                      type="checkbox"
                      id="terms-checkbox"
                      checked={agreedToTerms}
                      onChange={(e) => setAgreedToTerms(e.target.checked)}
                      className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer appearance-none rounded-md border border-gray-400 bg-transparent 
                     checked:bg-primary checked:border-primary transition-all duration-200 relative
                     after:content-[''] after:absolute after:hidden after:checked:block 
                     after:left-[5px] after:top-[1px] after:w-[4px] after:h-[8px] 
                     after:border-white after:border-r-2 after:border-b-2 after:rotate-45"
                    />
                    <label
                      htmlFor="terms-checkbox"
                      className="text-[11px] text-text-muted leading-relaxed cursor-pointer"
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

                  {/* 2. Side-by-Side Buttons */}
                  <div className="flex w-full items-center">
                    <button
                      onClick={handleLaunch}
                      disabled={
                        !appIdea.trim() ||
                        !appPrompt.trim() ||
                        getWordCount(appIdea) > 10 ||
                        !tokenName.trim() ||
                        !tokenSymbol.trim() ||
                        !creatorWallet.trim() ||
                        !agreedToTerms
                      }
                      className="px-10 py-2.5 w-full bg-primary text-white rounded-full font-bold transition-all shadow-md disabled:opacity-20 hover:bg-primary-hover whitespace-nowrap"
                    >
                      Launch
                    </button>
                  </div>
                </div>
              )}

              {step === "success" && (
                <div className="max-w-md mx-auto">
                  <button
                    onClick={handleClose}
                    className="w-full py-3 bg-primary text-white rounded-full font-bold shadow-lg transition-all hover:bg-primary-hover"
                  >
                    Done
                  </button>
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
