"use client";

import { useEffect, useRef, useState } from "react";
import { FiUpload, FiX, FiChevronDown, FiAlertCircle } from "react-icons/fi";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import { useTokenDeployment } from "@/hooks/useTokenDeployment";
import { useClankerDeployment } from "@/hooks/useClankerDeployment";
import { useActiveChain } from "@/app/providers/ChainProvider";
import { useEnsureNetwork } from "@/hooks/useEnsureNetwork";
import { FieldLabel, SectionHeader } from "@/components/ui/FieldBits";
import { CustomSelect } from "../ui/CustomSelect";

interface Props {
  open: boolean;
  onClose: () => void;
}

interface TokenFormData {
  // Basic Token Config
  name: string;
  symbol: string;

  // User Wallet (for rewards split)
  userWalletAddress: string;

  // Metadata
  description: string;
  socialMediaUrls: string[];

  // Builder Social Links
  builderSocialUrls: string[];

  // Image (Cloudinary URL for display)
  imageUrl: string;
  // IPFS metadata URI for on-chain tokenURI (set after upload)
  tokenURI: string;

  // Context (Social Provenance)
  contextInterface: string;
  contextPlatform: string;
  contextMessageId: string;
  contextUserId: string;

  // Dev Buy
  enableDevBuy: boolean;
  devBuyEthAmount: string;

  // Creator Vault
  enableCreatorVault: boolean;
  vaultAmount: string;
  lockupDays: string;
  vestingDays: string;

  // Sniper Tax
  enableSniperTax: boolean;
  sniperTaxRate: string;
  sniperTaxDuration: string;
}

const initialFormData: TokenFormData = {
  name: "",
  symbol: "",
  userWalletAddress: "",
  description: "",
  socialMediaUrls: [""],
  builderSocialUrls: [""],
  imageUrl: "",
  tokenURI: "",
  contextInterface: "Tokens",
  contextPlatform: "",
  contextMessageId: "",
  contextUserId: "",
  enableDevBuy: false,
  devBuyEthAmount: "0.1",
  enableCreatorVault: false,
  vaultAmount: "10",
  lockupDays: "7",
  vestingDays: "",
  enableSniperTax: false,
  sniperTaxRate: "5",
  sniperTaxDuration: "60",
};

// Admin wallet address - 60% of rewards go here
const ADMIN_WALLET = process.env.NEXT_PUBLIC_ADMIN_WALLET || "";

// Infer a platform label from a social URL (Clanker metadata wants {platform,url}).
function deriveSocialPlatform(url: string): string {
  const u = url.toLowerCase();
  if (u.includes("x.com") || u.includes("twitter.com")) return "x";
  if (u.includes("t.me") || u.includes("telegram")) return "telegram";
  if (u.includes("discord")) return "discord";
  if (u.includes("warpcast") || u.includes("farcaster")) return "farcaster";
  return "website";
}

export function ClankerTokenModal({ open, onClose }: Props) {
  const modalRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { user, authenticated, login, getAccessToken } = usePrivy();
  const { wallets } = useWallets();
  const {
    deployToken,
    deploying,
    txHash: deployTxHash,
    error: deployError,
    clearError,
  } = useTokenDeployment();
  // Arbitrum/Clanker deploy path (additive — used when the toggle is Arbitrum).
  const { deployToken: deployClanker, deploying: deployingClanker } =
    useClankerDeployment();
  const { chainId: activeChainId, chain: activeChain } = useActiveChain();
  const isArbitrum = activeChainId === 42161;
  const { isCorrectNetwork, isSwitching, switchError, retrySwitchNetwork } =
    useEnsureNetwork(activeChainId);

  // Read referral from URL ?ref= param
  const [referrerWallet, setReferrerWallet] = useState<string | null>(null);
  const [referralCode, setReferralCode] = useState<string | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const refCode = params.get("ref");
    if (refCode) {
      setReferralCode(refCode);
      fetch(`/api/referral/lookup?code=${encodeURIComponent(refCode)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data?.walletAddress) setReferrerWallet(data.walletAddress);
        })
        .catch(() => {});
    }
  }, []);

  const [formData, setFormData] = useState<TokenFormData>(initialFormData);
  const [error, setError] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [deploymentResult, setDeploymentResult] = useState<{
    address: string;
    txHash: string;
  } | null>(null);

  // Accordion states
  const [showMetadata, setShowMetadata] = useState(false);
  const [showBuilder, setShowBuilder] = useState(false);
  const [showContext, setShowContext] = useState(false);
  const [showDevBuy, setShowDevBuy] = useState(false);
  const [showCreatorVault, setShowCreatorVault] = useState(false);
  const [showSniperTax, setShowSniperTax] = useState(false);

  useEffect(() => {
    document.body.classList.toggle("modal-open", open);
    return () => document.body.classList.remove("modal-open");
  }, [open]);

  // Auto-fill wallet address from connected wallet
  useEffect(() => {
    if (authenticated && wallets.length > 0 && !formData.userWalletAddress) {
      const walletAddress = wallets[0].address;
      if (walletAddress) {
        setFormData((prev) => ({ ...prev, userWalletAddress: walletAddress }));
      }
    }
  }, [authenticated, wallets, formData.userWalletAddress]);

  // Reset form when modal closes
  useEffect(() => {
    if (!open) {
      setFormData(initialFormData);
      setError(null);
      setDeploymentResult(null);
      clearError();
    }
  }, [open, clearError]);

  const updateField = <K extends keyof TokenFormData>(
    field: K,
    value: TokenFormData[K],
  ) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const updateSocialUrl = (index: number, value: string) => {
    const newUrls = [...formData.socialMediaUrls];
    newUrls[index] = value;
    setFormData((prev) => ({ ...prev, socialMediaUrls: newUrls }));
  };

  const addSocialUrl = () => {
    setFormData((prev) => ({
      ...prev,
      socialMediaUrls: [...prev.socialMediaUrls, ""],
    }));
  };

  const removeSocialUrl = (index: number) => {
    if (formData.socialMediaUrls.length > 1) {
      const newUrls = formData.socialMediaUrls.filter((_, i) => i !== index);
      setFormData((prev) => ({ ...prev, socialMediaUrls: newUrls }));
    }
  };

  const updateBuilderSocialUrl = (index: number, value: string) => {
    const newUrls = [...formData.builderSocialUrls];
    newUrls[index] = value;
    setFormData((prev) => ({ ...prev, builderSocialUrls: newUrls }));
  };

  const addBuilderSocialUrl = () => {
    setFormData((prev) => ({
      ...prev,
      builderSocialUrls: [...prev.builderSocialUrls, ""],
    }));
  };

  const removeBuilderSocialUrl = (index: number) => {
    if (formData.builderSocialUrls.length > 1) {
      const newUrls = formData.builderSocialUrls.filter((_, i) => i !== index);
      setFormData((prev) => ({ ...prev, builderSocialUrls: newUrls }));
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingImage(true);
    setError(null);

    try {
      const formDataUpload = new FormData();
      formDataUpload.append("file", file);
      // Include name/symbol for IPFS metadata JSON
      formDataUpload.append("name", formData.name || "");
      formDataUpload.append("symbol", formData.symbol || "");

      const modalAuthToken = await getAccessToken();
      const response = await fetch("/api/upload-image", {
        method: "POST",
        headers: modalAuthToken
          ? { Authorization: `Bearer ${modalAuthToken}` }
          : {},
        body: formDataUpload,
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "Failed to upload image");
      }

      const data = await response.json();
      updateField("imageUrl", data.url);
      // Store IPFS tokenURI for on-chain use (Doppler DERC20)
      if (data.tokenURI) {
        updateField("tokenURI", data.tokenURI);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload image");
    } finally {
      setUploadingImage(false);
    }
  };

  const validateForm = (): string | null => {
    if (!formData.name.trim()) return "Token name is required";
    if (!formData.symbol.trim()) return "Token symbol is required";
    if (formData.symbol.length > 10)
      return "Symbol should be 10 characters or less";
    if (!formData.userWalletAddress.trim())
      return "Your wallet address is required for rewards";
    if (!formData.userWalletAddress.startsWith("0x"))
      return "Wallet address must start with 0x";

    if (formData.enableDevBuy) {
      const ethAmount = parseFloat(formData.devBuyEthAmount);
      if (isNaN(ethAmount) || ethAmount <= 0) {
        return "Dev buy amount must be a positive number";
      }
    }

    return null;
  };

  const handleDeploy = async () => {
    // Check if wallet is connected
    if (!authenticated || !wallets.length) {
      login();
      return;
    }

    // Check if on correct network
    if (!isCorrectNetwork) {
      setError(`Please switch to ${activeChain.displayName} network to deploy your token`);
      return;
    }

    const validationError = validateForm();
    if (validationError) {
      setError(validationError);
      return;
    }

    setError(null);
    clearError();

    // ── Arbitrum / Clanker deploy path (additive). 40/50/10 all-WETH economics
    // are applied inside the hook (buildArbitrumLaunchConfig). Reuses the same
    // formData.tokenURI produced by /api/upload-image as the Base path. ──
    if (isArbitrum) {
      const platformWallet = (process.env.NEXT_PUBLIC_ADMIN_WALLET || ADMIN_WALLET) as `0x${string}`;
      const buybackWallet = process.env.NEXT_PUBLIC_BUYBACK_WALLET as `0x${string}` | undefined;
      const arbResult = await deployClanker({
        name: formData.name,
        symbol: formData.symbol,
        tokenURI: formData.tokenURI || formData.imageUrl,
        platformWallet,
        buybackWallet,
        description: formData.description || undefined,
        socialMediaUrls: formData.socialMediaUrls
          .filter((url) => url.trim())
          .map((url) => ({ platform: deriveSocialPlatform(url), url })),
        devBuyEth: formData.enableDevBuy ? parseFloat(formData.devBuyEthAmount) : undefined,
        vesting: formData.enableCreatorVault
          ? {
              percentage: parseFloat(formData.vaultAmount),
              lockupDays: parseInt(formData.lockupDays),
              ...(formData.vestingDays ? { vestingDays: parseInt(formData.vestingDays) } : {}),
            }
          : undefined,
      });
      if (arbResult.success && arbResult.tokenAddress && arbResult.txHash) {
        setDeploymentResult({ address: arbResult.tokenAddress, txHash: arbResult.txHash });
      } else if (arbResult.error) {
        setError(arbResult.error);
      }
      return;
    }

    // Deploy token using user's wallet (client-side)
    const result = await deployToken({
      name: formData.name,
      symbol: formData.symbol,
      userWalletAddress: formData.userWalletAddress,
      description: formData.description || undefined,
      socialMediaUrls: formData.socialMediaUrls.filter((url) => url.trim()),
      imageUrl: formData.imageUrl || undefined,
      tokenURI: formData.tokenURI || undefined,
      referrerWallet: referrerWallet || undefined,
      referralCode: referralCode || undefined,
      context: {
        interface: formData.contextInterface,
        platform: formData.contextPlatform || undefined,
        messageId: formData.contextMessageId || undefined,
        id: formData.contextUserId || undefined,
      },
      devBuy: formData.enableDevBuy
        ? { ethAmount: parseFloat(formData.devBuyEthAmount) }
        : undefined,
      creatorVault: formData.enableCreatorVault
        ? {
            vaultAmount: parseFloat(formData.vaultAmount),
            lockupDays: parseInt(formData.lockupDays),
            ...(formData.vestingDays && {
              vestingDays: parseInt(formData.vestingDays),
            }),
          }
        : undefined,
    });

    if (result.success && result.tokenAddress && result.txHash) {
      setDeploymentResult({
        address: result.tokenAddress,
        txHash: result.txHash,
      });
    } else if (result.error) {
      setError(result.error);
    }
  };

  if (!open) return null;

  // Success view
  if (deploymentResult) {
    return (
      <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 p-4">
        <div
          ref={modalRef}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-md rounded-[2.5rem] lg:rounded-[3rem] bg-bg p-6"
        >
          <div className="flex items-center justify-between px-1">
            <h2 className="text-lg font-semibold text-primary">
              Token Deployed!
            </h2>
            <button
              onClick={onClose}
              className="p-1 hover:bg-gray-100 rounded-full transition-colors"
            >
              <FiX size={20} />
            </button>
          </div>

          <div className="mt-6 space-y-4">
            <div className="rounded-2xl bg-gray-100 p-4">
              <p className="text-sm text-gray-500 mb-1">Token Address</p>
              <p className="font-mono text-sm break-all">
                {deploymentResult.address}
              </p>
            </div>

            <div className="rounded-2xl bg-gray-100 p-4">
              <p className="text-sm text-gray-500 mb-1">Transaction Hash</p>
              <p className="font-mono text-sm break-all">
                {deploymentResult.txHash}
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <a
                href={`/coin/${deploymentResult.address}`}
                className="w-full text-center rounded-2xl bg-primary py-3 text-primary-foreground font-medium hover:opacity-90 transition-opacity"
              >
                View on Tokens.fun
              </a>
              <a
                href={`https://basescan.org/address/${deploymentResult.address}`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full text-center rounded-2xl border border-gray-300 py-3 font-medium hover:bg-gray-50 transition-colors"
              >
                View on BaseScan
              </a>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 p-4">
      <div
        ref={modalRef}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[90vh] rounded-[2.5rem] lg:rounded-[3rem] bg-bg overflow-hidden flex flex-col"
      >
        {/* Header*/}
        <div className="flex items-center justify-between px-7 pt-6 pb-4 bg-bg">
          <h2 className="text-lg font-semibold font-title">
            Create Clanker Token
          </h2>
          <button
            onClick={onClose}
            className="p-1 hover:bg-gray-100 rounded-full transition-colors"
          >
            <FiX size={20} />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto custom-scrollbar pr-1">
          <div className="px-6 py-6 space-y-6">
            {/* Basic Token Info */}
            <div className="space-y-4">
              <div>
                <FieldLabel label="Token Name" required />
                <input
                  value={formData.name}
                  onChange={(e) => updateField("name", e.target.value)}
                  placeholder="My Awesome Token"
                  className="w-full rounded-xl p-4 text-sm outline-none transition border border-gray-200 focus:border-gray-600 focus:ring-1 focus:ring-gray-600"
                />
              </div>

              <div>
                <FieldLabel label="Token Symbol" required />
                <input
                  value={formData.symbol}
                  onChange={(e) =>
                    updateField("symbol", e.target.value.toUpperCase())
                  }
                  placeholder="MAT"
                  maxLength={10}
                  className="w-full rounded-xl p-4 text-sm outline-none transition border border-gray-200 focus:border-gray-600 focus:ring-1 focus:ring-gray-600"
                />
              </div>

              <div>
                <FieldLabel label="Token Image" />
                <div className="mt-2">
                  {formData.imageUrl ? (
                    <div className="relative inline-block">
                      <img
                        src={formData.imageUrl}
                        alt="Token"
                        className="w-20 h-20 rounded-xl object-cover border border-gray-200"
                      />
                      <button
                        onClick={() => updateField("imageUrl", "")}
                        className="absolute -top-2 -right-2 p-1 bg-red-500 text-white rounded-full hover:bg-red-600 transition-colors"
                      >
                        <FiX size={12} />
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploadingImage}
                      className="flex items-center gap-2 px-4 py-3 rounded-xl border border-dashed border-gray-300 hover:border-border-hover transition-colors disabled:opacity-50"
                    >
                      <FiUpload />
                      {uploadingImage ? "Uploading..." : "Upload Image"}
                    </button>
                  )}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                </div>
              </div>
            </div>

            {/* Wallet Configuration */}
            <div className="space-y-4">
              <div>
                <FieldLabel
                  label="Your Wallet Address (for 40% rewards)"
                  required
                />
                <input
                  value={formData.userWalletAddress}
                  onChange={(e) =>
                    updateField("userWalletAddress", e.target.value)
                  }
                  placeholder="0x..."
                  className="w-full rounded-xl p-4 text-sm font-mono outline-none transition border border-gray-200 focus:border-gray-600 focus:ring-1 focus:ring-gray-600"
                />
              </div>

              <div className="rounded-xl bg-gradient-to-br from-blue-50 to-indigo-50 border border-blue-200 p-4">
                <p className="text-blue-900 font-medium">
                  User-Signed Deployment
                </p>
                <p className="mt-1 text-xs text-blue-800">
                  You'll sign the deployment transaction with your wallet.
                  You'll appear as the on-chain creator and pay gas fees.
                </p>
              </div>
            </div>

            {/* Metadata Accordion */}
            <div>
              <SectionHeader
                title="Metadata (Optional)"
                isOpen={showMetadata}
                onToggle={() => setShowMetadata(!showMetadata)}
              />

              {showMetadata && (
                <div className="mt-4 space-y-4">
                  <div>
                    <FieldLabel label="Description" />
                    <textarea
                      value={formData.description}
                      onChange={(e) =>
                        updateField("description", e.target.value)
                      }
                      placeholder="Describe your token..."
                      rows={3}
                      className="w-full rounded-xl p-4 text-sm outline-none resize-none transition border border-gray-200 focus:border-gray-600 focus:ring-1 focus:ring-gray-600"
                    />
                  </div>

                  <div>
                    <FieldLabel label="Social Media URLs" />
                    {formData.socialMediaUrls.map((url, index) => (
                      <div key={index} className="flex gap-2 mt-2">
                        <input
                          value={url}
                          onChange={(e) =>
                            updateSocialUrl(index, e.target.value)
                          }
                          placeholder="https://twitter.com/..."
                          className="flex-1 rounded-xl p-3 text-sm outline-none transition border border-gray-200 focus:border-gray-600 focus:ring-1 focus:ring-gray-600"
                        />
                        {formData.socialMediaUrls.length > 1 && (
                          <button
                            onClick={() => removeSocialUrl(index)}
                            className="p-3 text-red-500 hover:bg-red-50 rounded-xl transition-colors"
                          >
                            <FiX size={16} />
                          </button>
                        )}
                      </div>
                    ))}
                    <button
                      onClick={addSocialUrl}
                      className="mt-2 text-sm text-emerald-600 hover:text-emerald-700 font-medium"
                    >
                      + Add another URL
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Builder Accordion */}
            <div>
              <SectionHeader
                title="Builder (Optional)"
                isOpen={showBuilder}
                onToggle={() => setShowBuilder(!showBuilder)}
              />

              {showBuilder && (
                <div className="mt-4 space-y-4">
                  <div>
                    <FieldLabel label="Social Media URLs" />
                    {formData.builderSocialUrls.map((url, index) => (
                      <div key={index} className="flex gap-2 mt-2">
                        <input
                          value={url}
                          onChange={(e) =>
                            updateBuilderSocialUrl(index, e.target.value)
                          }
                          placeholder="https://twitter.com/..."
                          className="flex-1 rounded-xl p-3 text-sm outline-none transition border border-gray-200 focus:border-gray-600 focus:ring-1 focus:ring-gray-600"
                        />
                        {formData.builderSocialUrls.length > 1 && (
                          <button
                            onClick={() => removeBuilderSocialUrl(index)}
                            className="p-3 text-red-500 hover:bg-red-50 rounded-xl transition-colors"
                          >
                            <FiX size={16} />
                          </button>
                        )}
                      </div>
                    ))}
                    <button
                      onClick={addBuilderSocialUrl}
                      className="mt-2 text-sm text-emerald-600 hover:text-emerald-700 font-medium"
                    >
                      + Add another URL
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Context Accordion */}
            <div>
              <SectionHeader
                title="Social Context (Optional)"
                isOpen={showContext}
                onToggle={() => setShowContext(!showContext)}
              />

              {showContext && (
                <div className="mt-4 space-y-4">
                  <div>
                    <FieldLabel label="Platform" />
                    <div className="relative">
                      <CustomSelect
                        value={formData.contextPlatform}
                        onChange={(value) =>
                          updateField("contextPlatform", value)
                        }
                        options={[
                          { value: "", label: "Select platform..." },
                          { value: "farcaster", label: "Farcaster" },
                          { value: "twitter", label: "Twitter" },
                          { value: "telegram", label: "Telegram" },
                          { value: "discord", label: "Discord" },
                        ]}
                        placeholder="Select platform..."
                      />
                      <div className="absolute inset-y-0 right-0 flex items-center pr-4 pointer-events-none">
                        <FiChevronDown className="text-gray-400" size={20} />
                      </div>
                    </div>
                  </div>

                  <div>
                    <FieldLabel label="Message ID" />
                    <input
                      value={formData.contextMessageId}
                      onChange={(e) =>
                        updateField("contextMessageId", e.target.value)
                      }
                      placeholder="Cast hash, tweet ID, etc."
                      className="w-full rounded-xl p-4 text-sm outline-none transition border border-gray-200 focus:border-gray-600 focus:ring-1 focus:ring-gray-600"
                    />
                  </div>

                  <div>
                    <FieldLabel label="User ID" />
                    <input
                      value={formData.contextUserId}
                      onChange={(e) =>
                        updateField("contextUserId", e.target.value)
                      }
                      placeholder="FID, Twitter ID, etc."
                      className="w-full rounded-xl p-4 text-sm outline-none transition border border-gray-200 focus:border-gray-600 focus:ring-1 focus:ring-gray-600"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Dev Buy Accordion */}
            <div>
              <SectionHeader
                title="Dev Buy (Optional)"
                isOpen={showDevBuy}
                onToggle={() => setShowDevBuy(!showDevBuy)}
              />

              {showDevBuy && (
                <div className="mt-4 space-y-4">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.enableDevBuy}
                      onChange={(e) =>
                        updateField("enableDevBuy", e.target.checked)
                      }
                      className="w-4 h-4 rounded border-gray-300 text-emerald-500 focus:ring-emerald-500"
                    />
                    <span className="text-sm text-gray-700">
                      Enable initial token purchase
                    </span>
                  </label>

                  {formData.enableDevBuy && (
                    <div>
                      <FieldLabel label="ETH Amount" />
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={formData.devBuyEthAmount}
                        onChange={(e) =>
                          updateField("devBuyEthAmount", e.target.value)
                        }
                        placeholder="0.1"
                        className="w-full rounded-xl p-4 text-sm outline-none transition border border-gray-200 focus:border-gray-600 focus:ring-1 focus:ring-gray-600"
                      />
                      <p className="mt-2 text-xs text-gray-500">
                        Amount of ETH to spend buying your token at launch
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Creator Vault Accordion */}
            <div>
              <SectionHeader
                title="Creator Vault (Optional)"
                isOpen={showCreatorVault}
                onToggle={() => setShowCreatorVault(!showCreatorVault)}
              />

              {showCreatorVault && (
                <div className="mt-4 space-y-4">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.enableCreatorVault}
                      onChange={(e) =>
                        updateField("enableCreatorVault", e.target.checked)
                      }
                      className="w-4 h-4 rounded border-gray-300 text-emerald-500 focus:ring-emerald-500"
                    />
                    <span className="text-sm text-gray-700">
                      Enable creator vault with vesting
                    </span>
                  </label>

                  {formData.enableCreatorVault && (
                    <>
                      <div>
                        <FieldLabel label="Vault Amount (%)" />
                        <input
                          type="number"
                          step="1"
                          min="0"
                          max="100"
                          value={formData.vaultAmount}
                          onChange={(e) =>
                            updateField("vaultAmount", e.target.value)
                          }
                          placeholder="10"
                          className="w-full rounded-xl p-4 text-sm outline-none transition border border-gray-200 focus:border-gray-600 focus:ring-1 focus:ring-gray-600"
                        />
                        <p className="mt-2 text-xs text-gray-500">
                          Percentage of tokens to lock in vault
                        </p>
                      </div>

                      <div>
                        <FieldLabel label="Lockup Duration (days)" />
                        <input
                          type="number"
                          step="1"
                          min="7"
                          value={formData.lockupDays}
                          onChange={(e) =>
                            updateField("lockupDays", e.target.value)
                          }
                          placeholder="7"
                          className="w-full rounded-xl p-4 text-sm outline-none transition border border-gray-200 focus:border-gray-600 focus:ring-1 focus:ring-gray-600"
                        />
                        <p className="mt-2 text-xs text-gray-500">
                          Number of days tokens are completely locked (minimum
                          7)
                        </p>
                      </div>

                      <div>
                        <FieldLabel label="Vesting Duration (days) - Optional" />
                        <input
                          type="number"
                          step="1"
                          min="0"
                          value={formData.vestingDays}
                          onChange={(e) =>
                            updateField("vestingDays", e.target.value)
                          }
                          placeholder="0"
                          className="w-full rounded-xl p-4 text-sm outline-none transition border border-gray-200 focus:border-gray-600 focus:ring-1 focus:ring-gray-600"
                        />
                        <p className="mt-2 text-xs text-gray-500">
                          Linear vesting period after lockup ends (leave empty
                          for immediate unlock)
                        </p>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Token Configuration Summary */}
            <div className="rounded-xl bg-gradient-to-br from-blue-50 to-indigo-50 border border-blue-200 p-4">
              <p className="font-medium text-blue-900 mb-3">
                Configuration Summary
              </p>
              <ul className="space-y-1 text-sm text-blue-800 list-disc list-inside">
                <li>
                  <strong>Fee Type:</strong> Dynamic (1% base)
                </li>
                <li>
                  <strong>Rewards:</strong> 40% creator / 60% platform
                </li>
                <li>
                  <strong>Pool:</strong> WETH paired, ~10 ETH starting mcap
                </li>
                <li>
                  <strong>Network:</strong> Base (Mainnet)
                </li>
                {formData.enableCreatorVault && (
                  <li>
                    <strong>Vault:</strong> {formData.vaultAmount}% locked for{" "}
                    {formData.lockupDays} days
                    {formData.vestingDays &&
                      `, ${formData.vestingDays} days vesting`}
                  </li>
                )}
              </ul>
            </div>

            {(error || deployError) && (
              <div className="rounded-xl bg-red-50 border border-red-200 p-4">
                <p className="text-sm text-red-700">{error || deployError}</p>
              </div>
            )}

            {deployTxHash && !deploymentResult && (
              <div className="rounded-xl bg-green-50 border border-green-200 p-4">
                <p className="text-sm text-green-700 font-medium">
                  ✓ Transaction Submitted
                </p>
                <p className="mt-1 text-xs text-green-600 font-mono break-all">
                  {deployTxHash}
                </p>
                <p className="mt-1 text-xs text-green-600">
                  Waiting for confirmation...
                </p>
              </div>
            )}

            {/* Network Warning */}
            {authenticated && wallets.length > 0 && !isCorrectNetwork && (
              <div className="rounded-xl bg-orange-50 border border-orange-200 p-4">
                <div className="flex items-start gap-3">
                  <div className="flex-shrink-0 w-8 h-8 rounded-full bg-orange-100 flex items-center justify-center">
                    <FiAlertCircle className="w-5 h-5 text-orange-600" />
                  </div>
                  <div className="flex-1">
                    <p className="text-sm font-semibold text-orange-700">
                      Wrong Network
                    </p>
                    <p className="text-xs text-orange-600 mt-0.5">
                      {isSwitching
                        ? `Switching to ${activeChain.displayName} network...`
                        : switchError
                          ? switchError
                          : `Please switch to ${activeChain.displayName} network to deploy`}
                    </p>
                  </div>
                </div>
                {switchError && (
                  <button
                    onClick={retrySwitchNetwork}
                    disabled={isSwitching}
                    className="mt-3 w-full py-2 rounded-xl bg-orange-100 hover:bg-orange-200 transition-colors text-orange-700 text-sm font-medium disabled:opacity-50"
                  >
                    {isSwitching ? "Switching..." : `Retry Switch to ${activeChain.displayName}`}
                  </button>
                )}
              </div>
            )}

            {/* Deploy Button */}
            <button
              onClick={handleDeploy}
              disabled={
                deploying ||
                deployingClanker ||
                (!isCorrectNetwork && authenticated && wallets.length > 0) ||
                isSwitching
              }
              className="w-full rounded-full bg-primary py-3 text-primary-foreground font-medium disabled:opacity-50 hover:bg-[#28a84d] transition-all"
            >
              {!authenticated || !wallets.length
                ? "Connect Wallet to Deploy"
                : !isCorrectNetwork
                  ? `Switch to ${activeChain.displayName} Network`
                  : isSwitching
                    ? "Switching Network..."
                    : deploying || deployingClanker
                      ? "Deploying Token..."
                      : "Deploy Token"}
            </button>
          </div>
        </div>
        <div className="h-24 bg-transparent"></div>
      </div>
    </div>
  );
}
