"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import { Web3Provider } from "@ethersproject/providers";
import { FiArrowDown, FiRefreshCw, FiCheckCircle, FiAlertCircle, FiExternalLink } from "react-icons/fi";
import { IoChevronDown, IoChevronUp, IoWallet } from "react-icons/io5";
import { executeBaseSwap, getBaseQuote } from "@/app/lib/uniswap/baseSwap";
import type { SwapTokenInfo } from "@/app/providers/ModalProvider";
import { ethers } from "ethers";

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

  // isBuyMode: true = buying token with ETH (Sell ETH), false = selling token for ETH (Sell Token)
  const [isBuyMode, setIsBuyMode] = useState(true);
  const [tokenInfo, setTokenInfo] = useState<TokenOption | null>(null);

  const [inputAmount, setInputAmount] = useState("");
  const [outputAmount, setOutputAmount] = useState("");

  // Balances (display values and raw values for max)
  const [ethBalance, setEthBalance] = useState<string>("0.00");
  const [tokenBalance, setTokenBalance] = useState<string>("0.00");
  const [rawEthBalance, setRawEthBalance] = useState<string>("0");
  const [rawTokenBalance, setRawTokenBalance] = useState<string>("0");
  const [tokenDecimals, setTokenDecimals] = useState<number>(18);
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

  // Fetch balances
  const fetchBalances = useCallback(async () => {
    if (!wallets.length || !tokenInfo) return;
    
    setLoadingBalances(true);
    try {
      const baseProvider = new ethers.providers.JsonRpcProvider("https://mainnet.base.org");
      const userAddress = await wallets[0].address;
      
      // Fetch ETH balance
      const ethBal = await baseProvider.getBalance(userAddress);
      const ethBalFormatted = ethers.utils.formatEther(ethBal);
      setRawEthBalance(ethBalFormatted); // Store exact value
      setEthBalance(parseFloat(ethBalFormatted).toFixed(4)); // Display value
      
      // Fetch token balance
      if (tokenInfo.address !== ethers.constants.AddressZero) {
        const tokenContract = new ethers.Contract(tokenInfo.address, ERC20_BALANCE_ABI, baseProvider);
        const tokenBal = await tokenContract.balanceOf(userAddress);
        const decimals = await tokenContract.decimals();
        const tokenBalFormatted = ethers.utils.formatUnits(tokenBal, decimals);
        setRawTokenBalance(tokenBalFormatted); // Store exact value
        setTokenDecimals(decimals);
        const formatted = parseFloat(tokenBalFormatted);
        setTokenBalance(formatted > 1000000 ? formatted.toExponential(2) : formatted.toFixed(2)); // Display value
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
    // Reset ALL state when modal opens with new token - including balances
    setInputAmount("");
    setOutputAmount("");
    setError(null);
    setTxHash(null);
    setIsBuyMode(true);
    
    // Reset balances to 0 immediately to avoid showing stale data
    setEthBalance("0.00");
    setTokenBalance("0.00");
    setRawEthBalance("0");
    setRawTokenBalance("0");
    setTokenDecimals(18);
    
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
    if (!wallets.length || !inputAmount || !sellToken || !buyToken) {
      setOutputAmount("");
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
          poolAddress
        );

        if (quote) {
          const formatted = parseFloat(quote.amountOut).toLocaleString(undefined, {
            maximumFractionDigits: 6,
          });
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
      // Use exact raw balance, leave some for gas
      const rawBal = parseFloat(rawEthBalance);
      const maxAmount = Math.max(0, rawBal - 0.0005); // Leave 0.0005 ETH for gas (Base has low fees)
      // Use full precision for the swap
      setInputAmount(maxAmount.toString());
    } else {
      setInputAmount(amount);
    }
  };

  // Handle suggested percentage click for token
  const handleSuggestedTokenPercentage = (percentage: number | "max") => {
    const rawBal = parseFloat(rawTokenBalance);
    if (isNaN(rawBal) || rawBal <= 0) return;
    
    if (percentage === "max") {
      // Use exact raw balance - no rounding!
      setInputAmount(rawTokenBalance);
    } else {
      // For percentages, use the raw balance and calculate
      const amount = rawBal * percentage / 100;
      setInputAmount(amount.toString());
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
    const rawBalance = isBuyMode ? parseFloat(rawEthBalance) : parseFloat(rawTokenBalance);
    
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
      // Selling tokens for ETH - need token balance AND ETH for gas
      if (amountNum > rawBalance) {
        return `Insufficient ${sellToken?.symbol} balance`;
      }
      // Check if user has enough ETH for gas when selling tokens
      const ethBalanceNum = parseFloat(rawEthBalance);
      const minGasRequired = 0.0001;
      if (ethBalanceNum < minGasRequired) {
        return "Insufficient ETH for gas fees";
      }
    }

    return null;
  };

  // Check if swap button should be disabled
  const isSwapDisabled = (): boolean => {
    if (!authenticated || wallets.length === 0 || !buyToken || !sellToken) return true;
    if (!inputAmount || inputAmount.trim() === "") return true;
    if (!outputAmount) return true; // No quote available
    if (loading) return true;
    
    const validationError = getValidationError();
    return validationError !== null;
  };

  const handleSwap = async () => {
    if (!authenticated || wallets.length === 0 || !buyToken || !sellToken) return;

    // Run validation before proceeding
    const validationError = getValidationError();
    if (validationError) {
      setError(validationError);
      return;
    }

    setError(null);
    setLoading(true);
    setTxHash(null);

    try {
      const eip1193Provider = await wallets[0].getEthereumProvider();
      const provider = new Web3Provider(eip1193Provider);
      
      const network = await provider.getNetwork();
      const BASE_CHAIN_ID = 8453;
      
      if (network.chainId !== BASE_CHAIN_ID) {
        try {
          await eip1193Provider.request({
            method: "wallet_switchEthereumChain",
            params: [{ chainId: `0x${BASE_CHAIN_ID.toString(16)}` }],
          });
          await new Promise(resolve => setTimeout(resolve, 1000));
        } catch (switchError: any) {
          if (switchError.code === 4902) {
            try {
              await eip1193Provider.request({
                method: "wallet_addEthereumChain",
                params: [
                  {
                    chainId: `0x${BASE_CHAIN_ID.toString(16)}`,
                    chainName: "Base",
                    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
                    rpcUrls: ["https://mainnet.base.org"],
                    blockExplorerUrls: ["https://basescan.org"],
                  },
                ],
              });
            } catch {
              setError("Failed to add Base network to wallet");
              setLoading(false);
              return;
            }
          } else {
            setError("Please switch to Base network in your wallet");
            setLoading(false);
            return;
          }
        }
      }

      const signer = provider.getSigner();

      const result = await executeBaseSwap(
        signer,
        sellToken.address,
        buyToken.address,
        inputAmount,
        sellToken.decimals
      );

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

  const actionLabel = isBuyMode ? "Buy" : "Sell";

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70 p-4">
      <div
        ref={modalRef}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-[#1a1a1a] p-5"
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-white">
            Trade ${tokenInfo?.symbol || "Token"}
          </h2>
          <button
            onClick={handleClose}
            className="text-gray-400 hover:text-white transition-colors text-xl"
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
            <div className="rounded-xl bg-[#252525] p-4 border border-gray-700">
              <p className="text-sm text-gray-400 mb-2">Sell</p>
              
              <div className="flex items-center justify-between">
                <input
                  type="number"
                  value={inputAmount}
                  onChange={(e) => setInputAmount(e.target.value)}
                  placeholder="0.0"
                  className="w-full bg-transparent text-3xl text-white outline-none font-medium"
                  min="0"
                  step="any"
                />
                <div className="flex items-center gap-1 text-white font-medium ml-2">
                  <button 
                    onClick={toggleSwapDirection}
                    className="flex items-center gap-1 hover:bg-gray-700 rounded px-2 py-1 transition-colors"
                  >
                    <IoChevronUp size={12} />
                    <IoChevronDown size={12} />
                  </button>
                  <span>{sellToken?.symbol}</span>
                </div>
              </div>
              
              {/* Suggested amounts */}
              <div className="flex items-center justify-between mt-3">
                <div className="flex gap-2 text-sm text-gray-400">
                  {isBuyMode ? (
                    // ETH suggested amounts
                    <>
                      {ETH_SUGGESTED_AMOUNTS.map((amt) => (
                        <button
                          key={amt}
                          onClick={() => handleSuggestedEthAmount(amt)}
                          className="hover:text-white transition-colors"
                        >
                          {amt}
                        </button>
                      ))}
                      <button
                        onClick={() => handleSuggestedEthAmount("max")}
                        className="hover:text-white transition-colors"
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
                          className="hover:text-white transition-colors"
                        >
                          {pct}%
                        </button>
                      ))}
                      <button
                        onClick={() => handleSuggestedTokenPercentage("max")}
                        className="hover:text-white transition-colors"
                      >
                        Max
                      </button>
                    </>
                  )}
                </div>
                <div className="flex items-center gap-1 text-sm">
                  <span className={
                    inputAmount && parseFloat(inputAmount) > (isBuyMode ? parseFloat(rawEthBalance) : parseFloat(rawTokenBalance))
                      ? "text-red-400"
                      : "text-gray-400"
                  }>
                    {loadingBalances ? "Balance: Loading..." : `Balance ${sellBalance}`}
                  </span>
                  <button 
                    onClick={fetchBalances}
                    className="p-1 hover:text-white transition-colors border border-gray-600 rounded text-gray-400"
                    disabled={loadingBalances}
                  >
                    <FiRefreshCw size={12} className={loadingBalances ? "animate-spin" : ""} />
                  </button>
                </div>
              </div>
            </div>

            {/* Swap Direction Arrow */}
            <div className="flex justify-center -my-2 z-10 relative">
              <button
                onClick={toggleSwapDirection}
                className="rounded-lg bg-[#252525] p-2 border border-gray-700 hover:bg-gray-700 transition-colors"
              >
                <FiArrowDown size={18} className="text-gray-400" />
              </button>
            </div>

            {/* Buy Section */}
            <div className="rounded-xl bg-[#252525] p-4 border border-gray-700">
              <p className="text-sm text-gray-400 mb-2">Buy</p>
              
              <div className="flex items-center justify-between">
                <input
                  value={quoting ? "" : outputAmount}
                  disabled
                  placeholder="0.0"
                  className="w-full bg-transparent text-3xl text-white outline-none font-medium"
                />
                <span className="text-white font-medium ml-2">{buyToken?.symbol}</span>
              </div>
              
              {quoting && (
                <p className="mt-2 text-xs text-gray-500">Fetching best price…</p>
              )}
              
              {isDynamicFeePool && !quoting && outputAmount && (
                <p className="mt-2 text-xs text-yellow-500">
                  ⚠️ Dynamic fee pool - output is estimated. Actual amount may vary.
                </p>
              )}
              
              {/* Buy token suggested percentages */}
              <div className="flex items-center justify-between mt-3">
                <div className="flex gap-2 text-sm text-gray-400">
                  {!isBuyMode ? (
                    // When selling token, show ETH amounts for output reference
                    <>
                      {ETH_SUGGESTED_AMOUNTS.map((amt) => (
                        <span key={amt} className="text-gray-500">{amt}</span>
                      ))}
                    </>
                  ) : (
                    // When buying token, show percentage buttons
                    <>
                      {TOKEN_SUGGESTED_PERCENTAGES.map((pct) => (
                        <span key={pct} className="text-gray-500">{pct}%</span>
                      ))}
                    </>
                  )}
                  <span className="text-gray-500">Max</span>
                </div>
                <div className="flex items-center gap-1 text-sm text-gray-400">
                  <span>{loadingBalances ? "Balance: Loading..." : `Balance ${buyBalance}`}</span>
                  <button 
                    onClick={fetchBalances}
                    className="p-1 hover:text-white transition-colors border border-gray-600 rounded"
                    disabled={loadingBalances}
                  >
                    <FiRefreshCw size={12} className={loadingBalances ? "animate-spin" : ""} />
                  </button>
                </div>
              </div>
            </div>

            {/* Success Message */}
            {txHash && (
              <div className="mt-4 p-4 rounded-xl bg-gradient-to-r from-green-900/40 to-emerald-900/40 border border-green-500/50 animate-pulse">
                <div className="flex items-center gap-3">
                  <div className="flex-shrink-0 w-10 h-10 rounded-full bg-green-500/20 flex items-center justify-center">
                    <FiCheckCircle className="w-6 h-6 text-green-400" />
                  </div>
                  <div className="flex-1">
                    <p className="text-base font-semibold text-green-400">Transaction Successful! 🎉</p>
                    <p className="text-xs text-green-500/80 mt-0.5">Your swap has been confirmed on Base</p>
                  </div>
                </div>
                <a
                  href={`https://basescan.org/tx/${txHash}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 flex items-center justify-center gap-2 w-full py-2 rounded-lg bg-green-500/20 hover:bg-green-500/30 transition-colors text-green-400 text-sm font-medium"
                >
                  <span>View on BaseScan</span>
                  <FiExternalLink className="w-4 h-4" />
                </a>
              </div>
            )}

            {/* Error Message */}
            {error && (
              <div className="mt-4 p-4 rounded-xl bg-gradient-to-r from-red-900/40 to-rose-900/40 border border-red-500/50">
                <div className="flex items-start gap-3">
                  <div className="flex-shrink-0 w-10 h-10 rounded-full bg-red-500/20 flex items-center justify-center">
                    <FiAlertCircle className="w-6 h-6 text-red-400" />
                  </div>
                  <div className="flex-1">
                    <p className="text-base font-semibold text-red-400">
                      {error.toLowerCase().includes("insufficient") ? "Insufficient Balance" : "Transaction Failed"}
                    </p>
                    <p className="text-xs text-red-400/80 mt-0.5 break-words">
                      {error.toLowerCase().includes("insufficient") 
                        ? "You don't have enough tokens to complete this swap. Try a smaller amount."
                        : error.length > 100 ? error.slice(0, 100) + "..." : error}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Action Button */}
            {!authenticated ? (
              <div className="mt-4">
                <div className="p-4 rounded-xl bg-gradient-to-r from-blue-900/30 to-indigo-900/30 border border-blue-500/30 mb-3">
                  <div className="flex items-center gap-3">
                    <div className="flex-shrink-0 w-10 h-10 rounded-full bg-blue-500/20 flex items-center justify-center">
                      <IoWallet className="w-5 h-5 text-blue-400" />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-blue-400">Wallet Not Connected</p>
                      <p className="text-xs text-blue-400/70">Connect your wallet to start trading</p>
                    </div>
                  </div>
                </div>
                <button
                  onClick={login}
                  className="w-full rounded-xl bg-gradient-to-r from-blue-500 to-indigo-500 py-4 text-white font-semibold hover:opacity-90 transition-all hover:scale-[1.02] active:scale-[0.98] flex items-center justify-center gap-2"
                >
                  <IoWallet className="w-5 h-5" />
                  Connect Wallet
                </button>
              </div>
            ) : (() => {
              const validationError = getValidationError();
              const isDisabled = isSwapDisabled();
              const hasInsufficientFunds = validationError?.toLowerCase().includes("insufficient");
              
              // Show different button states based on validation
              if (!inputAmount || inputAmount.trim() === "") {
                return (
                  <button
                    disabled
                    className="mt-4 w-full rounded-xl bg-gray-700/50 py-4 text-gray-500 font-medium cursor-not-allowed"
                  >
                    Enter an amount
                  </button>
                );
              }
              
              if (!outputAmount && !quoting) {
                return (
                  <button
                    disabled
                    className="mt-4 w-full rounded-xl bg-gray-700/50 py-4 text-gray-500 font-medium cursor-not-allowed"
                  >
                    No liquidity available
                  </button>
                );
              }
              
              if (hasInsufficientFunds) {
                return (
                  <button
                    disabled
                    className="mt-4 w-full rounded-xl bg-gray-700/50 py-4 text-gray-500 font-medium cursor-not-allowed border border-red-500/30"
                  >
                    Insufficient Funds
                  </button>
                );
              }
              
              if (validationError) {
                return (
                  <button
                    disabled
                    className="mt-4 w-full rounded-xl bg-gray-700/50 py-4 text-gray-500 font-medium cursor-not-allowed"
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
                  className="mt-4 w-full rounded-xl bg-gradient-to-r from-[#34C759] to-[#30B350] py-4 text-white font-semibold hover:opacity-90 transition-all hover:scale-[1.02] active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100"
                >
                  {loading ? (
                    <span className="flex items-center justify-center gap-2">
                      <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                      </svg>
                      Swapping...
                    </span>
                  ) : actionLabel}
                </button>
              );
            })()}
          </>
        )}
      </div>
    </div>
  );
}
