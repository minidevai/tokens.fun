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
import { IoChevronDown, IoChevronUp } from "react-icons/io5";
import { executeBaseSwap, getBaseQuote } from "@/app/lib/uniswap/baseSwap";
import { priceImpactNotice } from "@/app/lib/uniswap/priceImpactNotice";
import type { SwapTokenInfo } from "@/types/trade";
import { ethers } from "ethers";
import { useEnsureNetwork } from "@/hooks/useEnsureNetwork";
import { getChain } from "@/lib/chains/registry";
import { ReportIssueModal } from "./ReportIssueModal";
import ConnectWalletButton from "./ConnectWallet";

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

// Per-chain read providers (cached) — points quotes/balances at the token's chain.
const providerCache = new Map<number, ethers.providers.JsonRpcProvider>();
const getChainProvider = (chainId: number) => {
  let p = providerCache.get(chainId);
  if (!p) {
    p = new ethers.providers.JsonRpcProvider(getChain(chainId).rpcUrl);
    providerCache.set(chainId, p);
  }
  return p;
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
  const { authenticated } = usePrivy();
  const { wallets } = useWallets();
  const modalRef = useRef<HTMLDivElement>(null);
  // The token being traded governs the chain (defaults to Base).
  const tokenChainId = targetToken?.chainId ?? 8453;
  const tokenChain = getChain(tokenChainId); // for chain-aware labels + explorer links
  const { isCorrectNetwork, isSwitching, switchError, retrySwitchNetwork } =
    useEnsureNetwork(tokenChainId);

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
  // Quoted price impact, so the buyer sees the cost BEFORE signing rather than
  // discovering it via a refusal. null = unknown; we say nothing rather than guess.
  const [priceImpactBps, setPriceImpactBps] = useState<number | null>(null);
  // Hops in the quoted route — the impact banner is scoped to bridged trades.
  const [routeHops, setRouteHops] = useState<number>(1);
  // Raw (wei) output the user was last shown — the slippage basis for the swap.
  const [quotedAmountOutRaw, setQuotedAmountOutRaw] = useState<string | null>(null);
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
      const baseProvider = getChainProvider(tokenChainId);
      const userAddress = wallets[0].address;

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
    // Invalidate the slippage anchor SYNCHRONOUSLY, before the debounce below.
    // The anchor belongs to the previous input amount; leaving it in place lets a
    // fast click swap 5 ETH while the floor is still anchored to a 1 ETH quote —
    // a floor ~80% under fair value, which fills badly instead of reverting. That
    // is precisely the failure `minAmountOut` exists to prevent.
    setQuotedAmountOutRaw(null);
    setPriceImpactBps(null);
    setRouteHops(1);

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

    // Guards the async continuation below. Clearing the debounce timer is not
    // enough: once getBaseQuote is in flight, its response resolves regardless of
    // what the user typed since, and re-arms the anchor with the PREVIOUS input's
    // quote. Type "1", wait for the fetch to start, type "5" — without this flag
    // the 1-ETH anchor is reinstalled and a 5-ETH swap goes out against a floor
    // ~80% under fair value. Same failure as the debounce race, different door.
    let cancelled = false;

    const timeout = setTimeout(async () => {
      try {
        setQuoting(true);

        // Quote is a READ — use a provider on the TOKEN's chain, not the wallet's
        // (the wallet may still be on Base while quoting a Robinhood token, which
        // would read the wrong chain's StateView and revert with data=0x).
        const readProvider = getChainProvider(tokenChainId);

        // Get pool address from tokenInfo
        const poolAddress = tokenInfo?.poolAddress;

        const quote = await getBaseQuote(
          readProvider,
          sellToken.address,
          buyToken.address,
          inputAmount,
          sellToken.decimals,
          poolAddress,
          tokenChainId,
        );

        if (cancelled) return; // a newer input superseded this quote

        if (quote) {
          const formatted = parseFloat(quote.amountOut).toLocaleString(
            undefined,
            {
              maximumFractionDigits: 6,
            },
          );
          setOutputAmount(formatted);
          // Keep the RAW figure too: `outputAmount` is a localised display string
          // and cannot be used as a slippage basis. This is the number the user
          // actually approves by clicking swap, and the floor is anchored to it.
          try {
            setQuotedAmountOutRaw(
              ethers.utils.parseUnits(quote.amountOut, quote.decimals).toString(),
            );
          } catch {
            setQuotedAmountOutRaw(null);
          }
          setIsDynamicFeePool(quote.isDynamicFeePool || false);
          setPriceImpactBps(quote.priceImpactBps ?? null);
          setRouteHops(quote.route?.length ?? 1);
          setError(null);
        } else {
          setOutputAmount("");
          setQuotedAmountOutRaw(null);
          setError("No liquidity pool found for this token.");
        }
      } catch (err) {
        if (cancelled) return;
        console.error("Quote error:", err);
        setOutputAmount("");
      } finally {
        if (!cancelled) setQuoting(false);
      }
    }, 400);

    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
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
    // No fresh anchor => the quote in view does not correspond to this input yet.
    // Swapping here would fall back to an unanchored floor; wait for the quote.
    if (!quotedAmountOutRaw) return true;
    if (loading) return true;

    const validationError = getValidationError();
    return validationError !== null;
  };

  const handleSwap = async () => {
    if (!authenticated || wallets.length === 0 || !buyToken || !sellToken)
      return;

    // Ensure we're on the correct network
    if (!isCorrectNetwork) {
      setError(`Please switch to ${tokenChain.label} network to continue`);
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
        undefined,
        tokenChainId,
        { expectedAmountOutRaw: quotedAmountOutRaw },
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

        // Retry against the SAME approval. Re-anchoring here would auto-accept
        // whatever price caused the first attempt to fail — which is the bug.
        result = await executeBaseSwap(
          signer,
          sellToken.address,
          buyToken.address,
          inputAmount,
          sellToken.decimals,
          undefined,
          tokenChainId,
          { expectedAmountOutRaw: quotedAmountOutRaw },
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

  // Portal to document.body so the fixed-position modal isn't trapped by
  // any ancestor that creates a containing block (transform, filter,
  // backdrop-filter, will-change). The coin page's sticky CTA uses
  // backdrop-blur which would otherwise pin the modal inline.
  return createPortal(
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4">
      <div
        ref={modalRef}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-[2.5rem] lg:rounded-[3rem] bg-background p-6"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-1">
          <h2 className="text-lg font-semibold text-foreground">
            Trade ${tokenInfo?.symbol || "Token"}
          </h2>
          <button
            onClick={handleClose}
            className="p-1 hover:text-foreground text-muted-foreground rounded-full transition-colors cursor-pointer"
          >
            ✕
          </button>
        </div>

        {!tokenInfo ? (
          <div className="text-center text-muted-foreground py-8">
            <p>Select a token to trade</p>
          </div>
        ) : (
          <>
            {/* Sell Section */}
            <div className="mt-4 rounded-[2rem] bg-secondary p-6 border border-border">
              <div className="flex justify-between items-center">
                <p className="text-sm text-muted-foreground">Sell</p>
                <div className="flex items-center gap-1">
                  <button
                    onClick={toggleSwapDirection}
                    className="flex items-center gap-0.5 rounded-full bg-background px-3 py-1 text-sm border border-border hover:border-border-hover cursor-pointer"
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
                className="mt-2 w-full bg-transparent text-3xl font-medium outline-none placeholder:text-muted-subtle text-foreground"
                min="0"
                step="any"
              />

              {/* Suggested amounts */}
              <div className="flex items-center justify-between mt-3">
                <div className="flex gap-2 text-sm text-muted-foreground">
                  {isBuyMode ? (
                    // ETH suggested amounts
                    <>
                      {ETH_SUGGESTED_AMOUNTS.map((amt) => (
                        <button
                          key={amt}
                          onClick={() => handleSuggestedEthAmount(amt)}
                          className="hover:text-primary transition-colors font-medium cursor-pointer"
                        >
                          {amt}
                        </button>
                      ))}
                      <button
                        onClick={() => handleSuggestedEthAmount("max")}
                        className="hover:text-primary transition-colors font-medium cursor-pointer"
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
                          className="hover:text-primary transition-colors font-medium cursor-pointer"
                        >
                          {pct}%
                        </button>
                      ))}
                      <button
                        onClick={() => handleSuggestedTokenPercentage("max")}
                        className="hover:text-primary transition-colors font-medium cursor-pointer"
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
                        ? "text-error-500"
                        : "text-muted-foreground"
                    }
                  >
                    {loadingBalances ? "Loading..." : `Balance ${sellBalance}`}
                  </span>
                  <button
                    onClick={fetchBalances}
                    className="p-1 hover:text-primary transition-colors cursor-pointer"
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
                className="rounded-full bg-background p-2 shadow-md border border-border hover:shadow-lg transition-shadow text-primary cursor-pointer"
              >
                <FiArrowDown size={20} />
              </button>
            </div>

            {/* Buy Section */}
            <div className="rounded-[2rem] bg-secondary p-6 border border-border">
              <div className="flex justify-between items-center">
                <p className="text-sm text-muted-foreground">Buy</p>
                <div className="flex items-center gap-1 rounded-full bg-background px-3 py-1 text-sm border border-none">
                  <span className="font-semibold">{buyToken?.symbol}</span>
                </div>
              </div>

              <input
                value={quoting ? "..." : outputAmount}
                disabled
                placeholder="0.0"
                className="mt-2 w-full bg-transparent text-3xl font-medium outline-none placeholder:text-muted-subtle text-muted-foreground"
              />

              {quoting && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Fetching best price…
                </p>
              )}

              {isDynamicFeePool && !quoting && outputAmount && (
                <p className="mt-2 text-xs text-warning-600">
                  Dynamic fee pool - output is estimated. Actual amount may
                  vary.
                </p>
              )}

              {/* Price impact. Routing through a thin numeraire costs real money
                  (~12.5% at $5K on the MINI bridge hop), and the swap is refused
                  outright at 25% — the user needs the number before signing, not
                  a surprise revert after. */}
              {!quoting &&
                outputAmount &&
                (() => {
                  const notice = priceImpactNotice(priceImpactBps, routeHops);
                  if (!notice) return null;
                  return (
                    <p
                      className={`mt-2 text-xs ${
                        notice.level === "warn"
                          ? "text-warning-600"
                          : "text-red-500 font-medium"
                      }`}
                      role="status"
                    >
                      {notice.text}
                    </p>
                  );
                })()}

              {/* Buy token balance */}
              <div className="flex items-center justify-between mt-3">
                <div className="flex gap-2 text-sm text-muted-subtle">
                  {!isBuyMode ? (
                    // When selling token, show ETH amounts for output reference
                    <>
                      {ETH_SUGGESTED_AMOUNTS.map((amt) => (
                        <span key={amt} className="text-muted-subtle">
                          {amt}
                        </span>
                      ))}
                    </>
                  ) : (
                    // When buying token, show percentage buttons
                    <>
                      {TOKEN_SUGGESTED_PERCENTAGES.map((pct) => (
                        <span key={pct} className="text-muted-subtle">
                          {pct}%
                        </span>
                      ))}
                    </>
                  )}
                  <span className="text-muted-subtle">Max</span>
                </div>
                <div className="flex items-center gap-1 text-sm text-muted-foreground">
                  <span>
                    {loadingBalances ? "Loading..." : `Balance ${buyBalance}`}
                  </span>
                  <button
                    onClick={fetchBalances}
                    className="p-1 hover:text-primary transition-colors cursor-pointer"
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
              <div className="mt-4 p-4 rounded-2xl bg-success-50 border border-success-100">
                <div className="flex items-center gap-3">
                  <div className="flex-shrink-0 w-10 h-10 rounded-full bg-success-100 flex items-center justify-center">
                    <FiCheckCircle className="w-6 h-6 text-success-600" />
                  </div>
                  <div className="flex-1">
                    <p className="text-base font-semibold text-success-700">
                      Transaction Successful!
                    </p>
                    <p className="text-xs text-success-600 mt-0.5">
                      Your swap has been confirmed on {tokenChain.label}
                    </p>
                  </div>
                </div>
                <a
                  href={txHash ? tokenChain.explorerTxUrl(txHash) : "#"}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 flex items-center justify-center gap-2 w-full py-2 rounded-xl bg-success-100 hover:opacity-80 transition-colors text-success-700 text-sm font-medium"
                >
                  <span>View on explorer</span>
                  <FiExternalLink className="w-4 h-4" />
                </a>
              </div>
            )}

            {/* Error Message */}
            {error && (
              <div className="mt-4 p-4 rounded-2xl bg-error-50 border border-error-100">
                <ReportIssueModal
                  errorDescription={error}
                  trigger={
                    <span className="text-error-500 cursor-pointer underline text-xs">
                      Transaction failed. Report this?
                    </span>
                  }
                />
                <div className="flex items-start gap-3">
                  <div className="flex-shrink-0 w-10 h-10 rounded-full bg-error-100 flex items-center justify-center">
                    <FiAlertCircle className="w-6 h-6 text-error-600" />
                  </div>
                  <div className="flex-1">
                    <p className="text-base font-semibold text-error-700">
                      {error.toLowerCase().includes("insufficient")
                        ? "Insufficient Balance"
                        : "Transaction Failed"}
                    </p>
                    <p className="text-xs text-error-600 mt-0.5 break-words">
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
              <div className="mt-4 p-4 rounded-2xl bg-warning-50 border border-warning-100">
                <div className="flex items-start gap-3">
                  <div className="flex-shrink-0 w-10 h-10 rounded-full bg-warning-100 flex items-center justify-center">
                    <FiAlertCircle className="w-6 h-6 text-warning-600" />
                  </div>
                  <div className="flex-1">
                    <p className="text-base font-semibold text-warning-700">
                      Wrong Network
                    </p>
                    <p className="text-xs text-warning-600 mt-0.5">
                      {isSwitching
                        ? `Switching to ${tokenChain.label} network...`
                        : switchError
                          ? switchError
                          : `Please switch to ${tokenChain.label} network to continue`}
                    </p>
                  </div>
                </div>
                {switchError && (
                  <button
                    onClick={retrySwitchNetwork}
                    disabled={isSwitching}
                    className="mt-3 w-full py-2 rounded-xl bg-warning-100 hover:opacity-80 transition-colors text-warning-700 text-sm font-medium disabled:opacity-50"
                  >
                    {isSwitching ? "Switching..." : "Retry Switch to Base"}
                  </button>
                )}
              </div>
            )}

            {/* Action Button */}
            {!authenticated ? (
              <div className="mt-3.5">
                <ConnectWalletButton
                  className="w-full rounded-full bg-primary py-4 text-primary-foreground font-bold text-lg hover:opacity-90 transition-all flex items-center justify-center gap-2"
                  variant="primary"
                />
                <p className="text-center text-sm text-muted-foreground mt-3">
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
                      className="mt-3.5 w-full rounded-full bg-muted py-4 text-muted-foreground font-bold text-lg cursor-not-allowed"
                    >
                      Enter an amount
                    </button>
                  );
                }

                if (!outputAmount && !quoting) {
                  return (
                    <button
                      disabled
                      className="mt-3.5 w-full rounded-full bg-muted py-4 text-muted-foreground font-bold text-lg cursor-not-allowed"
                    >
                      No liquidity available
                    </button>
                  );
                }

                if (hasInsufficientFunds) {
                  return (
                    <button
                      disabled
                      className="mt-3.5 w-full rounded-full bg-muted py-4 text-muted-foreground font-bold text-lg cursor-not-allowed border border-error-500"
                    >
                      Insufficient Funds
                    </button>
                  );
                }

                if (validationError) {
                  return (
                    <button
                      disabled
                      className="mt-3.5 w-full rounded-full bg-muted py-4 text-muted-foreground font-bold text-lg cursor-not-allowed"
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
                    className="mt-3.5 w-full rounded-full bg-primary py-4 text-primary-foreground font-bold text-lg disabled:opacity-50 disabled:cursor-not-allowed hover:opacity-90 transition-all cursor-pointer"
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
            <div className="mt-2 px-2 text-center">
              <p className="text-xs text-muted-foreground leading-relaxed">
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
    </div>,
    document.body,
  );
}
