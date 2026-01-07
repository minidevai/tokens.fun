"use client";

import { useState, useRef, useEffect } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { IoChevronDown } from "react-icons/io5";

export default function ConnectWalletButton() {
  const { login, logout, user, ready } = usePrivy();
  const [showConfirm, setShowConfirm] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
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

  // Get wallet address for display
  const walletAddress = user?.wallet?.address;
  const shortAddress = walletAddress
    ? `${walletAddress.slice(0, 6)}...${walletAddress.slice(-4)}`
    : null;

  return (
    <>
      {!user ? (
        <div className="px-4 md:px-5 py-2 md:py-2.5 min-h-[40px] md:min-h-[44px] border rounded-full flex items-center justify-center text-sm md:text-base hover:border-gray-400 hover:cursor-pointer">
          <button onClick={login}>Connect Wallet</button>
        </div>
      ) : (
        <div className="relative" ref={dropdownRef}>
          {/* Connected Button with Profile Picture and Dropdown Arrow */}
          <button
            onClick={() => setShowDropdown(!showDropdown)}
            className="px-3 md:px-4 py-2 md:py-2.5 min-h-[40px] md:min-h-[44px] border rounded-full flex items-center gap-2 text-sm md:text-base hover:border-gray-400 transition-colors"
          >
            {/* Down Arrow */}
            <IoChevronDown
              className={`w-4 h-4 transition-transform ${
                showDropdown ? "rotate-180" : ""
              }`}
            />
          </button>

          {/* Dropdown Menu */}
          {showDropdown && (
            <div className="absolute right-0 mt-2 w-64 bg-white rounded-3xl shadow-2xl border border-gray-100 overflow-hidden z-50">
              {/* User Info Section */}
              <div className="p-4 border-b border-gray-100">
                <div className="flex items-center gap-3 mb-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-gray-600 truncate">
                      {shortAddress}
                    </p>
                  </div>
                </div>
              </div>

              {/* Disconnect Button */}
              <div className="p-2">
                <button
                  onClick={handleLogoutClick}
                  className="w-full px-4 py-2.5 text-red-500 hover:bg-red-50 rounded-full transition-colors text-sm font-medium text-left"
                >
                  Disconnect
                </button>
              </div>
            </div>
          )}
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
