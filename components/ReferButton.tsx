"use client";

import React, { useState, useEffect, useCallback } from "react";
import { FaRegCopy, FaCheck } from "react-icons/fa";
import { Dialog, DialogContent, DialogTrigger } from "./ui/dialog";
import { usePrivy } from "@privy-io/react-auth";
import { useDebouncedCallback } from "use-debounce";

export function ReferButton() {
  const { authenticated, user, login } = usePrivy();

  const [existingCode, setExistingCode] = useState<string | null>(null);
  const [codeInput, setCodeInput] = useState("");
  const [isChecking, setIsChecking] = useState(false);
  const [isAvailable, setIsAvailable] = useState<boolean | null>(null);
  const [availabilityError, setAvailabilityError] = useState<string | null>(
    null,
  );
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);

  // Fetch existing referral code on mount
  useEffect(() => {
    if (authenticated && user?.id) {
      setLoading(true);
      const params = new URLSearchParams({ userId: user.id });
      if (user.wallet?.address) {
        params.set("walletAddress", user.wallet.address);
      }
      fetch(`/api/referral/mine?${params}`)
        .then((res) => res.json())
        .then((data) => {
          if (data.exists) {
            setExistingCode(data.code);
          }
        })
        .catch(console.error)
        .finally(() => setLoading(false));
    }
  }, [authenticated, user?.id, user?.wallet?.address]);

  // Debounced availability check
  const checkAvailability = useDebouncedCallback(async (code: string) => {
    if (!code || code.length < 3) {
      setIsAvailable(null);
      setAvailabilityError(null);
      return;
    }

    if (!/^[a-zA-Z0-9]{3,20}$/.test(code)) {
      setIsAvailable(false);
      setAvailabilityError("3-20 alphanumeric characters only");
      setIsChecking(false);
      return;
    }

    setIsChecking(true);
    try {
      const res = await fetch(`/api/referral/check?code=${code}`);
      const data = await res.json();
      setIsAvailable(data.available);
      setAvailabilityError(
        data.available ? null : "This code is already taken",
      );
    } catch {
      setIsAvailable(null);
      setAvailabilityError("Failed to check availability");
    } finally {
      setIsChecking(false);
    }
  }, 500);

  const handleCodeChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const val = e.target.value;
      setCodeInput(val);
      setCreateError(null);
      setIsAvailable(null);
      setAvailabilityError(null);
      if (val.length >= 3) {
        setIsChecking(true);
      }
      checkAvailability(val);
    },
    [checkAvailability],
  );

  const handleCreate = async () => {
    if (!user?.id || !user?.wallet?.address || !codeInput) return;

    setIsCreating(true);
    setCreateError(null);

    try {
      const res = await fetch("/api/referral/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: codeInput,
          walletAddress: user.wallet.address,
          userId: user.id,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setCreateError(data.error || "Failed to create referral code");
        return;
      }

      setExistingCode(data.code);
      setCodeInput("");
    } catch {
      setCreateError("Failed to create referral code");
    } finally {
      setIsCreating(false);
    }
  };

  const handleCopy = async () => {
    if (!existingCode) return;
    try {
      await navigator.clipboard.writeText(
        `https://tokens.fun/create?ref=${existingCode}`,
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error("Failed to copy!", err);
    }
  };

  const walletAddress = user?.wallet?.address || "";

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button className="hidden lg:flex px-4 md:px-5 py-2 md:py-2.5 min-h-[40px] md:min-h-[44px] rounded-full md:border md:border-border md:hover:border-gray-400 transition-all duration-200 text-sm font-medium items-center gap-2">
          <span>Refer</span>
        </button>
        <button className="flex text-xl lg:hidden hover:text-text-muted">
          Refer
        </button>
      </DialogTrigger>

      <DialogContent className="max-w-2xl bg-bg p-0 overflow-hidden border border-border rounded-[3rem] shadow-2xl flex flex-col max-h-[90vh]">
        {/* Header Section */}
        <div className="bg-bg/50 px-8 py-6 border-b border-border-light">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-text">
              {existingCode ? "Your Referral Link" : "Create Referral Link"}
            </h2>
          </div>
        </div>

        {/* Content Section */}
        <div className="p-8 overflow-y-auto scrollbar-hide flex-1 bg-bg space-y-6">
          {!authenticated ? (
            /* Not authenticated */
            <div className="text-center space-y-4">
              <p className="text-text-muted leading-relaxed">
                Connect your wallet to create a referral link.
              </p>
              <button
                onClick={() => login()}
                className="w-full py-3 bg-primary text-bg rounded-full font-medium hover:bg-primary-hover transition-colors"
              >
                Connect Wallet
              </button>
            </div>
          ) : loading ? (
            /* Loading state */
            <div className="flex justify-center py-8">
              <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            </div>
          ) : existingCode ? (
            /* Has existing code - show link */
            <>
              <p className="text-text leading-relaxed">
                Share your referral link. When someone creates a token using
                your link, you&apos;ll receive 10% of the token&apos;s trading
                fees.
              </p>

              <div className="space-y-4">
                <div className="flex flex-col gap-1">
                  <span className="text-primary text-xs font-bold uppercase tracking-widest">
                    Your Referral Link
                  </span>
                </div>
                <div className="relative group p-4 bg-bg-secondary border border-border rounded-2xl text-sm text-text-subtle overflow-hidden">
                  <div className="overflow-x-auto custom-scrollbar pr-10">
                    <code className="whitespace-nowrap">
                      https://tokens.fun/create?ref={existingCode}
                    </code>
                  </div>
                  <button
                    onClick={handleCopy}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-lg bg-bg border border-border hover:border-primary hover:text-primary transition-all duration-200"
                    title="Copy link"
                  >
                    {copied ? (
                      <FaCheck className="w-3.5 h-3.5 text-primary" />
                    ) : (
                      <FaRegCopy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-medium text-text-muted">
                  Reward Wallet
                </span>
                <div className="px-4 py-3 bg-bg-secondary/50 border border-border rounded-2xl text-sm text-text-subtle font-mono truncate">
                  {walletAddress}
                </div>
              </div>
            </>
          ) : (
            /* Create new referral code */
            <>
              <p className="text-text leading-relaxed">
                Share your referral link. When someone creates a token using
                your link, you&apos;ll receive 10% of the token&apos;s trading
                fees.
              </p>

              {/* Wallet confirmation */}
              <div className="space-y-2">
                <span className="text-xs font-medium text-text-muted">
                  Your Reward Wallet
                </span>
                <div className="px-4 py-3 bg-bg-secondary/50 border border-border rounded-2xl text-sm text-text-subtle font-mono truncate cursor-not-allowed">
                  {walletAddress}
                </div>
                <p className="text-xs text-text-muted/60">
                  This wallet will receive 10% of trading fees from tokens
                  created with your referral link.
                </p>
              </div>

              {/* Referral code input */}
              <div className="space-y-2">
                <span className="text-xs font-medium text-text-muted">
                  Choose Your Referral Code
                </span>
                <div className="relative">
                  <input
                    type="text"
                    placeholder="e.g., alice123"
                    value={codeInput}
                    onChange={handleCodeChange}
                    maxLength={20}
                    className="w-full px-4 py-3 bg-bg-secondary border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm text-text transition-all pr-10"
                  />
                  {/* Availability indicator */}
                  {codeInput.length >= 3 && (
                    <div className="absolute right-3 top-1/2 -translate-y-1/2">
                      {isChecking ? (
                        <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                      ) : isAvailable === true ? (
                        <FaCheck className="w-4 h-4 text-green-500" />
                      ) : isAvailable === false ? (
                        <span className="text-red-500 text-sm font-bold">
                          &times;
                        </span>
                      ) : null}
                    </div>
                  )}
                </div>
                {availabilityError && (
                  <p className="text-xs text-red-500">{availabilityError}</p>
                )}
                {isAvailable === true && (
                  <p className="text-xs text-green-600">Code is available!</p>
                )}
              </div>

              {/* Error display */}
              {createError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-2xl">
                  <p className="text-xs text-red-700">{createError}</p>
                </div>
              )}

              {/* Create button */}
              <button
                onClick={handleCreate}
                disabled={
                  isCreating || !codeInput || !isAvailable || isChecking
                }
                className="w-full py-3 bg-primary text-bg rounded-full font-medium hover:bg-primary-hover transition-colors disabled:opacity-20 flex items-center justify-center gap-2"
              >
                {isCreating ? "Creating..." : "Create Referral Link"}
              </button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
