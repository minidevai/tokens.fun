"use client";

import { useEffect, useRef, useState } from "react";
import { FiUpload, FiX, FiAlertCircle } from "react-icons/fi";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import { useTokenDeployment } from "@/hooks/useTokenDeployment";
import { useEnsureBaseNetwork } from "@/hooks/useEnsureBaseNetwork";
import { FieldLabel } from "@/components/ui/FieldBits";

interface Props {
  referralCode?: string;
}

// Simple coin launch: name, symbol, image, description. tokenSource "agent"
// makes the coin page chart-only, and it redirects to /coin.
export default function CreateAgentCoin({ referralCode }: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { authenticated, user, login, getAccessToken } = usePrivy();
  const { wallets } = useWallets();
  const {
    deployToken,
    deploying,
    txHash: deployTxHash,
    error: deployError,
    clearError,
  } = useTokenDeployment();
  const { isCorrectNetwork, isSwitching, switchError, retrySwitchNetwork } =
    useEnsureBaseNetwork();

  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [description, setDescription] = useState("");

  const [imageUrl, setImageUrl] = useState("");
  const [tokenURI, setTokenURI] = useState("");
  const [uploadingImage, setUploadingImage] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ address: string; txHash: string } | null>(null);

  const [referrerWallet, setReferrerWallet] = useState<string | null>(null);
  useEffect(() => {
    if (!referralCode) return;
    fetch(`/api/referral/lookup?code=${encodeURIComponent(referralCode)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.walletAddress) setReferrerWallet(data.walletAddress);
      })
      .catch(() => {});
  }, [referralCode]);

  const creatorWallet = wallets[0]?.address ?? "";

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingImage(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("name", name || "");
      form.append("symbol", symbol || "");

      const authToken = await getAccessToken();
      const res = await fetch("/api/upload-image", {
        method: "POST",
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
        body: form,
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to upload image");
      }
      const data = await res.json();
      setImageUrl(data.url);
      if (data.tokenURI) setTokenURI(data.tokenURI);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload image");
    } finally {
      setUploadingImage(false);
    }
  };

  const clearImage = () => {
    setImageUrl("");
    setTokenURI("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const generatedPreview = `/api/token-image?ticker=${encodeURIComponent(symbol || "TOKEN")}`;

  const handleDeploy = async () => {
    if (!authenticated || !wallets.length) {
      login();
      return;
    }
    if (!isCorrectNetwork) {
      setError("Please switch to Base network to deploy your coin.");
      return;
    }
    if (!name.trim()) return setError("Coin name is required");
    if (!symbol.trim()) return setError("Coin symbol is required");
    if (symbol.length > 10) return setError("Symbol must be 10 characters or less");

    setError(null);
    clearError();

    try {
      let finalImageUrl = imageUrl;
      let finalTokenURI = tokenURI;

      // No custom image → generate the ticker image and pin it to IPFS.
      if (!finalTokenURI) {
        const authToken = await getAccessToken();
        const blob = await fetch(
          `${window.location.origin}${generatedPreview}`,
        ).then((r) => r.blob());
        const file = new File([blob], "token-image.png", { type: "image/png" });
        const form = new FormData();
        form.append("file", file);
        form.append("name", name);
        form.append("symbol", symbol);
        const uploadRes = await fetch("/api/upload-image", {
          method: "POST",
          headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
          body: form,
        });
        if (uploadRes.ok) {
          const uploadData = await uploadRes.json();
          finalImageUrl = uploadData.url;
          if (uploadData.tokenURI) finalTokenURI = uploadData.tokenURI;
        }
      }

      const deployResult = await deployToken({
        name,
        symbol,
        userWalletAddress: creatorWallet,
        description: description || undefined,
        imageUrl: finalImageUrl || undefined,
        tokenURI: finalTokenURI || undefined,
        tokenSource: "agent",
        referrerWallet: referrerWallet || undefined,
        referralCode: referralCode || undefined,
        creatorEmail: user?.email?.address || undefined,
      });

      if (deployResult.success && deployResult.tokenAddress && deployResult.txHash) {
        setResult({
          address: deployResult.tokenAddress,
          txHash: deployResult.txHash,
        });
      } else if (deployResult.error) {
        setError(deployResult.error);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Deployment failed");
    }
  };

  if (result) {
    return (
      <div className="mx-auto mt-10 w-full max-w-lg px-4">
        <div className="rounded-[2.5rem] bg-bg p-8 text-center">
          <h2 className="font-title text-2xl font-semibold text-primary">
            Coin launched 🎉
          </h2>
          <p className="mt-2 text-sm text-gray-500">
            Your agent coin is live on Base.
          </p>
          <div className="mt-6 rounded-2xl bg-gray-100 p-4 text-left">
            <p className="mb-1 text-sm text-gray-500">Token Address</p>
            <p className="break-all font-mono text-sm">{result.address}</p>
          </div>
          <div className="mt-4 flex flex-col gap-2">
            <a
              href={`/coin/${result.address}`}
              className="w-full rounded-full bg-primary py-3 text-center font-medium text-primary-foreground transition-all hover:bg-[#28a84d]"
            >
              View your coin
            </a>
            <a
              href={`https://basescan.org/address/${result.address}`}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full rounded-full border border-gray-300 py-3 text-center font-medium transition-colors hover:bg-gray-50"
            >
              View on BaseScan
            </a>
          </div>
        </div>
      </div>
    );
  }

  const showNetworkWarning =
    authenticated && wallets.length > 0 && !isCorrectNetwork;

  return (
    <div className="mx-auto mt-10 w-full max-w-lg px-4">
      <div className="rounded-[2.5rem] bg-bg p-6 sm:p-8">
        <h1 className="font-title text-2xl font-semibold">Launch an agent coin</h1>
        <p className="mt-1 text-sm text-gray-500">
          Name it, ticker it, and deploy on Base in seconds.
        </p>

        <div className="mt-6 space-y-5">
          <div>
            <FieldLabel label="Coin Name" required />
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="My Agent"
              maxLength={50}
              className="w-full rounded-xl border border-gray-200 p-4 text-sm outline-none transition focus:border-gray-600 focus:ring-1 focus:ring-gray-600"
            />
          </div>

          <div>
            <FieldLabel label="Ticker Symbol" required />
            <input
              value={symbol}
              onChange={(e) => setSymbol(e.target.value.toUpperCase())}
              placeholder="AGENT"
              maxLength={10}
              className="w-full rounded-xl border border-gray-200 p-4 text-sm outline-none transition focus:border-gray-600 focus:ring-1 focus:ring-gray-600"
            />
          </div>

          <div>
            <FieldLabel label="Coin Image" />
            <div className="mt-2 flex items-center gap-4">
              <img
                src={imageUrl || generatedPreview}
                alt="Coin"
                className="h-20 w-20 rounded-xl border border-gray-200 object-cover"
              />
              <div className="flex flex-col gap-2">
                {imageUrl ? (
                  <button
                    onClick={clearImage}
                    className="flex items-center gap-2 rounded-xl border border-gray-300 px-4 py-2 text-sm transition-colors hover:bg-gray-50"
                  >
                    <FiX size={14} /> Remove — use generated
                  </button>
                ) : (
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadingImage}
                    className="flex items-center gap-2 rounded-xl border border-dashed border-gray-300 px-4 py-2 text-sm transition-colors hover:border-border-hover disabled:opacity-50"
                  >
                    <FiUpload size={14} />
                    {uploadingImage ? "Uploading..." : "Upload custom image"}
                  </button>
                )}
                <p className="text-xs text-gray-400">
                  {imageUrl
                    ? "Custom image uploaded."
                    : "Defaults to an auto-generated ticker image."}
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleImageUpload}
                className="hidden"
              />
            </div>
          </div>

          <div>
            <FieldLabel label="Description" />
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What does this agent do?"
              rows={3}
              className="w-full resize-none rounded-xl border border-gray-200 p-4 text-sm outline-none transition focus:border-gray-600 focus:ring-1 focus:ring-gray-600"
            />
          </div>

          {(error || deployError) && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4">
              <p className="text-sm text-red-700">{error || deployError}</p>
            </div>
          )}

          {deployTxHash && !result && (
            <div className="rounded-xl border border-green-200 bg-green-50 p-4">
              <p className="text-sm font-medium text-green-700">
                ✓ Transaction submitted
              </p>
              <p className="mt-1 break-all font-mono text-xs text-green-600">
                {deployTxHash}
              </p>
              <p className="mt-1 text-xs text-green-600">
                Waiting for confirmation...
              </p>
            </div>
          )}

          {showNetworkWarning && (
            <div className="rounded-xl border border-orange-200 bg-orange-50 p-4">
              <div className="flex items-start gap-3">
                <FiAlertCircle className="mt-0.5 h-5 w-5 flex-shrink-0 text-orange-600" />
                <div>
                  <p className="text-sm font-semibold text-orange-700">
                    Wrong Network
                  </p>
                  <p className="mt-0.5 text-xs text-orange-600">
                    {isSwitching
                      ? "Switching to Base network..."
                      : switchError || "Please switch to Base network to deploy"}
                  </p>
                </div>
              </div>
              {switchError && (
                <button
                  onClick={retrySwitchNetwork}
                  disabled={isSwitching}
                  className="mt-3 w-full rounded-xl bg-orange-100 py-2 text-sm font-medium text-orange-700 transition-colors hover:bg-orange-200 disabled:opacity-50"
                >
                  {isSwitching ? "Switching..." : "Retry Switch to Base"}
                </button>
              )}
            </div>
          )}

          <button
            onClick={handleDeploy}
            disabled={deploying || uploadingImage || isSwitching || showNetworkWarning}
            className="w-full rounded-full bg-primary py-3 font-medium text-primary-foreground transition-all hover:bg-[#28a84d] disabled:opacity-50"
          >
            {!authenticated || !wallets.length
              ? "Connect Wallet to Launch"
              : !isCorrectNetwork
                ? "Switch to Base Network"
                : deploying
                  ? "Launching..."
                  : "Launch Coin"}
          </button>
        </div>
      </div>
    </div>
  );
}
