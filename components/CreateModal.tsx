"use client";

import { useState } from "react";
import { Dialog, DialogContent } from "./ui/dialog";

interface CreateModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function CreateModal({ isOpen, onClose }: CreateModalProps) {
  // Navigation state
  const [step, setStep] = useState<"get-idea" | "create-token" | "success">(
    "create-token",
  );

  // Step 1: Idea state
  const [appIdea, setAppIdea] = useState("");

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
    setAppIdea("");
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
        setTokenImagePreview(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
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
        return "Tell us about the app idea you want to build";
      case "create-token":
        return "Deploy your token to represent your idea";
      case "success":
        return "Your idea is saved!";
      default:
        return "";
    }
  };

  return (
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
                <h2 className="text-xl font-bold text-foreground">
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
        <div className="p-8 overflow-y-auto flex-1 bg-bg chat-scrollbar">
          {/* Step 1: Get Idea */}
          {step === "get-idea" && (
            <div className="space-y-5 animate-in fade-in slide-in-from-bottom-4">
              <div className="space-y-2">
                <label className="text-xs font-bold text-text-muted uppercase tracking-widest">
                  App Idea <span className="text-error-500">*</span>
                </label>
                <textarea
                  placeholder="Describe your App Idea..."
                  value={appIdea}
                  onChange={(e) => setAppIdea(e.target.value)}
                  rows={6}
                  className="w-full px-4 py-4 bg-bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-foreground resize-none shadow-sm"
                />
                <p className="text-xs text-text-muted/60">
                  Describe your app with as much detail as possible about
                  features, target audience, and goals.
                </p>
              </div>
            </div>
          )}

          {/* Step 2: Create Token */}
          {step === "create-token" && (
            <div className="space-y-6 animate-in fade-in slide-in-from-right-4">
              {/* Token Name and Symbol in row */}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-text-muted uppercase">
                    Token Name <span className="text-error-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g., My Token"
                    value={tokenName}
                    onChange={(e) => setTokenName(e.target.value)}
                    maxLength={50}
                    className="w-full px-4 py-3 bg-bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-foreground"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-text-muted uppercase">
                    Token Symbol <span className="text-error-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g., MTK"
                    value={tokenSymbol}
                    onChange={(e) =>
                      setTokenSymbol(e.target.value.toUpperCase())
                    }
                    maxLength={10}
                    className="w-full px-4 py-3 bg-bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm uppercase text-foreground"
                  />
                </div>
              </div>

              {/* Description */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-text-muted uppercase">
                  Description <span className="opacity-40">(optional)</span>
                </label>
                <textarea
                  placeholder="Describe your token..."
                  value={tokenDescription}
                  onChange={(e) => setTokenDescription(e.target.value)}
                  rows={2}
                  className="w-full px-4 py-3 bg-bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-foreground resize-none"
                />
              </div>

              {/* Token Image */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-text-muted uppercase">
                  Token Image <span className="opacity-40">(optional)</span>
                </label>
                <div className="flex items-center gap-4">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageChange}
                    className="hidden"
                    id="token-image-upload"
                  />
                  <label
                    htmlFor="token-image-upload"
                    className="px-5 py-3 bg-bg-secondary border border-border rounded-2xl hover:bg-bg transition-colors cursor-pointer text-sm font-bold text-foreground"
                  >
                    Choose Image
                  </label>
                  {tokenImagePreview && (
                    <div className="flex items-center gap-3">
                      <img
                        src={tokenImagePreview}
                        alt="Token preview"
                        className="w-12 h-12 rounded-xl object-cover border-2 border-border shadow-sm"
                      />
                      <button
                        onClick={() => setTokenImagePreview("")}
                        className="text-error-500 hover:text-error-600 text-xs font-bold uppercase tracking-widest"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>
                <p className="text-xs text-text-muted/60 mt-1">
                  PNG, JPG, or GIF. Max 5MB.
                </p>
              </div>

              {/* Creator Vault Configuration */}
              <div className="pt-4 border-t border-border-light">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h4 className="text-sm font-bold text-foreground">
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
                            setVaultPercentage(parseInt(e.target.value) || 1)
                          }
                          className="w-16 px-2 py-1.5 bg-bg-secondary border border-border rounded-xl text-xs font-bold text-foreground"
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
                        <span className="text-xs font-bold text-foreground w-10">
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
                            setVaultLockupDays(parseInt(e.target.value) || 7)
                          }
                          className="w-full px-3 py-2 bg-bg-secondary border border-border rounded-xl text-sm text-foreground"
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
                            setVaultVestingDays(parseInt(e.target.value) || 0)
                          }
                          className="w-full px-3 py-2 bg-bg-secondary border border-border rounded-xl text-sm text-foreground"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Creator Identity (Verified Social Accounts UI) */}
              <div className="pt-4 border-t border-border-light">
                <div className="mb-4">
                  <h4 className="text-sm font-bold text-foreground">
                    Creator Identity
                  </h4>
                  <p className="text-xs text-text-muted">
                    Verify your social accounts to build trust
                  </p>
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
                        <p className="text-sm font-medium text-foreground">
                          Farcaster
                        </p>
                        <p className="text-xs text-text-muted/60">
                          Not connected
                        </p>
                      </div>
                    </div>
                    <button className="px-4 py-2 bg-primary/20 text-purple-600 text-xs font-bold rounded-full hover:bg-primary/30 transition-colors">
                      Connect
                    </button>
                  </div>

                  {/* Twitter */}
                  <div className="flex items-center justify-between p-3 bg-bg-secondary/40 rounded-xl border border-border-light">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 bg-foreground rounded-full flex items-center justify-center">
                        <svg
                          className="w-4 h-4 text-text"
                          viewBox="0 0 24 24"
                          fill="currentColor"
                        >
                          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                        </svg>
                      </div>
                      <div>
                        <p className="text-sm font-medium text-foreground">
                          Twitter / X
                        </p>
                        <p className="text-xs text-text-muted/60">
                          Not connected
                        </p>
                      </div>
                    </div>
                    <button className="px-4 py-2 bg-foreground text-text text-xs font-bold rounded-full hover:opacity-90 transition-colors">
                      Connect
                    </button>
                  </div>
                </div>
              </div>

              {/* Creator Wallet Info */}
              <div className="bg-primary/5 rounded-2xl p-4 border border-primary/10">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-text-muted uppercase">
                    Creator Wallet <span className="text-error-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="0x..."
                    value={creatorWallet}
                    onChange={(e) => setCreatorWallet(e.target.value)}
                    className="w-full px-4 py-3 bg-bg-secondary border border-border-light rounded-2xl focus:ring-2 focus:ring-primary/20 outline-none font-mono text-sm text-foreground"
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
                  className="flex items-center gap-2 text-xs font-bold text-text-muted hover:text-foreground transition-colors uppercase tracking-widest"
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
                      className="px-3 py-2 bg-bg-secondary border border-border rounded-xl text-xs text-foreground"
                    />
                    <input
                      type="url"
                      placeholder="Twitter/X URL"
                      value={tokenTwitter}
                      onChange={(e) => setTokenTwitter(e.target.value)}
                      className="px-3 py-2 bg-bg-secondary border border-border rounded-xl text-xs text-foreground"
                    />
                    <input
                      type="url"
                      placeholder="Telegram URL"
                      value={tokenTelegram}
                      onChange={(e) => setTokenTelegram(e.target.value)}
                      className="px-3 py-2 bg-bg-secondary border border-border rounded-xl text-xs text-foreground"
                    />
                    <input
                      type="url"
                      placeholder="Farcaster URL"
                      value={tokenFarcaster}
                      onChange={(e) => setTokenFarcaster(e.target.value)}
                      className="px-3 py-2 bg-bg-secondary border border-border rounded-xl text-xs text-foreground"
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
                <h3 className="text-2xl font-bold text-foreground">
                  Saved Successfully!
                </h3>
                <p className="text-text-muted leading-relaxed">
                  Your App Idea has been Saved Successfully. You'll be notified
                  once your token has been generated.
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
                disabled={!appIdea.trim()}
                className="px-8 py-3 bg-primary text-white rounded-full font-bold transition-all shadow-lg disabled:opacity-20 hover:bg-primary-hover"
              >
                Submit
              </button>
            </>
          )}

          {step === "create-token" && (
            <>
              <button
                onClick={() => setStep("get-idea")}
                className="px-6 py-2 text-text-muted hover:text-foreground font-bold transition-colors"
              >
                Back
              </button>
              <button
                onClick={() => setStep("success")}
                disabled={
                  !tokenName.trim() ||
                  !tokenSymbol.trim() ||
                  !creatorWallet.trim()
                }
                className="px-8 py-3 bg-primary text-white rounded-full font-bold transition-all shadow-lg disabled:opacity-20 flex items-center gap-2 hover:bg-primary-hover"
              >
                Create Token
              </button>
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
  );
}
