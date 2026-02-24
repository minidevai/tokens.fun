"use client";

import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent } from "./ui/dialog";
import { EarnKit } from "@earnkit/earn";
import { usePrivy } from "@privy-io/react-auth";
import TopUpDialog from "./top-up-dialog";
import { IoIosWarning } from "react-icons/io";

interface CreateModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function CreateModal({ isOpen, onClose }: CreateModalProps) {
  const { authenticated, login, user } = usePrivy();

  // Navigation state
  const [step, setStep] = useState<"get-idea" | "create-token" | "success">(
    "get-idea",
  );

  // Step 1: Idea state
  const [appName, setAppName] = useState("");
  const [appIdea, setAppIdea] = useState("");
  const [appPrompt, setAppPrompt] = useState("");
  const [appIconPreview, setAppIconPreview] = useState("");

  // Step 2: Token state
  const [tokenName, setTokenName] = useState("");
  const [tokenSymbol, setTokenSymbol] = useState("");
  const [tokenDescription, setTokenDescription] = useState("");
  const [tokenImagePreview, setTokenImagePreview] = useState("");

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

  const [creatorWallet, setCreatorWallet] = useState("");

  const handleClose = () => {
    // Reset state on close
    setStep("get-idea");
    setAppName("");
    setAppIdea("");
    setAppPrompt("");
    setAppIconPreview("");
    setTokenName("");
    setTokenSymbol("");
    setTokenDescription("");
    setTokenImagePreview("");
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
    onClose();
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        // Shared logic for setting previews
        if (step === "get-idea") {
          setAppIconPreview(reader.result as string);
        } else {
          setTokenImagePreview(reader.result as string);
        }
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

  // Helper for progress bar
  const getStepNumber = () => {
    if (step === "get-idea") return 1;
    if (step === "create-token") return 2;
    return 3;
  };

  const getStepDescription = () => {
    switch (step) {
      case "get-idea":
        return "Tell us about the app you want to build";
      case "create-token":
        return "Deploy your token to represent your app";
      case "success":
        return "Your token is saved!";
      default:
        return "";
    }
  };

  // Initialize EarnKit
  const activeAgent = useMemo(() => {
    const credsOff = process.env.NEXT_PUBLIC_CREDS_OFF === "true";
    const agentId = process.env.NEXT_PUBLIC_EARNKIT_AGENT_ID;
    const apiKey = process.env.NEXT_PUBLIC_EARNKIT_API_KEY;

    console.log("🔧 EarnKit Initialization:", {
      credsOff,
      agentId: agentId ? `${agentId.substring(0, 8)}...` : "missing",
      apiKey: apiKey ? `${apiKey.substring(0, 8)}...` : "missing",
      hasAgentId: !!agentId,
      hasApiKey: !!apiKey,
    });

    // If credits are disabled, return null to disable the credit system
    if (credsOff) {
      console.log("💰 Credits disabled via CREDS_OFF flag");
      return null;
    }

    if (!agentId || !apiKey) {
      console.warn("⚠️ EarnKit credentials not configured");
      return null;
    }

    console.log("✅ EarnKit instance created successfully");
    return new EarnKit({
      agentId,
      apiKey,
    });
  }, []);

  const feeModelType: "free-tier" | "credit-based" = "credit-based";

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

              {/* Progress Step Indicators */}
              <div className="flex items-center gap-2 mt-6">
                {[1, 2, 3].map((stepIdx) => (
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
              {/* Step 1: Get Idea */}
              {step === "get-idea" && (
                <div className="space-y-5 animate-in fade-in slide-in-from-bottom-4">
                  {/* App Name */}
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-text-muted uppercase tracking-widest">
                      App Name <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      placeholder="Enter app name"
                      value={appName}
                      onChange={(e) => setAppName(e.target.value)}
                      className="w-full px-4 py-3 bg-bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-text shadow-sm"
                    />
                  </div>

                  {/* App Description */}
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-text-muted uppercase tracking-widest flex justify-between">
                      <span>
                        App Description <span className="text-red-500">*</span>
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

                  {/* App Prompt */}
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

                  {/* App Icon (Formerly Token Image) */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-text-muted uppercase tracking-widest">
                      App Icon <span className="opacity-40">(optional)</span>
                    </label>
                    <div className="flex items-center gap-4">
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleImageChange}
                        className="hidden"
                        id="app-icon-upload"
                      />
                      <label
                        htmlFor="app-icon-upload"
                        className="px-5 py-3 bg-bg-secondary border border-border rounded-2xl hover:bg-bg transition-colors cursor-pointer text-sm font-bold text-text"
                      >
                        Choose Icon
                      </label>
                      {appIconPreview && (
                        <div className="flex items-center gap-3">
                          <img
                            src={appIconPreview}
                            alt="Icon preview"
                            className="w-12 h-12 rounded-xl object-cover border-2 border-border shadow-sm"
                          />
                          <button
                            onClick={() => setAppIconPreview("")}
                            className="text-red-500 hover:text-red-600 text-xs font-bold uppercase tracking-widest"
                          >
                            Remove
                          </button>
                        </div>
                      )}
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
                </div>
              )}

              {/* Step 2: Create Token */}
              {step === "create-token" && (
                <div className="space-y-6 animate-in fade-in slide-in-from-right-4">
                  <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 mb-4">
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
                  </div>
                  {/* Token Name and Symbol in row */}
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-text-muted uppercase">
                        Token Name <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        placeholder="e.g., My Token"
                        value={tokenName}
                        onChange={(e) => setTokenName(e.target.value)}
                        maxLength={50}
                        className="w-full px-4 py-3 bg-bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-text"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-text-muted uppercase">
                        Token Symbol <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        placeholder="e.g., MTK"
                        value={tokenSymbol}
                        onChange={(e) =>
                          setTokenSymbol(e.target.value.toUpperCase())
                        }
                        maxLength={10}
                        className="w-full px-4 py-3 bg-bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm uppercase text-text"
                      />
                    </div>
                  </div>

                  {/* Description */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-text-muted uppercase">
                      Description <span className="opacity-40">(optional)</span>
                    </label>
                    <textarea
                      placeholder="Describe your token"
                      value={tokenDescription}
                      onChange={(e) => setTokenDescription(e.target.value)}
                      rows={2}
                      className="w-full px-4 py-3 bg-bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-text resize-none"
                    />
                  </div>

                  {/* Creator Vault Configuration */}
                  <div className="pt-4 border-t border-border-light">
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
                  </div>

                  {/* Creator Identity (Verified Social Accounts UI) */}
                  <div className="pt-4 border-t border-border-light">
                    <div className="mb-4">
                      <h4 className="text-sm font-bold text-text">
                        Creator Identity
                      </h4>
                      <p className="text-xs text-text-muted">
                        Verify your social accounts to build trust
                      </p>
                    </div>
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

                  {/* Social Links Collapsible */}
                  <div className="pt-2">
                    <button
                      onClick={() => setShowSocialLinks(!showSocialLinks)}
                      className="flex items-center gap-2 text-xs font-bold text-text-muted hover:text-text transition-colors uppercase tracking-widest"
                    >
                      <svg
                        className={`w-3 h-3 transition-transform ${showSocialLinks ? "rotate-90" : ""}`}
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={3}
                          d="M9 5l7 7-7 7"
                        />
                      </svg>
                      Token Social Links{" "}
                      <span className="opacity-40">(optional)</span>
                    </button>

                    {showSocialLinks && (
                      <div className="mt-4 grid grid-cols-2 gap-3">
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
                    )}
                  </div>
                </div>
              )}

              {/* Step 3: Success */}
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
            <div className="px-8 py-6 border-t border-border-light bg-bg/50 flex items-center justify-between">
              {step === "get-idea" && (
                <>
                  <button
                    onClick={handleClose}
                    className="px-6 py-2 text-text-muted hover:text-red-600 font-bold transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => setStep("create-token")}
                    disabled={
                      !appIdea.trim() ||
                      !appName.trim() ||
                      !appPrompt.trim() ||
                      getWordCount(appIdea) > 10
                    }
                    className="px-8 py-3 bg-primary text-white rounded-full font-bold transition-all shadow-lg disabled:opacity-20 hover:bg-primary-hover"
                  >
                    Generate
                  </button>
                </>
              )}

              {step === "create-token" && (
                <>
                  <button
                    onClick={() => setStep("get-idea")}
                    className="px-6 py-2 text-text-muted hover:text-text font-bold transition-colors"
                  >
                    Back
                  </button>
                  {/* Top Up Button */}
                  {activeAgent ? (
                    <TopUpDialog
                      activeAgent={activeAgent || undefined}
                      feeModelType={feeModelType}
                      onSuccess={() => console.log("Top up successful!")}
                    >
                      <button
                        onClick={() => setStep("success")}
                        disabled={
                          !tokenName.trim() ||
                          !tokenSymbol.trim() ||
                          !creatorWallet.trim()
                        }
                        className="px-8 py-3 bg-primary text-white rounded-full font-bold transition-all shadow-lg disabled:opacity-20 flex items-center gap-2 hover:bg-primary-hover"
                      >
                        Pay & Launch
                      </button>
                    </TopUpDialog>
                  ) : (
                    <button
                      disabled
                      className="px-8 py-3 bg-gray-400 text-white rounded-full font-bold opacity-50 cursor-not-allowed"
                    >
                      Service Unavailable
                    </button>
                  )}
                </>
              )}

              {step === "success" && (
                <button
                  onClick={handleClose}
                  className="w-full py-4 bg-primary text-white rounded-full font-bold shadow-lg transition-all hover:bg-primary-hover"
                >
                  Done
                </button>
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
