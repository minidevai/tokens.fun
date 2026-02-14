"use client";

import { useState, useRef, useEffect } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { IoChevronDown } from "react-icons/io5";

export default function ConnectWalletButton() {
  const { login, logout, user, ready } = usePrivy();
  const [showConfirm, setShowConfirm] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);

  // States for Terms Popup
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [agreed, setAgreed] = useState(false);

  const dropdownRef = useRef<HTMLDivElement>(null);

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

  // Show loading state while Privy is initializing
  if (!ready) {
    return (
      <div className="px-4 md:px-5 py-2 md:py-2.5 min-h-[40px] md:min-h-[44px] border rounded-full flex items-center justify-center text-sm md:text-base">
        <span className="text-gray-400">Loading...</span>
      </div>
    );
  }

  const handleLogoutClick = () => {
    setShowConfirm(true);
    setShowDropdown(false);
  };

  const confirmLogout = () => {
    logout();
    setShowConfirm(false);
  };

  const cancelLogout = () => {
    setShowConfirm(false);
  };

  // Terms and Conditions logic
  const handleConnectClick = () => {
    setShowTermsModal(true);
  };

  const handleTermsProceed = () => {
    if (agreed) {
      setShowTermsModal(false);
      login();
    }
  };

  // Get wallet address for display
  const walletAddress = user?.wallet?.address;
  const shortAddress = walletAddress
    ? `${walletAddress.slice(0, 6)}...${walletAddress.slice(-4)}`
    : null;

  return (
    <>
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
        <div className="relative" ref={dropdownRef}>
          {/* Connected Button with Profile Picture and Dropdown Arrow */}
          <button
            onClick={() => setShowDropdown(!showDropdown)}
            className="px-3 md:px-4 py-2 md:py-2.5 min-h-[40px] md:min-h-[44px] border rounded-full flex items-center gap-2 text-sm md:text-base hover:border-gray-400 transition-colors"
          >
            {shortAddress}
            {/* Down Arrow */}
            <IoChevronDown
              className={`w-4 h-4 transition-transform ${
                showDropdown ? "rotate-180" : ""
              }`}
            />
          </button>

          {/* Dropdown Menu */}
          {showDropdown && (
            <div className="absolute right-0 lg:-right-1 mt-1 w-64 bg-white rounded-3xl shadow-2xl border overflow-hidden z-50">
              {/* User Info Section */}
              <div className="p-4 py-4 border-b ">
                <div className="flex-1 min-w-0">
                  <p className="font-medium truncate">{shortAddress}</p>
                </div>
              </div>

              {/* Disconnect Button */}
              <div className="p-2">
                <button
                  onClick={handleLogoutClick}
                  className="w-full px-2 py-2.5 rounded-full font-medium text-left"
                >
                  Disconnect
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TERMS AND CONDITIONS POPUP */}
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
                className="px-8 py-4 text-gray-500 rounded-full border border-gray-200 text-sm font-medium hover:text-negative transition-colors"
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
            <h2 className="text-lg font-semibold mb-4">Are you sure?</h2>

            <div className="flex justify-between">
              <button
                onClick={confirmLogout}
                className="px-4 py-2 bg-red-500 text-white rounded-full hover:bg-opacity-90 w-1/2 mr-2"
              >
                Yes
              </button>

              <button
                onClick={cancelLogout}
                className="px-4 py-2 bg-gray-200 rounded-full hover:bg-gray-300 w-1/2 ml-2"
              >
                No
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
