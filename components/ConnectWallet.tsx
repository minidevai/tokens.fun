"use client";

import { useState } from "react";
import { usePrivy } from "@privy-io/react-auth";

export default function ConnectWalletButton() {
  const { login, logout, user, ready } = usePrivy();
  const [showConfirm, setShowConfirm] = useState(false);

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
      <div className="px-4 md:px-5 py-2 md:py-2.5 min-h-[40px] md:min-h-[44px] border rounded-full flex items-center justify-center text-sm md:text-base hover:border-gray-400 hover:cursor-pointer">
        {/* Desktop */}
        <div className="hidden md:block">
          {!user ? (
            <button onClick={login}>Connect Wallet</button>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-gray-600">{shortAddress}</span>
              <button
                onClick={handleLogoutClick}
                className="text-red-500 hover:text-red-600"
              >
                Logout
              </button>
            </div>
          )}
        </div>

        {/* Mobile */}
        <div className="block md:hidden">
          {!user ? (
            <button onClick={login}>Connect</button>
          ) : (
            <button onClick={handleLogoutClick} className="text-red-500">
              {shortAddress || "Logout"}
            </button>
          )}
        </div>
      </div>

      {/* CONFIRMATION POPUP */}
      {showConfirm && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-[2.5rem] p-6 shadow-2xl w-full max-w-[320px] text-center border border-gray-100">
            <h2 className="text-lg font-semibold mb-4">Are you sure?</h2>

            <div className="flex justify-between">
              <button
                onClick={confirmLogout}
                className="px-4 py-2 bg-primary text-white rounded-full hover:bg-[#28a84d] w-1/2 mr-2"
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
