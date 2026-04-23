"use client";

import { useState, useRef, useEffect } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { IoChevronDown } from "react-icons/io5";
import { SiFarcaster } from "react-icons/si";
import Link from "next/link";

export default function ConnectWalletButton() {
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
      <div className="px-4 md:px-5 py-2 md:py-2.5 min-h-[40px] md:min-h-[44px] border rounded-full flex items-center justify-center text-sm md:text-base">
        <span className="text-gray-400">Loading...</span>
      </div>
    );
  }

  const formatAddress = (address?: string) => {
    if (!address) return "";
    return `${address.slice(0, 6)}...${address.slice(-4)}`;
  };

  const walletAddress = user?.wallet?.address;

  return (
    <div className="relative">
      {/* Main Button */}
      {!user ? (
        <div className="px-4 md:px-5 py-2 md:py-2.5 min-h-[40px] md:min-h-[44px] border rounded-full flex items-center justify-center text-sm md:text-base hover:border-gray-400 hover:cursor-pointer">
          <button onClick={handleConnectClick} className="hidden lg:block">
            Connect Wallet
          </button>
          <button onClick={handleConnectClick} className="block lg:hidden">
            Connect
          </button>
        </div>
      ) : (
        <>
          {/* Connected Button with Profile Picture and Dropdown Arrow */}
          <button
            onClick={() => setShowDropdown(!showDropdown)}
            className="px-3 md:px-4 py-2 md:py-2.5 min-h-[40px] md:min-h-[44px] border rounded-full flex items-center gap-2 text-sm md:text-base hover:border-gray-400 transition-colors"
          >
            {formatAddress(walletAddress)}
            {/* Down Arrow */}
            <IoChevronDown
              className={`w-4 h-4 transition-transform ${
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
          className="absolute right-0 py-1 mt-2 w-64 bg-bg border border-border rounded-[2.25rem] shadow-xl overflow-hidden z-40 flex flex-col"
        >
          <div className="p-4 border-b border-border">
            <p className="text-xs font-semibold text-gray-400 mb-2 uppercase">
              Connected Wallet
            </p>
            <p className="text-sm font-medium">
              {formatAddress(walletAddress)}
            </p>
          </div>

          {/* MY ACCOUNT SECTION */}
          <div className="px-4 py-2 border-b border-border">
            <p className="text-xs font-semibold text-gray-400 uppercase">
              My Account
            </p>
            <Link
              href="/profile"
              onClick={() => setShowDropdown(false)}
              className="flex items-center py-2"
            >
              <span className="text-sm font-medium">Profile</span>
            </Link>
          </div>

          {/* SOCIALS SECTION */}
          <div className="px-4 py-2 border-b border-border">
            <p className="text-xs font-semibold text-gray-400 mb-2 uppercase">
              Socials
            </p>
            <div className="flex flex-col gap-2">
              {/* X */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <svg
                    viewBox="0 0 24 24"
                    className="w-4 h-4 fill-current"
                    aria-hidden="true"
                  >
                    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                  </svg>
                  <span className="text-sm font-medium text-gray-700">X</span>
                </div>
                {isTwitterLinked ? (
                  <button
                    onClick={() =>
                      user.twitter?.subject &&
                      unlinkTwitter(user.twitter.subject)
                    }
                    className="text-xs font-medium text-red-500 hover:text-red-600 transition-colors px-3 py-1.5 rounded-full hover:bg-red-100"
                  >
                    Disconnect
                  </button>
                ) : (
                  <button
                    onClick={linkTwitter}
                    className="text-xs font-medium text-black transition-colors px-3 py-1.5 rounded-full hover:bg-gray-200"
                  >
                    Connect
                  </button>
                )}
              </div>

              {/* Farcaster */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <SiFarcaster className="text-purple-600" />
                  <span className="text-sm font-medium text-gray-700">
                    Farcaster
                  </span>
                </div>
                {isFarcasterLinked ? (
                  <button
                    onClick={() =>
                      user.farcaster?.fid && unlinkFarcaster(user.farcaster.fid)
                    }
                    className="text-xs font-medium text-red-500 hover:text-red-600 transition-colors px-3 py-1.5 rounded-full hover:bg-red-100"
                  >
                    Disconnect
                  </button>
                ) : (
                  <button
                    onClick={linkFarcaster}
                    className="text-xs font-medium text-[#7351b3] transition-colors px-3 py-1.5 rounded-full hover:bg-purple-100"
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
            className="w-full text-left px-4 py-3 text-sm text-red-500 hover:bg-red-50 transition-colors font-medium"
          >
            Disconnect
          </button>
        </div>
      )}

      {/* TERMS POPUP */}
      {showTermsModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-[3rem] p-8 shadow-2xl w-full max-w-lg text-center border border-gray-100">
            <h2 className="text-2xl font-bold mb-6">Connect Wallet</h2>

            <div className="flex-col items-end justify-center gap-3 mb-8 text-center">
              <div className="mb-8">
                By connecting your wallet, you agree to the{" "}
                <a href="/terms" className="text-black underline font-medium">
                  Terms of Service
                </a>{" "}
                and{" "}
                <a href="/privacy" className="text-black underline font-medium">
                  Privacy Policy
                </a>
                .
              </div>
              <div className=" flex gap-4 bg-gray-100 px-4 py-5 rounded-[1.75rem] items-start">
                <input
                  type="checkbox"
                  id="terms-popup"
                  checked={agreed}
                  onChange={(e) => setAgreed(e.target.checked)}
                  className="h-7 w-7 rounded border-gray-300 accent-black cursor-pointer"
                />
                <label
                  htmlFor="terms-popup"
                  className="text-sm text-left text-gray-600 cursor-pointer select-none leading-relaxed"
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
                className="px-8 py-4 text-gray-500 text-sm font-medium hover:text-negative transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleTermsProceed}
                disabled={!agreed}
                className={`px-8 py-4 rounded-full font-semibold transition-all ${
                  agreed
                    ? "bg-primary text-white hover:bg-opacity-90"
                    : "bg-gray-100 text-gray-400 cursor-not-allowed"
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
          <div className="bg-white rounded-[2.5rem] p-6 shadow-2xl w-full max-w-[320px] text-center border border-gray-100">
            <h2 className="text-lg font-semibold mb-6">Are you sure?</h2>
            <div className="flex gap-3 justify-center">
              <button
                onClick={confirmLogout}
                className="flex-1 px-4 py-2.5 bg-red-500 text-white font-medium rounded-full hover:bg-red-600 transition-colors shadow-lg shadow-red-500/20"
              >
                Yes
              </button>
              <button
                onClick={cancelLogout}
                className="flex-1 px-4 py-2.5 bg-gray-100 text-gray-700 font-medium rounded-full hover:bg-gray-200 transition-colors"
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
