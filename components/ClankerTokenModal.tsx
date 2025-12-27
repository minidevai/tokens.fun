"use client";

import { useEffect, useRef, useState } from "react";
import { FiUpload, FiX, FiChevronDown, FiChevronUp } from "react-icons/fi";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import { useTokenDeployment } from "@/hooks/useTokenDeployment";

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
  
  // Image (Cloudinary URL)
  imageUrl: string;
  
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
  vestingDuration: string;
  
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
  imageUrl: "",
  contextInterface: "Crystals",
  contextPlatform: "",
  contextMessageId: "",
  contextUserId: "",
  enableDevBuy: false,
  devBuyEthAmount: "0.1",
  enableCreatorVault: false,
  vaultAmount: "10",
  vestingDuration: "30",
  enableSniperTax: false,
  sniperTaxRate: "5",
  sniperTaxDuration: "60",
};

// Admin wallet address - 60% of rewards go here
const ADMIN_WALLET = process.env.NEXT_PUBLIC_ADMIN_WALLET || "";

export function ClankerTokenModal({ open, onClose }: Props) {
  const modalRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { user, authenticated, login } = usePrivy();
  const { wallets } = useWallets();
  const { deployToken, deploying, txHash: deployTxHash, error: deployError, clearError } = useTokenDeployment();

  const [formData, setFormData] = useState<TokenFormData>(initialFormData);
  const [error, setError] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [deploymentResult, setDeploymentResult] = useState<{
    address: string;
    txHash: string;
  } | null>(null);

  // Accordion states
  const [showMetadata, setShowMetadata] = useState(false);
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
        setFormData(prev => ({ ...prev, userWalletAddress: walletAddress }));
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
    value: TokenFormData[K]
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

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingImage(true);
    setError(null);

    try {
      const formDataUpload = new FormData();
      formDataUpload.append("file", file);

      const response = await fetch("/api/upload-image", {
        method: "POST",
        body: formDataUpload,
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "Failed to upload image");
      }

      const data = await response.json();
      updateField("imageUrl", data.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload image");
    } finally {
      setUploadingImage(false);
    }
  };

  const validateForm = (): string | null => {
    if (!formData.name.trim()) return "Token name is required";
    if (!formData.symbol.trim()) return "Token symbol is required";
    if (formData.symbol.length > 10) return "Symbol should be 10 characters or less";
    if (!formData.userWalletAddress.trim()) return "Your wallet address is required for rewards";
    if (!formData.userWalletAddress.startsWith("0x")) return "Wallet address must start with 0x";
    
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

    const validationError = validateForm();
    if (validationError) {
      setError(validationError);
      return;
    }

    setError(null);
    clearError();

    // Deploy token using user's wallet (client-side)
    const result = await deployToken({
      name: formData.name,
      symbol: formData.symbol,
      userWalletAddress: formData.userWalletAddress,
      description: formData.description || undefined,
      socialMediaUrls: formData.socialMediaUrls.filter((url) => url.trim()),
      imageUrl: formData.imageUrl || undefined,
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
            vestingDuration: parseInt(formData.vestingDuration)
          }
        : undefined,
      sniperTax: formData.enableSniperTax
        ? {
            taxRate: parseFloat(formData.sniperTaxRate),
            taxDuration: parseInt(formData.sniperTaxDuration)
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
            <h2 className="text-lg font-semibold text-primary">🎉 Token Deployed!</h2>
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
              <p className="font-mono text-sm break-all">{deploymentResult.address}</p>
            </div>

            <div className="rounded-2xl bg-gray-100 p-4">
              <p className="text-sm text-gray-500 mb-1">Transaction Hash</p>
              <p className="font-mono text-sm break-all">{deploymentResult.txHash}</p>
            </div>

            <div className="flex flex-col gap-2">
              <a
                href={`/coin/${deploymentResult.address}`}
                className="w-full text-center rounded-2xl bg-primary py-3 text-bg font-medium hover:opacity-90 transition-opacity"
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
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-[2.5rem] lg:rounded-[3rem] bg-bg p-6"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-1 sticky top-0 bg-bg pb-4">
          <h2 className="text-lg font-semibold">Create Clanker Token</h2>
          <button
            onClick={onClose}
            className="p-1 hover:bg-gray-100 rounded-full transition-colors"
          >
            <FiX size={20} />
          </button>
        </div>

        <div className="space-y-4">
          {/* Basic Token Info */}
          <div className="space-y-3">
            <h3 className="text-sm font-medium text-gray-700 px-1">Token Details</h3>
            
            <div className="rounded-2xl bg-gray-100 p-4">
              <label className="text-sm text-gray-500">Token Name *</label>
              <input
                value={formData.name}
                onChange={(e) => updateField("name", e.target.value)}
                placeholder="My Awesome Token"
                className="mt-1 w-full bg-transparent text-lg outline-none"
              />
            </div>

            <div className="rounded-2xl bg-gray-100 p-4">
              <label className="text-sm text-gray-500">Symbol *</label>
              <input
                value={formData.symbol}
                onChange={(e) => updateField("symbol", e.target.value.toUpperCase())}
                placeholder="MAT"
                maxLength={10}
                className="mt-1 w-full bg-transparent text-lg outline-none"
              />
            </div>
          </div>

          {/* Image Upload */}
          <div className="rounded-2xl bg-gray-100 p-4">
            <label className="text-sm text-gray-500">Token Image</label>
            <div className="mt-2">
              {formData.imageUrl ? (
                <div className="relative inline-block">
                  <img
                    src={formData.imageUrl}
                    alt="Token"
                    className="w-20 h-20 rounded-xl object-cover"
                  />
                  <button
                    onClick={() => updateField("imageUrl", "")}
                    className="absolute -top-2 -right-2 p-1 bg-red-500 text-white rounded-full"
                  >
                    <FiX size={12} />
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingImage}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl border border-dashed border-gray-300 hover:border-gray-400 transition-colors"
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

          {/* Wallet Configuration */}
          <div className="space-y-3">
            <h3 className="text-sm font-medium text-gray-700 px-1">Wallet Configuration</h3>
            
            <div className="rounded-2xl bg-gray-100 p-4">
              <label className="text-sm text-gray-500">Your Wallet Address (for 40% rewards) *</label>
              <input
                value={formData.userWalletAddress}
                onChange={(e) => updateField("userWalletAddress", e.target.value)}
                placeholder="0x..."
                className="mt-1 w-full bg-transparent text-sm font-mono outline-none"
              />
            </div>

            <div className="rounded-2xl bg-blue-50 border border-blue-200 p-4">
              <p className="text-sm text-blue-700">
                <strong>🔒 User-Signed Deployment</strong>
              </p>
              <p className="mt-1 text-xs text-blue-600">
                You'll sign the deployment transaction with your wallet. You'll appear as the on-chain creator and pay gas fees.
              </p>
            </div>
          </div>

          {/* Metadata Accordion */}
          <div className="rounded-2xl bg-gray-100 overflow-hidden">
            <button
              onClick={() => setShowMetadata(!showMetadata)}
              className="w-full flex items-center justify-between p-4"
            >
              <span className="text-sm font-medium">Metadata (Optional)</span>
              {showMetadata ? <FiChevronUp /> : <FiChevronDown />}
            </button>
            
            {showMetadata && (
              <div className="px-4 pb-4 space-y-3">
                <div>
                  <label className="text-sm text-gray-500">Description</label>
                  <textarea
                    value={formData.description}
                    onChange={(e) => updateField("description", e.target.value)}
                    placeholder="Describe your token..."
                    rows={3}
                    className="mt-1 w-full bg-white rounded-xl p-3 text-sm outline-none resize-none"
                  />
                </div>

                <div>
                  <label className="text-sm text-gray-500">Social Media URLs</label>
                  {formData.socialMediaUrls.map((url, index) => (
                    <div key={index} className="flex gap-2 mt-1">
                      <input
                        value={url}
                        onChange={(e) => updateSocialUrl(index, e.target.value)}
                        placeholder="https://twitter.com/..."
                        className="flex-1 bg-white rounded-xl p-2 text-sm outline-none"
                      />
                      {formData.socialMediaUrls.length > 1 && (
                        <button
                          onClick={() => removeSocialUrl(index)}
                          className="p-2 text-red-500 hover:bg-red-50 rounded-xl"
                        >
                          <FiX size={16} />
                        </button>
                      )}
                    </div>
                  ))}
                  <button
                    onClick={addSocialUrl}
                    className="mt-2 text-sm text-primary hover:underline"
                  >
                    + Add another URL
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Context Accordion */}
          <div className="rounded-2xl bg-gray-100 overflow-hidden">
            <button
              onClick={() => setShowContext(!showContext)}
              className="w-full flex items-center justify-between p-4"
            >
              <span className="text-sm font-medium">Social Context (Optional)</span>
              {showContext ? <FiChevronUp /> : <FiChevronDown />}
            </button>
            
            {showContext && (
              <div className="px-4 pb-4 space-y-3">
                <div>
                  <label className="text-sm text-gray-500">Platform</label>
                  <select
                    value={formData.contextPlatform}
                    onChange={(e) => updateField("contextPlatform", e.target.value)}
                    className="mt-1 w-full bg-white rounded-xl p-2 text-sm outline-none"
                  >
                    <option value="">Select platform...</option>
                    <option value="farcaster">Farcaster</option>
                    <option value="twitter">Twitter</option>
                    <option value="telegram">Telegram</option>
                    <option value="discord">Discord</option>
                  </select>
                </div>

                <div>
                  <label className="text-sm text-gray-500">Message ID</label>
                  <input
                    value={formData.contextMessageId}
                    onChange={(e) => updateField("contextMessageId", e.target.value)}
                    placeholder="Cast hash, tweet ID, etc."
                    className="mt-1 w-full bg-white rounded-xl p-2 text-sm outline-none"
                  />
                </div>

                <div>
                  <label className="text-sm text-gray-500">User ID</label>
                  <input
                    value={formData.contextUserId}
                    onChange={(e) => updateField("contextUserId", e.target.value)}
                    placeholder="FID, Twitter ID, etc."
                    className="mt-1 w-full bg-white rounded-xl p-2 text-sm outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Dev Buy Accordion */}
          <div className="rounded-2xl bg-gray-100 overflow-hidden">
            <button
              onClick={() => setShowDevBuy(!showDevBuy)}
              className="w-full flex items-center justify-between p-4"
            >
              <span className="text-sm font-medium">Dev Buy (Optional)</span>
              {showDevBuy ? <FiChevronUp /> : <FiChevronDown />}
            </button>
            
            {showDevBuy && (
              <div className="px-4 pb-4 space-y-3">
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.enableDevBuy}
                    onChange={(e) => updateField("enableDevBuy", e.target.checked)}
                    className="w-4 h-4 rounded"
                  />
                  <span className="text-sm">Enable initial token purchase</span>
                </label>

                {formData.enableDevBuy && (
                  <div>
                    <label className="text-sm text-gray-500">ETH Amount</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={formData.devBuyEthAmount}
                      onChange={(e) => updateField("devBuyEthAmount", e.target.value)}
                      placeholder="0.1"
                      className="mt-1 w-full bg-white rounded-xl p-2 text-sm outline-none"
                    />
                    <p className="mt-1 text-xs text-gray-400">
                      Amount of ETH to spend buying your token at launch
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Creator Vault Accordion */}
          <div className="rounded-2xl bg-gray-100 overflow-hidden">
            <button
              onClick={() => setShowCreatorVault(!showCreatorVault)}
              className="w-full flex items-center justify-between p-4"
            >
              <span className="text-sm font-medium">Creator Vault (Optional)</span>
              {showCreatorVault ? <FiChevronUp /> : <FiChevronDown />}
            </button>
            
            {showCreatorVault && (
              <div className="px-4 pb-4 space-y-3">
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.enableCreatorVault}
                    onChange={(e) => updateField("enableCreatorVault", e.target.checked)}
                    className="w-4 h-4 rounded"
                  />
                  <span className="text-sm">Enable creator vault with vesting</span>
                </label>

                {formData.enableCreatorVault && (
                  <>
                    <div>
                      <label className="text-sm text-gray-500">Vault Amount (%)</label>
                      <input
                        type="number"
                        step="1"
                        min="0"
                        max="100"
                        value={formData.vaultAmount}
                        onChange={(e) => updateField("vaultAmount", e.target.value)}
                        placeholder="10"
                        className="mt-1 w-full bg-white rounded-xl p-2 text-sm outline-none"
                      />
                      <p className="mt-1 text-xs text-gray-400">
                        Percentage of tokens to lock in vault
                      </p>
                    </div>
                    
                    <div>
                      <label className="text-sm text-gray-500">Vesting Duration (days)</label>
                      <input
                        type="number"
                        step="1"
                        min="1"
                        value={formData.vestingDuration}
                        onChange={(e) => updateField("vestingDuration", e.target.value)}
                        placeholder="30"
                        className="mt-1 w-full bg-white rounded-xl p-2 text-sm outline-none"
                      />
                      <p className="mt-1 text-xs text-gray-400">
                        Number of days until tokens unlock
                      </p>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Token Configuration Summary */}
          <div className="rounded-2xl bg-gradient-to-br from-blue-50 to-indigo-50 border border-blue-200 p-4">
            <p className="font-semibold text-blue-900 mb-2 flex items-center gap-2">
              <span className="text-lg">ℹ️</span> Configuration Summary
            </p>
            <div className="space-y-1 text-sm text-blue-800">
              <p>• <strong>Fee Type:</strong> Dynamic (1% base)</p>
              <p>• <strong>Rewards:</strong> 40% creator / 60% platform</p>
              <p>• <strong>Pool:</strong> WETH paired, ~10 ETH starting mcap</p>
              <p>• <strong>Network:</strong> Base (Mainnet)</p>
              {formData.enableCreatorVault && (
                <p>• <strong>Vault:</strong> {formData.vaultAmount}% locked for {formData.vestingDuration} days</p>
              )}
            </div>
          </div>

          {(error || deployError) && (
            <p className="text-sm text-red-500 px-1">{error || deployError}</p>
          )}

          {deployTxHash && !deploymentResult && (
            <div className="rounded-2xl bg-green-50 border border-green-200 p-4">
              <p className="text-sm text-green-700">
                <strong>✓ Transaction Submitted</strong>
              </p>
              <p className="mt-1 text-xs text-green-600 font-mono break-all">
                {deployTxHash}
              </p>
              <p className="mt-1 text-xs text-green-600">
                Waiting for confirmation...
              </p>
            </div>
          )}

          {/* Deploy Button */}
          <button
            onClick={handleDeploy}
            disabled={deploying}
            className="w-full rounded-2xl bg-primary py-3 text-bg font-medium disabled:opacity-50 hover:opacity-90 transition-opacity"
          >
            {!authenticated || !wallets.length
              ? "Connect Wallet to Deploy"
              : deploying
              ? "Deploying Token..."
              : "Deploy Token"}
          </button>
        </div>
      </div>
    </div>
  );
}
