"use client";

import { useState, useRef, useEffect } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { IoChevronDown } from "react-icons/io5";
import { SiFarcaster } from "react-icons/si";

interface ConnectWalletButtonProps {
  variant?: "default" | "primary";
  className?: string;
}

export default function ConnectWalletButton({
  variant = "default",
  className = "",
}: ConnectWalletButtonProps = {}) {
  const {
    login,
    logout,
    user,
    ready,
    linkTwitter,
    unlinkTwitter,
    linkFarcaster,
    unlinkFarcaster,
  } = usePrivy();

  const [showConfirm, setShowConfirm] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);

  // States for Terms Popup
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [agreed, setAgreed] = useState(false);

  const dropdownRef = useRef<HTMLDivElement>(null);

  // Social Connection States
  const isTwitterLinked = !!user?.twitter;
  const isFarcasterLinked = !!user?.farcaster;

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setShowDropdown(false);
      }
    };

    if (showDropdown) {
      document.addEventListener("mousedown", handleClickOutside);
    }

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [showDropdown]);

  const handleTermsProceed = () => {
    setShowTermsModal(false);
    login();
  };

  const handleConnectClick = () => {
    setShowTermsModal(true);
  };

  const confirmLogout = () => {
    logout();
    setShowConfirm(false);
    setShowDropdown(false);
  };

  const cancelLogout = () => {
    setShowConfirm(false);
  };

  // Show loading state while Privy is initializing
  if (!ready) {
    return (
      <div
        className={`px-4 md:px-5 py-2 md:py-2.5 min-h-[40px] md:min-h-[44px] border border-border rounded-full flex items-center justify-center text-sm md:text-base ${
          variant === "primary" ? "w-full bg-primary/50 border-transparent" : ""
        } ${className}`}
      >
        <span
          className={
            variant === "primary"
              ? "text-primary-foreground/70"
              : "text-border-hover"
          }
        >
          Loading...
        </span>
      </div>
    );
  }

  const formatAddress = (address?: string) => {
    if (!address) return "";
    return `${address.slice(0, 6)}...${address.slice(-4)}`;
  };

  const walletAddress = user?.wallet?.address;

  return (
    <div className={`relative ${variant === "primary" ? "w-full" : ""}`}>
      {/* Main Button */}
      {!user ? (
        variant === "primary" ? (
          <button
            onClick={handleConnectClick}
            className={`w-full rounded-full bg-primary py-3 md:py-4 text-primary-foreground font-bold text-base md:text-lg transition-all flex items-center justify-center gap-2 cursor-pointer ${className}`}
          >
            Connect Wallet
          </button>
        ) : (
          <div
            className={`px-4 md:px-5 py-2 md:py-2.5 min-h-[40px] md:min-h-[44px] border border-border rounded-full flex items-center justify-center text-sm md:text-base hover:border-border-hover cursor-pointer ${className}`}
          >
            <button
              onClick={handleConnectClick}
              className="hidden text-nowrap lg:block cursor-pointer"
            >
              Connect Wallet
            </button>
            <button
              onClick={handleConnectClick}
              className="block lg:hidden cursor-pointer"
            >
              Connect
            </button>
          </div>
        )
      ) : (
        <>
          {/* Connected Button with Profile Picture and Dropdown Arrow */}
          <button
            onClick={() => setShowDropdown(!showDropdown)}
            className={`px-3 md:px-4 py-2 md:py-2.5 min-h-[40px] md:min-h-[44px] border border-border hover:border-border-hover rounded-full flex items-center gap-2 text-sm md:text-base transition-colors cursor-pointer ${
              variant === "primary"
                ? "bg-primary text-primary-foreground border-primary w-full justify-center cursor-pointer"
                : "hover:border-border-hover cursor-pointer"
            } ${className}`}
          >
            <span className="hidden sm:flex sm:gap-2 items-center justify-center">
              {formatAddress(walletAddress)}

              {/* Down Arrow */}
              <IoChevronDown
                className={`w-4 h-4 transition-transform ${
                  showDropdown ? "rotate-180" : ""
                }`}
              />
            </span>
            {/* Down Arrow */}
            <IoChevronDown
              className={`block sm:hidden mx-0.5 w-4 h-4 transition-transform ${
                showDropdown ? "rotate-180" : ""
              }`}
            />
          </button>
        </>
      )}

      {/* DROPDOWN MENU */}
      {showDropdown && user && (
        <div
          ref={dropdownRef}
          className={`absolute py-1 mt-2 w-64 bg-background border border-border rounded-[2.25rem] shadow-xl overflow-hidden z-40 flex flex-col ${
            variant === "primary" ? "left-1/2 -translate-x-1/2" : "right-0"
          }`}
        >
          <div className="p-4 border-b border-border">
            <p className="text-xs font-semibold text-muted-foreground mb-2 uppercase">
              Connected Wallet
            </p>
            <p className="text-sm font-medium text-foreground">
              {formatAddress(walletAddress)}
            </p>
          </div>

          {/* SOCIALS SECTION */}
          <div className="p-4 border-b border-border">
            <p className="text-xs font-semibold text-muted-foreground mb-2 uppercase">
              Socials
            </p>
            <div className="flex flex-col gap-3">
              {/* X */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <svg
                    viewBox="0 0 24 24"
                    className="w-4 h-4 fill-current text-foreground"
                    aria-hidden="true"
                  >
                    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                  </svg>
                  <span className="text-sm font-medium text-foreground">X</span>
                </div>
                {isTwitterLinked ? (
                  <button
                    onClick={() =>
                      user.twitter?.subject &&
                      unlinkTwitter(user.twitter.subject)
                    }
                    className="text-xs font-medium text-error-500 hover:text-error-600 transition-colors px-3 py-1.5 rounded-full hover:bg-error-50 cursor-pointer"
                  >
                    Disconnect
                  </button>
                ) : (
                  <button
                    onClick={linkTwitter}
                    className="text-xs font-medium text-foreground transition-colors px-3 py-1.5 rounded-full hover:bg-muted cursor-pointer"
                  >
                    Connect
                  </button>
                )}
              </div>

              {/* Farcaster */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <SiFarcaster className="text-[#8a63d2]" />
                  <span className="text-sm font-medium text-foreground">
                    Farcaster
                  </span>
                </div>
                {isFarcasterLinked ? (
                  <button
                    onClick={() =>
                      user.farcaster?.fid && unlinkFarcaster(user.farcaster.fid)
                    }
                    className="text-xs font-medium text-error-500 hover:text-error-600 transition-colors px-3 py-1.5 rounded-full hover:bg-error-50 cursor-pointer"
                  >
                    Disconnect
                  </button>
                ) : (
                  <button
                    onClick={linkFarcaster}
                    className="text-xs font-medium text-[#7351b3] transition-colors px-3 py-1.5 rounded-full hover:bg-[#8a63d2]/10 cursor-pointer"
                  >
                    Connect
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* LOGOUT */}
          <button
            onClick={() => setShowConfirm(true)}
            className="w-full text-left px-4 py-3 text-sm text-error-500 hover:bg-error-50 transition-colors font-medium cursor-pointer"
          >
            Disconnect
          </button>
        </div>
      )}

      {/* TERMS POPUP */}
      {showTermsModal && (
        <div className="fixed inset-0 bg-background/20 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-background rounded-[3rem] p-8 shadow-2xl w-full max-w-lg text-center border border-border">
            <h2 className="text-2xl font-bold mb-6 text-foreground">
              Connect Wallet
            </h2>

            <div className="flex-col items-end justify-center gap-3 mb-8 text-center">
              <div className="mb-8 text-foreground">
                By connecting your wallet, you agree to the{" "}
                <a
                  href="/terms"
                  className="text-foreground underline font-medium"
                >
                  Terms of Service
                </a>{" "}
                and{" "}
                <a
                  href="/privacy"
                  className="text-foreground underline font-medium"
                >
                  Privacy Policy
                </a>
                .
              </div>
              <div className=" flex gap-4 bg-accent px-4 py-5 rounded-[1.75rem] items-start">
                <input
                  type="checkbox"
                  id="terms-popup"
                  checked={agreed}
                  onChange={(e) => setAgreed(e.target.checked)}
                  className="h-7 w-7 rounded border-border accent-text cursor-pointer"
                />
                <label
                  htmlFor="terms-popup"
                  className="text-sm text-left text-muted-subtle cursor-pointer select-none leading-relaxed"
                >
                  I am not a U.S. Person and am not located in the United States
                  or any Prohibited Jurisdiction
                </label>
              </div>
            </div>

            <div className="flex flex-row justify-center items-center gap-3">
              <button
                onClick={() => {
                  setShowTermsModal(false);
                  setAgreed(false);
                }}
                className="px-8 py-4 text-muted-foreground text-sm font-medium hover:text-destructive transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleTermsProceed}
                disabled={!agreed}
                className={`px-8 py-4 rounded-full font-semibold transition-all ${
                  agreed
                    ? "bg-primary text-primary-foreground cursor-pointer "
                    : "bg-muted text-muted-subtle cursor-not-allowed"
                }`}
              >
                Connect Wallet
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRMATION POPUP */}
      {showConfirm && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-background rounded-[2.5rem] p-6 shadow-2xl w-full max-w-[320px] text-center border border-border">
            <h2 className="text-lg font-semibold mb-6 text-foreground">
              Are you sure?
            </h2>
            <div className="flex gap-3 justify-center">
              <button
                onClick={confirmLogout}
                className="flex-1 px-4 py-2.5 bg-error-500 text-white font-medium rounded-full hover:bg-error-600 transition-colors shadow-lg shadow-error-500/20 cursor-pointer"
              >
                Yes
              </button>
              <button
                onClick={cancelLogout}
                className="flex-1 px-4 py-2.5 bg-muted text-foreground font-medium rounded-full hover:bg-gray-200 transition-colors border border-border cursor-pointer"
              >
                No
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
