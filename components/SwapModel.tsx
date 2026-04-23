"use client";

import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import { Web3Provider } from "@ethersproject/providers";
import {
  FiArrowDown,
  FiRefreshCw,
  FiCheckCircle,
  FiAlertCircle,
  FiExternalLink,
} from "react-icons/fi";
import { IoChevronDown, IoChevronUp, IoWallet } from "react-icons/io5";
import { executeBaseSwap, getBaseQuote } from "@/app/lib/uniswap/baseSwap";
import type { SwapTokenInfo } from "@/types/trade";
import { ethers } from "ethers";
import { useEnsureBaseNetwork } from "@/hooks/useEnsureBaseNetwork";
import { ReportIssueModal } from "./ReportIssueModal";

interface Props {
  open: boolean;
  onClose: () => void;
  targetToken?: SwapTokenInfo | null;
}

// Token info type for the swap
interface TokenOption {
  symbol: string;
  address: string;
  name: string;
  imageUrl?: string;
  decimals: number;
  poolAddress?: string;
}

// Default ETH token
const ETH_TOKEN: TokenOption = {
  symbol: "ETH",
  address: ethers.constants.AddressZero,
  name: "Ethereum",
  decimals: 18,
};

// WETH token (received when selling tokens)
const WETH_TOKEN: TokenOption = {
  symbol: "WETH",
  address: "0x4200000000000000000000000000000000000006",
  name: "Wrapped Ether",
  decimals: 18,
};

// Minimum swap amounts to avoid issues with fees and slippage
const MIN_ETH_SWAP = 0.0003; // 0.001 ETH minimum (~$3)

// Suggested amounts for ETH (when selling ETH)
const ETH_SUGGESTED_AMOUNTS = ["0.01", "0.05", "0.1"];
// Suggested percentages for token (when selling token)
const TOKEN_SUGGESTED_PERCENTAGES = [10, 25, 50];

// ERC20 ABI for balance check
const ERC20_BALANCE_ABI = [
  "function balanceOf(address owner) view returns (uint256)",
  "function decimals() view returns (uint8)",
];

// Singleton provider to avoid recreating on every fetch
let cachedProvider: ethers.providers.JsonRpcProvider | null = null;
const getBaseProvider = () => {
  if (!cachedProvider) {
    cachedProvider = new ethers.providers.JsonRpcProvider(
      "https://mainnet.base.org",
    );
  }
  return cachedProvider;
};

// Cache decimals since they never change
const decimalsCache = new Map<string, number>();

// Cha-ching sound effect from MP3 file
const playSuccessSound = () => {
  try {
    const audio = new Audio("/sounds/imnp0iyeqqr-cha-ching-sfx-10.mp3");
    audio.currentTime = 2; // Start from 2 seconds
    audio.volume = 0.5; // Set volume to 50%
    audio.play().catch((err) => {
      // Audio playback failed, silently fail
      console.debug("Audio playback failed:", err);
    });
  } catch (e) {
    // Audio not supported, silently fail
  }
};

/* -------------------------------------------------------------------------- */
/* Swap Modal                                                                  */
/* -------------------------------------------------------------------------- */

export function SwapModal({ open, onClose, targetToken }: Props) {
  const { authenticated, login } = usePrivy();
  const { wallets } = useWallets();
  const modalRef = useRef<HTMLDivElement>(null);
  const { isCorrectNetwork, isSwitching, switchError, retrySwitchNetwork } =
    useEnsureBaseNetwork();

  // isBuyMode: true = buying token with ETH (Sell ETH), false = selling token for ETH (Sell Token)
  const [isBuyMode, setIsBuyMode] = useState(true);
  const [tokenInfo, setTokenInfo] = useState<TokenOption | null>(null);

  const [inputAmount, setInputAmount] = useState("");
  const [outputAmount, setOutputAmount] = useState("");

  // Balances
  const [ethBalance, setEthBalance] = useState<string>("0.00");
  const [tokenBalance, setTokenBalance] = useState<string>("0.00");
  const [rawTokenBalance, setRawTokenBalance] = useState<string>("0"); // Store raw balance for Max button
  const [rawEthBalance, setRawEthBalance] = useState<string>("0"); // Store raw ETH balance for validation
  const [loadingBalances, setLoadingBalances] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [quoting, setQuoting] = useState(false);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [isDynamicFeePool, setIsDynamicFeePool] = useState(false);

  // Derived values based on mode
  const sellToken = isBuyMode ? ETH_TOKEN : tokenInfo;
  const buyToken = isBuyMode ? tokenInfo : ETH_TOKEN;
  const sellBalance = isBuyMode ? ethBalance : tokenBalance;
  const buyBalance = isBuyMode ? tokenBalance : ethBalance;

  // States for Terms Popup
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [agreed, setAgreed] = useState(false);

  // Fetch balances
  const fetchBalances = useCallback(async () => {
    if (!wallets.length || !tokenInfo) return;

    setLoadingBalances(true);
    try {
      const baseProvider = getBaseProvider();
      const userAddress = await wallets[0].address;

      // Fetch ETH and token balance in parallel
      if (tokenInfo.address !== ethers.constants.AddressZero) {
        const tokenContract = new ethers.Contract(
          tokenInfo.address,
          ERC20_BALANCE_ABI,
          baseProvider,
        );

        // Check cache for decimals
        let decimals = decimalsCache.get(tokenInfo.address.toLowerCase());

        // Fetch ETH balance, token balance, and decimals (if not cached) in parallel
        const promises: [
          Promise<ethers.BigNumber>,
          Promise<ethers.BigNumber>,
          Promise<number>?,
        ] = [
          baseProvider.getBalance(userAddress),
          tokenContract.balanceOf(userAddress),
        ];

        if (decimals === undefined) {
          promises.push(tokenContract.decimals());
        }

        const results = await Promise.all(promises);
        const ethBal = results[0];
        const tokenBal = results[1];

        // Get decimals from cache or from the fetch result
        if (decimals === undefined) {
          decimals = results[2] as number;
          decimalsCache.set(tokenInfo.address.toLowerCase(), decimals);
        }

        // Update ETH balance
        const rawEth = ethers.utils.formatEther(ethBal);
        setRawEthBalance(rawEth);
        setEthBalance(parseFloat(rawEth).toFixed(4));

        // Update token balance
        const formatted = parseFloat(
          ethers.utils.formatUnits(tokenBal, decimals),
        );
        setRawTokenBalance(ethers.utils.formatUnits(tokenBal, decimals));
        setTokenBalance(
          formatted > 1000000
            ? formatted.toExponential(2)
            : formatted.toFixed(2),
        );
      } else {
        // Only fetch ETH balance
        const ethBal = await baseProvider.getBalance(userAddress);
        const rawEth = ethers.utils.formatEther(ethBal);
        setRawEthBalance(rawEth);
        setEthBalance(parseFloat(rawEth).toFixed(4));
      }
    } catch (err) {
      console.error("Error fetching balances:", err);
    } finally {
      setLoadingBalances(false);
    }
  }, [wallets, tokenInfo]);

  // Set token info when targetToken changes
  useEffect(() => {
    if (targetToken) {
      setTokenInfo({
        symbol: targetToken.symbol,
        address: targetToken.address,
        name: targetToken.name,
        imageUrl: targetToken.imageUrl,
        decimals: 18,
        poolAddress: targetToken.poolAddress,
      });
    } else {
      setTokenInfo(null);
    }
    // Reset state when modal opens with new token
    setInputAmount("");
    setOutputAmount("");
    setError(null);
    setTxHash(null);
    setIsBuyMode(true);
    // Clear balances to avoid showing previous token's balance
    setTokenBalance("0.00");
    setRawTokenBalance("0");

    // Set loading state to true so "Loading..." is shown until fetch completes
    if (targetToken) {
      setLoadingBalances(true);
    }
  }, [targetToken, open]);

  // Fetch balances when modal opens or token changes
  useEffect(() => {
    if (open && wallets.length && tokenInfo) {
      fetchBalances();
    }
  }, [open, wallets, tokenInfo, fetchBalances]);

  useEffect(() => {
    document.body.classList.toggle("modal-open", open);
    return () => document.body.classList.remove("modal-open");
  }, [open]);

  // Get quote when input amount changes
  useEffect(() => {
    // Don't fetch quote if no input, empty input, or zero input
    const inputNum = parseFloat(inputAmount);
    if (
      !wallets.length ||
      !inputAmount ||
      !sellToken ||
      !buyToken ||
      isNaN(inputNum) ||
      inputNum <= 0
    ) {
      setOutputAmount("");
      setError(null); // Clear any previous error for empty/zero input
      return;
    }

    const timeout = setTimeout(async () => {
      try {
        setQuoting(true);

        const eip1193Provider = await wallets[0].getEthereumProvider();
        const provider = new Web3Provider(eip1193Provider);

        // Get pool address from tokenInfo
        const poolAddress = tokenInfo?.poolAddress;

        const quote = await getBaseQuote(
          provider,
          sellToken.address,
          buyToken.address,
          inputAmount,
          sellToken.decimals,
          poolAddress,
        );

        if (quote) {
          const formatted = parseFloat(quote.amountOut).toLocaleString(
            undefined,
            {
              maximumFractionDigits: 6,
            },
          );
          setOutputAmount(formatted);
          setIsDynamicFeePool(quote.isDynamicFeePool || false);
          setError(null);
        } else {
          setOutputAmount("");
          setError("No liquidity pool found for this token.");
        }
      } catch (err) {
        console.error("Quote error:", err);
        setOutputAmount("");
      } finally {
        setQuoting(false);
      }
    }, 400);

    return () => clearTimeout(timeout);
  }, [inputAmount, sellToken, buyToken, wallets, tokenInfo]);

  // Toggle swap direction
  const toggleSwapDirection = () => {
    setIsBuyMode(!isBuyMode);
    setInputAmount("");
    setOutputAmount("");
    setError(null);
  };

  // Handle suggested amount click for ETH
  const handleSuggestedEthAmount = (amount: string) => {
    if (amount === "max") {
      const balance = parseFloat(ethBalance);
      // Leave ~0.0001 ETH for gas (minimal buffer), or 10% for very small balances
      const gasBuffer = Math.min(0.0001, balance * 0.1);
      const maxAmount = Math.max(0, balance - gasBuffer);
      // Floor to 6 decimal places to ensure we never exceed balance
      const floored = Math.floor(maxAmount * 1000000) / 1000000;
      setInputAmount(floored > 0 ? floored.toString() : "0");
    } else {
      setInputAmount(amount);
    }
  };

  // Handle suggested percentage click for token
  const handleSuggestedTokenPercentage = (percentage: number | "max") => {
    const balance = parseFloat(tokenBalance.replace(/,/g, ""));
    if (isNaN(balance) || balance <= 0) return;

    if (percentage === "max") {
      // Use raw balance with smart rounding to avoid precision issues
      const rawBalance = parseFloat(rawTokenBalance);
      // For large balances (>1000), floor to whole numbers
      // For medium balances (1-1000), floor to 2 decimal places
      // For small balances (<1), floor to 4 decimal places
      let maxAmount: number;
      if (rawBalance >= 10000) {
        // Large balance: floor to whole number, subtract 1
        maxAmount = Math.floor(rawBalance) - 1;
      } else if (rawBalance >= 1) {
        // Medium balance: floor to 2 decimals, subtract 0.01
        maxAmount = Math.floor(rawBalance * 100) / 100 - 0.01;
      } else {
        // Small balance: floor to 6 decimals, subtract 0.000001
        maxAmount = Math.floor(rawBalance * 1000000) / 1000000 - 0.000001;
      }
      setInputAmount(maxAmount > 0 ? maxAmount.toString() : "0");
    } else {
      const amount = (balance * percentage) / 100;
      // Floor to 2 decimal places
      const floored = Math.floor(amount * 100) / 100;
      setInputAmount(floored.toFixed(2));
    }
  };

  // Comprehensive validation function
  const getValidationError = (): string | null => {
    if (!inputAmount || inputAmount.trim() === "") {
      return null; // No error for empty input, just disable button
    }

    const amountNum = parseFloat(inputAmount);

    // Check for invalid number
    if (isNaN(amountNum) || !isFinite(amountNum)) {
      return "Please enter a valid amount";
    }

    // Check for zero or negative
    if (amountNum <= 0) {
      return "Amount must be greater than zero";
    }

    // Check for unreasonably large numbers (potential overflow)
    if (amountNum > 1e15) {
      return "Amount too large";
    }

    // Check minimum swap amount for ETH
    if (sellToken?.symbol === "ETH" && amountNum < MIN_ETH_SWAP) {
      return `Minimum swap amount is ${MIN_ETH_SWAP} ETH`;
    }

    // Check if user has sufficient balance
    const rawBalance = isBuyMode
      ? parseFloat(rawEthBalance)
      : parseFloat(rawTokenBalance);

    // Additional check for invalid balances
    if (isNaN(rawBalance) || rawBalance < 0) {
      return "Unable to fetch balance. Please refresh.";
    }

    if (isBuyMode) {
      // Buying tokens with ETH - need ETH balance + gas
      const gasBuffer = 0.0001; // Small gas buffer for Base (gas is cheap)
      if (amountNum > rawBalance - gasBuffer) {
        return "Insufficient ETH balance";
      }
      // Also check that user has enough for gas
      if (rawBalance < gasBuffer) {
        return "Insufficient ETH for gas fees";
      }
    } else {
      // Selling tokens for ETH
      if (amountNum > rawBalance) {
        return "Insufficient token balance";
      }
    }

    return null;
  };

  // Check if swap button should be disabled
  const isSwapDisabled = (): boolean => {
    if (!authenticated || wallets.length === 0 || !buyToken || !sellToken)
      return true;
    if (!isCorrectNetwork || isSwitching) return true; // Must be on Base network
    if (!inputAmount || inputAmount.trim() === "") return true;
    if (!outputAmount) return true; // No quote available
    if (loading) return true;

    const validationError = getValidationError();
    return validationError !== null;
  };

  const handleSwap = async () => {
    if (!authenticated || wallets.length === 0 || !buyToken || !sellToken)
      return;

    // Ensure we're on the correct network
    if (!isCorrectNetwork) {
      setError("Please switch to Base network to continue");
      return;
    }

    // Validate minimum swap amount for ETH
    const amountNum = parseFloat(inputAmount);
    if (sellToken.symbol === "ETH" && amountNum < MIN_ETH_SWAP) {
      setError(
        `Minimum swap amount is ${MIN_ETH_SWAP} ETH (~$${(MIN_ETH_SWAP * 3000).toFixed(0)}). Small swaps may fail due to fees and slippage.`,
      );
      return;
    }

    setError(null);
    setLoading(true);
    setTxHash(null);

    try {
      const eip1193Provider = await wallets[0].getEthereumProvider();
      const provider = new Web3Provider(eip1193Provider);
      const signer = provider.getSigner();

      // Try the swap, with one automatic retry on certain failures
      let result = await executeBaseSwap(
        signer,
        sellToken.address,
        buyToken.address,
        inputAmount,
        sellToken.decimals,
      );

      // If failed due to price movement, wait a moment and retry once
      if (
        !result.ok &&
        (result.reason.includes("price movement") ||
          result.reason.includes("Price moved") ||
          result.reason.includes("rejected by the pool"))
      ) {
        console.log("First attempt failed, retrying after short delay...");
        // Wait 1 second for new block/state
        await new Promise((resolve) => setTimeout(resolve, 1000));

        result = await executeBaseSwap(
          signer,
          sellToken.address,
          buyToken.address,
          inputAmount,
          sellToken.decimals,
        );
      }

      if (!result.ok) {
        setError(result.reason);
        return;
      }

      setTxHash(result.txHash);
      setInputAmount("");
      setOutputAmount("");
      // Play success sound
      playSuccessSound();
      // Refresh balances after swap
      setTimeout(fetchBalances, 2000);
    } catch (err: any) {
      setError(err?.message || "Swap failed");
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    setInputAmount("");
    setOutputAmount("");
    setError(null);
    setTxHash(null);
    onClose();
  };

  if (!open) return null;
  if (typeof window === "undefined") return null;

  const actionLabel = isBuyMode ? "Buy" : "Sell";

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

  // Portal to document.body so the fixed-position modal isn't trapped by
  // any ancestor that creates a containing block (transform, filter,
  // backdrop-filter, will-change). The coin page's sticky CTA uses
  // backdrop-blur which would otherwise pin the modal inline.
  return createPortal(
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4">
      <div
        ref={modalRef}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-[2.5rem] lg:rounded-[3rem] bg-bg p-6"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-1">
          <h2 className="text-lg font-semibold">
            Trade ${tokenInfo?.symbol || "Token"}
          </h2>
          <button
            onClick={handleClose}
            className="p-1 hover:text-text text-text-muted rounded-full transition-colors"
          >
            ✕
          </button>
        </div>

        {!tokenInfo ? (
          <div className="text-center text-gray-500 py-8">
            <p>Select a token to trade</p>
          </div>
        ) : (
          <>
            {/* Sell Section */}
            <div className="mt-4 rounded-[2rem] bg-gray-50 p-6 border border-gray-100">
              <div className="flex justify-between items-center">
                <p className="text-sm text-gray-500">Sell</p>
                <div className="flex items-center gap-1">
                  <button
                    onClick={toggleSwapDirection}
                    className="flex items-center gap-0.5 rounded-full bg-white px-3 py-1 text-sm border hover:border-gray-400"
                  >
                    <IoChevronUp size={12} />
                    <IoChevronDown size={12} />
                    <span className="font-semibold ml-0.5">
                      {sellToken?.symbol}
                    </span>
                  </button>
                </div>
              </div>

              <input
                type="number"
                value={inputAmount}
                onChange={(e) => setInputAmount(e.target.value)}
                placeholder="0.0"
                className="mt-2 w-full bg-transparent text-3xl font-medium outline-none placeholder:text-gray-300"
                min="0"
                step="any"
              />

              {/* Suggested amounts */}
              <div className="flex items-center justify-between mt-3">
                <div className="flex gap-2 text-sm text-gray-500">
                  {isBuyMode ? (
                    // ETH suggested amounts
                    <>
                      {ETH_SUGGESTED_AMOUNTS.map((amt) => (
                        <button
                          key={amt}
                          onClick={() => handleSuggestedEthAmount(amt)}
                          className="hover:text-primary transition-colors font-medium"
                        >
                          {amt}
                        </button>
                      ))}
                      <button
                        onClick={() => handleSuggestedEthAmount("max")}
                        className="hover:text-primary transition-colors font-medium"
                      >
                        Max
                      </button>
                    </>
                  ) : (
                    // Token suggested percentages
                    <>
                      {TOKEN_SUGGESTED_PERCENTAGES.map((pct) => (
                        <button
                          key={pct}
                          onClick={() => handleSuggestedTokenPercentage(pct)}
                          className="hover:text-primary transition-colors font-medium"
                        >
                          {pct}%
                        </button>
                      ))}
                      <button
                        onClick={() => handleSuggestedTokenPercentage("max")}
                        className="hover:text-primary transition-colors font-medium"
                      >
                        Max
                      </button>
                    </>
                  )}
                </div>
                <div className="flex items-center gap-1 text-sm">
                  <span
                    className={
                      inputAmount &&
                      parseFloat(inputAmount) >
                        (isBuyMode
                          ? parseFloat(rawEthBalance)
                          : parseFloat(rawTokenBalance))
                        ? "text-red-500"
                        : "text-gray-500"
                    }
                  >
                    {loadingBalances ? "Loading..." : `Balance ${sellBalance}`}
                  </span>
                  <button
                    onClick={fetchBalances}
                    className="p-1 hover:text-primary transition-colors"
                    disabled={loadingBalances}
                  >
                    <FiRefreshCw
                      size={12}
                      className={loadingBalances ? "animate-spin" : ""}
                    />
                  </button>
                </div>
              </div>
            </div>

            {/* Swap Direction Arrow */}
            <div className="flex justify-center -my-3 z-10 relative">
              <button
                onClick={toggleSwapDirection}
                className="rounded-full bg-white p-2 shadow-md border border-gray-100 hover:shadow-lg transition-shadow text-primary"
              >
                <FiArrowDown size={20} />
              </button>
            </div>

            {/* Buy Section */}
            <div className="rounded-[2rem] bg-gray-50 p-6 border border-gray-100">
              <div className="flex justify-between items-center">
                <p className="text-sm text-gray-500">Buy</p>
                <div className="flex items-center gap-1 rounded-full bg-white px-3 py-1 text-sm border border-none">
                  <span className="font-semibold">{buyToken?.symbol}</span>
                </div>
              </div>

              <input
                value={quoting ? "..." : outputAmount}
                disabled
                placeholder="0.0"
                className="mt-2 w-full bg-transparent text-3xl font-medium outline-none placeholder:text-gray-300 text-gray-500"
              />

              {quoting && (
                <p className="mt-2 text-xs text-gray-500">
                  Fetching best price…
                </p>
              )}

              {isDynamicFeePool && !quoting && outputAmount && (
                <p className="mt-2 text-xs text-yellow-600">
                  Dynamic fee pool - output is estimated. Actual amount may
                  vary.
                </p>
              )}

              {/* Buy token balance */}
              <div className="flex items-center justify-between mt-3">
                <div className="flex gap-2 text-sm text-gray-400">
                  {!isBuyMode ? (
                    // When selling token, show ETH amounts for output reference
                    <>
                      {ETH_SUGGESTED_AMOUNTS.map((amt) => (
                        <span key={amt} className="text-gray-400">
                          {amt}
                        </span>
                      ))}
                    </>
                  ) : (
                    // When buying token, show percentage buttons
                    <>
                      {TOKEN_SUGGESTED_PERCENTAGES.map((pct) => (
                        <span key={pct} className="text-gray-400">
                          {pct}%
                        </span>
                      ))}
                    </>
                  )}
                  <span className="text-gray-400">Max</span>
                </div>
                <div className="flex items-center gap-1 text-sm text-gray-500">
                  <span>
                    {loadingBalances ? "Loading..." : `Balance ${buyBalance}`}
                  </span>
                  <button
                    onClick={fetchBalances}
                    className="p-1 hover:text-primary transition-colors"
                    disabled={loadingBalances}
                  >
                    <FiRefreshCw
                      size={12}
                      className={loadingBalances ? "animate-spin" : ""}
                    />
                  </button>
                </div>
              </div>
            </div>

            {/* Success Message */}
            {txHash && (
              <div className="mt-4 p-4 rounded-2xl bg-green-50 border border-green-200">
                <div className="flex items-center gap-3">
                  <div className="flex-shrink-0 w-10 h-10 rounded-full bg-green-100 flex items-center justify-center">
                    <FiCheckCircle className="w-6 h-6 text-green-600" />
                  </div>
                  <div className="flex-1">
                    <p className="text-base font-semibold text-green-700">
                      Transaction Successful!
                    </p>
                    <p className="text-xs text-green-600 mt-0.5">
                      Your swap has been confirmed on Base
                    </p>
                  </div>
                </div>
                <a
                  href={`https://basescan.org/tx/${txHash}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 flex items-center justify-center gap-2 w-full py-2 rounded-xl bg-green-100 hover:bg-green-200 transition-colors text-green-700 text-sm font-medium"
                >
                  <span>View on BaseScan</span>
                  <FiExternalLink className="w-4 h-4" />
                </a>
              </div>
            )}

            {/* Error Message */}
            {error && (
              <div className="mt-4 p-4 rounded-2xl bg-red-50 border border-red-200">
                <ReportIssueModal
                  errorDescription="Execution Reverted: Insufficient Liquidity"
                  trigger={
                    <span className="text-red-500 cursor-pointer underline text-xs">
                      Transaction failed. Report this?
                    </span>
                  }
                />
                <div className="flex items-start gap-3">
                  <div className="flex-shrink-0 w-10 h-10 rounded-full bg-red-100 flex items-center justify-center">
                    <FiAlertCircle className="w-6 h-6 text-red-600" />
                  </div>
                  <div className="flex-1">
                    <p className="text-base font-semibold text-red-700">
                      {error.toLowerCase().includes("insufficient")
                        ? "Insufficient Balance"
                        : "Transaction Failed"}
                    </p>
                    <p className="text-xs text-red-600 mt-0.5 break-words">
                      {error.toLowerCase().includes("insufficient")
                        ? "You don't have enough tokens to complete this swap. Try a smaller amount."
                        : error.length > 100
                          ? error.slice(0, 100) + "..."
                          : error}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Network Warning */}
            {authenticated && wallets.length > 0 && !isCorrectNetwork && (
              <div className="mt-4 p-4 rounded-2xl bg-orange-50 border border-orange-200">
                <div className="flex items-start gap-3">
                  <div className="flex-shrink-0 w-10 h-10 rounded-full bg-orange-100 flex items-center justify-center">
                    <FiAlertCircle className="w-6 h-6 text-orange-600" />
                  </div>
                  <div className="flex-1">
                    <p className="text-base font-semibold text-orange-700">
                      Wrong Network
                    </p>
                    <p className="text-xs text-orange-600 mt-0.5">
                      {isSwitching
                        ? "Switching to Base network..."
                        : switchError
                          ? switchError
                          : "Please switch to Base network to continue"}
                    </p>
                  </div>
                </div>
                {switchError && (
                  <button
                    onClick={retrySwitchNetwork}
                    disabled={isSwitching}
                    className="mt-3 w-full py-2 rounded-xl bg-orange-100 hover:bg-orange-200 transition-colors text-orange-700 text-sm font-medium disabled:opacity-50"
                  >
                    {isSwitching ? "Switching..." : "Retry Switch to Base"}
                  </button>
                )}
              </div>
            )}

            {/* Action Button */}
            {!authenticated ? (
              // <div className="mt-4">
              //   <div className="p-4 rounded-2xl bg-blue-50 border border-blue-200 mb-3">
              //     <div className="flex items-center gap-3">
              //       <div className="flex-shrink-0 w-10 h-10 rounded-full bg-white shadow-sm flex items-center justify-center">
              //         <IoWallet className="w-5 h-5 text-primary" />
              //       </div>
              //       <div>
              //         <p className="text-sm font-semibold text-gray-800">
              //           Wallet Not Connected
              //         </p>
              //         <p className="text-xs text-gray-500">
              //           Connect your wallet to start trading
              //         </p>
              //       </div>
              //     </div>
              //   </div>
              //   <button
              //     onClick={login}
              //     className="w-full rounded-full bg-primary py-4 text-white font-bold text-lg hover:opacity-90 transition-all shadow-lg shadow-primary/20 flex items-center justify-center gap-2"
              //   >
              //     Connect Wallet
              //   </button>
              // </div>
              <div className="mt-5">
                <button
                  onClick={handleConnectClick}
                  className="w-full rounded-full bg-primary py-4 text-white font-bold text-lg hover:bg-[#28a84d] transition-all flex items-center justify-center gap-2"
                >
                  Connect Wallet
                </button>
                <p className="text-center text-sm text-gray-500 mt-3">
                  Connect your wallet to start trading
                </p>
              </div>
            ) : (
              (() => {
                const validationError = getValidationError();
                const isDisabled = isSwapDisabled();
                const hasInsufficientFunds = validationError
                  ?.toLowerCase()
                  .includes("insufficient");

                // Show different button states based on validation
                if (!inputAmount || inputAmount.trim() === "") {
                  return (
                    <button
                      disabled
                      className="mt-5 w-full rounded-full bg-gray-300 py-4 text-gray-500 font-bold text-lg cursor-not-allowed"
                    >
                      Enter an amount
                    </button>
                  );
                }

                if (!outputAmount && !quoting) {
                  return (
                    <button
                      disabled
                      className="mt-5 w-full rounded-full bg-gray-300 py-4 text-gray-500 font-bold text-lg cursor-not-allowed"
                    >
                      No liquidity available
                    </button>
                  );
                }

                if (hasInsufficientFunds) {
                  return (
                    <button
                      disabled
                      className="mt-5 w-full rounded-full bg-gray-300 py-4 text-gray-500 font-bold text-lg cursor-not-allowed border border-red-300"
                    >
                      Insufficient Funds
                    </button>
                  );
                }

                if (validationError) {
                  return (
                    <button
                      disabled
                      className="mt-5 w-full rounded-full bg-gray-300 py-4 text-gray-500 font-bold text-lg cursor-not-allowed"
                    >
                      {validationError}
                    </button>
                  );
                }

                // Valid state - show action button
                return (
                  <button
                    onClick={handleSwap}
                    disabled={isDisabled}
                    className="mt-5 w-full rounded-full bg-primary py-4 text-white font-bold text-lg disabled:opacity-50 disabled:cursor-not-allowed hover:bg-[#28a84d] transition-all"
                  >
                    {loading ? (
                      <span className="flex items-center justify-center gap-2">
                        <svg
                          className="animate-spin h-5 w-5"
                          viewBox="0 0 24 24"
                        >
                          <circle
                            className="opacity-25"
                            cx="12"
                            cy="12"
                            r="10"
                            stroke="currentColor"
                            strokeWidth="4"
                            fill="none"
                          />
                          <path
                            className="opacity-75"
                            fill="currentColor"
                            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                          />
                        </svg>
                        Swapping...
                      </span>
                    ) : (
                      actionLabel
                    )}
                  </button>
                );
              })()
            )}

            {/* Passive Risk Disclosure Footer */}
            <div className="mt-6 px-2 text-center">
              <p className="text-xs text-gray-500 leading-relaxed">
                Trading tokens involves risk. Review the{" "}
                <a
                  href="/risk-disclosure"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline font-medium"
                >
                  Risk Disclosure
                </a>
                .
              </p>
            </div>
          </>
        )}
      </div>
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
    </div>,
    document.body,
  );
}
