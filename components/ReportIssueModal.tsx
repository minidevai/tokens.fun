"use client";

import React, { useState } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { Dialog, DialogContent, DialogTrigger } from "./ui/dialog";
import { FiAlertCircle, FiCheckCircle } from "react-icons/fi";

interface Props {
  errorDescription?: string;
  trigger?: React.ReactNode; // Optional custom trigger
}

export function ReportIssueModal({ errorDescription = "", trigger }: Props) {
  const { user, authenticated, login } = usePrivy();
  const [email, setEmail] = useState("");
  const [problemDescription, setProblemDescription] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const walletAddress = user?.wallet?.address || "";

  const handleSubmit = async () => {
    if (!email || !problemDescription) return;

    setIsSubmitting(true);
    setError(null);
    try {
      const response = await fetch("/api/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          walletAddress,
          email,
          problemDescription,
          errorDescription: errorDescription || "Manual user report",
        }),
      });

      if (response.ok) {
        setSuccess(true);
        // Reset form after success
        setTimeout(() => {
          setSuccess(false);
          setEmail("");
          setProblemDescription("");
        }, 5000);
      } else {
        setError("Failed to open ticket. Please try again.");
      }
    } catch (err) {
      setError("An unexpected error occurred.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog>
      <DialogTrigger asChild>
        {trigger || (
          <button className="px-4 py-2 text-sm font-medium border border-border rounded-full hover:bg-secondary transition-all">
            Report an Issue
          </button>
        )}
      </DialogTrigger>

      <DialogContent className="max-w-md bg-background p-0 overflow-hidden border border-border rounded-[3rem] shadow-2xl flex flex-col">
        {/* Header Section */}
        <div className="bg-background px-8 py-6 border-b border-border-light">
          <h2 className="text-xl font-bold text-text flex items-center gap-2">
            Report Issue
          </h2>
        </div>

        {/* Content Section */}
        <div className="p-8 space-y-6 bg-background">
          {!authenticated ? (
            <div className="text-center space-y-4 py-4">
              <p className="text-text-muted">
                Please connect your wallet to submit an issue.
              </p>
              <button
                onClick={() => login()}
                className="w-full py-3 bg-primary text-primary-foreground rounded-full font-medium hover:bg-primary-hover transition-colors"
              >
                Connect Wallet
              </button>
            </div>
          ) : success ? (
            <div className="text-center py-10 space-y-3">
              <h3 className="text-lg font-bold">Ticket Created!</h3>
              <p className="text-sm text-text-muted">
                A ticket on Discord has been opened for your issue. Our team
                will assist you shortly.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Wallet (Read Only) */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold uppercase tracking-wider text-text-muted ml-1">
                  Wallet Address
                </label>
                <div className="px-4 py-3 bg-secondary border border-border rounded-2xl text-xs text-text-subtle font-mono truncate">
                  {walletAddress}
                </div>
              </div>

              {/* Email Input */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold uppercase tracking-wider text-text-muted ml-1">
                  Email Address
                </label>
                <input
                  type="email"
                  placeholder="How can we reach you?"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-4 py-3 bg-background border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm transition-all"
                />
              </div>

              {/* Description Input */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold uppercase tracking-wider text-text-muted ml-1">
                  Problem Description
                </label>
                <textarea
                  placeholder="Tell us what happened..."
                  rows={3}
                  value={problemDescription}
                  onChange={(e) => setProblemDescription(e.target.value)}
                  className="w-full px-4 py-3 bg-background border border-border rounded-2xl focus:ring-1 focus:ring-primary outline-none text-sm transition-all resize-none"
                />
              </div>

              {/* Error Log (Read Only) */}
              {errorDescription && (
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-text-muted ml-1">
                    System Error Log
                  </label>
                  <div className="px-4 py-3 bg-red-50/10 border border-red-500/20 rounded-2xl text-[10px] text-red-400 font-mono max-h-24 overflow-y-auto">
                    {errorDescription}
                  </div>
                </div>
              )}

              {error && (
                <p className="text-xs text-red-500 text-center">{error}</p>
              )}

              <button
                onClick={handleSubmit}
                disabled={isSubmitting || !email || !problemDescription}
                className="w-full py-4 bg-primary text-white rounded-full font-bold hover:bg-opacity-90 transition-all disabled:opacity-20"
              >
                {isSubmitting ? "Opening Ticket on Discord" : "Submit Issue"}
              </button>
              <p className="text-xs text-center">
                Join our discord community.{" "}
                <a
                  href="https://community.tokens.fun"
                  target="_blank"
                  className="text-info-600"
                >
                  here
                </a>
              </p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
