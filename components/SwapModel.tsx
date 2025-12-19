"use client";

import { useEffect, useRef, useState } from "react";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import { Web3Provider } from "@ethersproject/providers";
import { FiArrowDown } from "react-icons/fi";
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

/* -------------------------------------------------------------------------- */
/* Swap Modal                                                                  */
/* -------------------------------------------------------------------------- */

export function SwapModal({ open, onClose, targetToken }: Props) {
  const { authenticated, login } = usePrivy();
  const { wallets } = useWallets();
  const modalRef = useRef<HTMLDivElement>(null);

  // Sell token is always ETH, buy token is the target token
  const [sellToken] = useState<TokenOption>(ETH_TOKEN);
  const [buyToken, setBuyToken] = useState<TokenOption | null>(null);

  const [sellAmount, setSellAmount] = useState("");
  const [buyAmount, setBuyAmount] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [quoting, setQuoting] = useState(false);
  const [txHash, setTxHash] = useState<string | null>(null);

  // Set buy token when targetToken changes
  useEffect(() => {
    if (targetToken) {
      setBuyToken({
        symbol: targetToken.symbol,
        address: targetToken.address,
        name: targetToken.name,
        imageUrl: targetToken.imageUrl,
        decimals: 18, // Most tokens are 18 decimals
        poolAddress: targetToken.poolAddress,
      });
    } else {
      setBuyToken(null);
    }
    // Reset state when modal opens with new token
    setSellAmount("");
    setBuyAmount("");
    setError(null);
    setTxHash(null);
  }, [targetToken, open]);

  useEffect(() => {
    document.body.classList.toggle("modal-open", open);
    return () => document.body.classList.remove("modal-open");
  }, [open]);

  // Get quote when sell amount changes
  useEffect(() => {
    if (!wallets.length || !sellAmount || !buyToken) {
      setBuyAmount("");
      return;
    }

    const timeout = setTimeout(async () => {
      try {
        setQuoting(true);

        const eip1193Provider = await wallets[0].getEthereumProvider();
        const provider = new Web3Provider(eip1193Provider);

        const quote = await getBaseQuote(
          provider,
          sellToken.address,
          buyToken.address,
          sellAmount,
          sellToken.decimals,
          buyToken.poolAddress
        );

        if (quote) {
          // Format to reasonable decimal places
          const formatted = parseFloat(quote.amountOut).toLocaleString(undefined, {
            maximumFractionDigits: 6,
          });
          setBuyAmount(formatted);
          setError(null);
        } else {
          setBuyAmount("");
          setError("No liquidity pool found for this token. Trading is not available.");
        }
      } catch (err) {
        console.error("Quote error:", err);
        setBuyAmount("");
      } finally {
        setQuoting(false);
      }
    }, 400);

    return () => clearTimeout(timeout);
  }, [sellAmount, sellToken, buyToken, wallets]);

  const handleSwap = async () => {
    if (!authenticated || wallets.length === 0 || !buyToken) return;

    setError(null);
    setLoading(true);
    setTxHash(null);

    try {
      const eip1193Provider = await wallets[0].getEthereumProvider();
      const provider = new Web3Provider(eip1193Provider);
      
      // Check current network
      const network = await provider.getNetwork();
      const BASE_CHAIN_ID = 8453;
      
      // If not on Base, try to switch
      if (network.chainId !== BASE_CHAIN_ID) {
        try {
          await eip1193Provider.request({
            method: "wallet_switchEthereumChain",
            params: [{ chainId: `0x${BASE_CHAIN_ID.toString(16)}` }],
          });
          
          // Wait a bit for the network switch to complete
          await new Promise(resolve => setTimeout(resolve, 1000));
        } catch (switchError: any) {
          // If the chain hasn't been added to the wallet, add it
          if (switchError.code === 4902) {
            try {
              await eip1193Provider.request({
                method: "wallet_addEthereumChain",
                params: [
                  {
                    chainId: `0x${BASE_CHAIN_ID.toString(16)}`,
                    chainName: "Base",
                    nativeCurrency: {
                      name: "Ether",
                      symbol: "ETH",
                      decimals: 18,
                    },
                    rpcUrls: ["https://mainnet.base.org"],
                    blockExplorerUrls: ["https://basescan.org"],
                  },
                ],
              });
            } catch (addError: any) {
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
        sellAmount,
        sellToken.decimals
      );

      if (!result.ok) {
        setError(result.reason);
        return;
      }

      setTxHash(result.txHash);
      setSellAmount("");
      setBuyAmount("");
    } catch (err: any) {
      setError(err?.message || "Swap failed");
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    setSellAmount("");
    setBuyAmount("");
    setError(null);
    setTxHash(null);
    onClose();
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 p-4">
      <div
        ref={modalRef}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-[2.5rem] lg:rounded-[3rem] bg-bg p-6"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-1">
          <h2 className="text-lg font-semibold">
            {buyToken ? `Buy ${buyToken.symbol}` : "Swap"}
          </h2>
          <button
            onClick={handleClose}
            className="p-1 hover:bg-gray-100 rounded-full transition-colors"
          >
            ✕
          </button>
        </div>

        {!buyToken ? (
          <div className="mt-6 text-center text-gray-500 py-8">
            <p>Select a token to trade</p>
          </div>
        ) : (
          <>
            {/* Sell (ETH) */}
            <div className="mt-4 rounded-2xl bg-gray-100 p-4">
              <div className="flex justify-between items-center">
                <p className="text-sm text-gray-500">You pay</p>
                <div className="flex items-center gap-2 rounded-full bg-bg px-3 py-1 text-sm shadow-sm">
                  <span className="font-medium">{sellToken.symbol}</span>
                </div>
              </div>

              <input
                type="number"
                value={sellAmount}
                onChange={(e) => setSellAmount(e.target.value)}
                placeholder="0.0"
                className="mt-2 w-full bg-transparent text-2xl outline-none"
                min="0"
                step="0.001"
              />
            </div>

            {/* Arrow */}
            <div className="flex justify-center -my-3 z-10 relative">
              <div className="rounded-full bg-bg p-2 shadow-md border border-gray-100">
                <FiArrowDown size={18} />
              </div>
            </div>

            {/* Buy (Target Token) */}
            <div className="rounded-2xl bg-gray-100 p-4">
              <div className="flex justify-between items-center">
                <p className="text-sm text-gray-500">You receive</p>
                <div className="flex items-center gap-2 rounded-full bg-bg px-3 py-1 text-sm shadow-sm">
                  {buyToken.imageUrl && (
                    <img
                      src={buyToken.imageUrl}
                      alt={buyToken.symbol}
                      className="w-5 h-5 rounded-full"
                    />
                  )}
                  <span className="font-medium">{buyToken.symbol}</span>
                </div>
              </div>

              <input
                value={quoting ? "" : buyAmount}
                disabled
                placeholder="0.0"
                className="mt-2 w-full bg-transparent text-2xl outline-none text-gray-700"
              />
              {quoting && (
                <p className="mt-1 text-xs text-gray-400">Fetching best price…</p>
              )}
            </div>

            {/* Success Message */}
            {txHash && (
              <div className="mt-4 p-3 rounded-xl bg-green-50 border border-green-200">
                <p className="text-sm text-green-700 font-medium">Swap successful!</p>
                <a
                  href={`https://basescan.org/tx/${txHash}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-green-600 underline"
                >
                  View on BaseScan
                </a>
              </div>
            )}

            {/* Error */}
            {error && <p className="mt-2 text-sm text-red-500 px-1">{error}</p>}

            {/* Action */}
            {!authenticated ? (
              <button
                onClick={login}
                className="mt-5 w-full rounded-2xl bg-primary py-3 text-bg font-medium hover:opacity-90 transition-opacity"
              >
                Connect Wallet
              </button>
            ) : buyAmount ? (
              <a
                href={`https://app.uniswap.org/swap?chain=base&inputCurrency=ETH&outputCurrency=${buyToken.address}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-5 w-full rounded-2xl bg-primary py-3 text-bg font-medium hover:opacity-90 transition-opacity block text-center"
              >
                Trade on Uniswap
              </a>
            ) : (
              <button
                disabled
                className="mt-5 w-full rounded-2xl bg-gray-300 py-3 text-gray-500 font-medium cursor-not-allowed"
              >
                Enter amount to get quote
              </button>
            )}

            {/* Network Notice */}
            <p className="mt-3 text-xs text-center text-gray-400">
              Quotes from Uniswap V4 on Base • Click to trade on Uniswap
            </p>
          </>
        )}
      </div>
    </div>
  );
}
