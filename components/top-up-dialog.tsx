"use client";
import { logger } from "../lib/logger";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "./ui/dialog";
import { Button } from "./ui/button";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import { useQueryClient } from "@tanstack/react-query";
import type { EarnKit, TopUpOption, UserBalance } from "@earnkit/earn";
import { useEffect, useState } from "react";
import { toast } from "react-hot-toast";
import {
  createWalletClient,
  createPublicClient,
  custom,
  keccak256,
  parseAbi,
  toBytes,
  encodeFunctionData,
  http,
} from "viem";
import { base } from "viem/chains";

// MINI token contract address on Base
const MINI_TOKEN_ADDRESS = "0x534b7aad1cdb6f02ec48cabe428f0d9131e40b07";

/**
 * Map a thrown error from the top-up flow (viem / wagmi / wallet provider)
 * into a short, actionable user-facing string. Never returns the raw
 * `error.message` — viem's messages embed Request Arguments, Contract Call
 * details, the docs link, and SDK version, all of which overflow a toast
 * and read like a stack trace to non-technical users.
 *
 * Order matters: more-specific patterns checked before generic ones.
 * Falls back to "Transaction failed — please try again" so the toast is
 * always a single short line. The full error is still logged via
 * `logger.error` for devtools debugging.
 */
function friendlyTopUpError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  const msg = raw.toLowerCase();

  if (
    msg.includes("user rejected") ||
    msg.includes("user denied") ||
    msg.includes("user cancel") ||
    msg.includes("rejected the request") ||
    msg.includes("rejected by user") ||
    /\brejected\b/.test(msg) // bare "rejected" — viem uses this for cancels
  ) {
    return "Transaction cancelled";
  }
  if (
    msg.includes("insufficient funds") ||
    msg.includes("insufficient balance") ||
    msg.includes("exceeds the balance")
  ) {
    return "Insufficient ETH balance — top up your wallet";
  }
  if (
    msg.includes("wrong network") ||
    msg.includes("chain mismatch") ||
    msg.includes("unsupported chain") ||
    msg.includes("chain id") && msg.includes("does not match")
  ) {
    return "Wrong network — switch to Base in your wallet";
  }
  if (
    msg.includes("connector") ||
    msg.includes("not connected") ||
    msg.includes("no provider") ||
    msg.includes("provider is not")
  ) {
    return "Wallet connection issue — reconnect and try again";
  }
  if (msg.includes("nonce")) {
    return "Pending transaction in your wallet — confirm or cancel it first";
  }
  if (
    msg.includes("gas") &&
    (msg.includes("estimate") ||
      msg.includes("required exceeds") ||
      msg.includes("intrinsic"))
  ) {
    return "Transaction would fail — try a different amount";
  }
  if (msg.includes("allowance") || msg.includes("approve")) {
    return "Token approval failed — please try again";
  }
  if (msg.includes("timeout")) {
    return "Transaction timed out — check your wallet for status";
  }
  return "Transaction failed — please try again";
}

// Public client for waiting for transaction confirmations and reading contract state
const publicClient = createPublicClient({
  chain: base,
  transport: http(),
});

interface TokenPaymentOption extends TopUpOption {
  amountInToken: string;
  amountInTokenHumanReadable?: string;
}

interface PaymentMethod {
  type: "eth" | "token";
  token?: {
    symbol: string;
    address: string;
  };
  options: (TopUpOption | TokenPaymentOption)[];
}

interface EscrowContract {
  address: string;
  depositFunction: {
    name: string;
    signature: string;
    agentIdParam: string;
  };
  depositTokenFunction?: {
    name: string;
    signature: string;
    agentIdParam: string;
  };
  network: {
    chainId: number;
    name: string;
    rpcUrl: string;
  };
}

interface TopUpDialogProps {
  activeAgent: EarnKit;
  feeModelType: "free-tier" | "credit-based";
  onSuccess: (newBalance: UserBalance) => void;
  children: React.ReactNode;
}

type PaymentType = "eth" | "mini";

export default function TopUpDialog({
  activeAgent,
  feeModelType,
  onSuccess,
  children,
}: TopUpDialogProps) {
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[] | null>(
    null,
  );
  const [escrowContract, setEscrowContract] = useState<EscrowContract | null>(
    null,
  );
  const [loading, setLoading] = useState<boolean>(false);
  const [open, setOpen] = useState<boolean>(false);
  const [processingOption, setProcessingOption] = useState<string | null>(null);
  const [selectedPayment, setSelectedPayment] = useState<PaymentType>("eth");

  const { ready, authenticated } = usePrivy();
  const { wallets } = useWallets();
  const queryClient = useQueryClient();
  const walletAddress = wallets[0]?.address;

  // Get the selected payment method
  const getSelectedMethod = (): PaymentMethod | null => {
    if (!paymentMethods) return null;
    if (selectedPayment === "eth") {
      return paymentMethods.find((m) => m.type === "eth") || null;
    }
    return (
      paymentMethods.find(
        (m) => m.type === "token" && m.token?.symbol === "MINIDEV",
      ) || null
    );
  };

  const selectedMethod = getSelectedMethod();

  // Data Fetching - fetch top-up details when dialog opens
  useEffect(() => {
    if (open && !paymentMethods) {
      const fetchTopUpDetails = async () => {
        setLoading(true);
        try {
          const response = (await activeAgent.getTopUpDetails()) as {
            paymentMethods?: PaymentMethod[];
            escrowContract?: EscrowContract;
          };
          logger.log(response, "api response top up details");

          setPaymentMethods(response.paymentMethods || []);
          setEscrowContract(response.escrowContract || null);
        } catch (error) {
          logger.error("Error fetching top-up details:", error);
          toast.error("Failed to load top-up options. Please try again.");
        } finally {
          setLoading(false);
        }
      };

      fetchTopUpDetails();
    }
  }, [open, activeAgent, paymentMethods]);

  // Helper to approve token spending
  const approveToken = async (
    tokenAddress: string,
    spender: string,
    amount: string,
    eip1193: Awaited<ReturnType<(typeof wallets)[0]["getEthereumProvider"]>>,
  ): Promise<string> => {
    const abi = parseAbi([
      "function approve(address spender, uint256 amount) external returns (bool)",
    ]);

    const data = encodeFunctionData({
      abi,
      functionName: "approve",
      args: [spender as `0x${string}`, BigInt(amount)],
    });

    logger.log("🔄 Approving token:", { tokenAddress, spender, amount });

    const hash = (await eip1193.request({
      method: "eth_sendTransaction",
      params: [
        {
          from: walletAddress as `0x${string}`,
          to: tokenAddress as `0x${string}`,
          data,
        },
      ],
    })) as string;

    return hash;
  };

  // Core Logic - handle ETH top-up transaction
  const handleEthTopUp = async (option: TopUpOption) => {
    if (!ready || !authenticated) {
      toast.error("Please connect your wallet first");
      return;
    }

    if (!wallets[0]?.address) {
      toast.error("No wallet connected");
      return;
    }

    if (!escrowContract) {
      toast.error("Escrow contract not loaded");
      return;
    }

    const wallet = wallets[0];
    let txToast: string | undefined;

    try {
      txToast = toast.loading("Preparing ETH transaction...");

      // Switch to Base network
      await wallet.switchChain(base.id);

      // Get Ethereum provider
      const eip1193 = await wallet.getEthereumProvider();

      // Create wallet client
      const walletClient = createWalletClient({
        chain: base,
        transport: custom(eip1193),
        account: wallet.address as `0x${string}`,
      });

      // Parse ABI for deposit function
      const abi = parseAbi([
        "function deposit(bytes32 agentId) external payable",
      ]);

      toast.loading("Sending ETH transaction...", { id: txToast });

      const agentId = keccak256(
        toBytes(escrowContract.depositFunction.agentIdParam),
      );

      // Call the deposit function with agentId
      const hash = await walletClient.writeContract({
        address: escrowContract.address as `0x${string}`,
        abi,
        functionName: "deposit",
        args: [agentId],
        value: BigInt(option.value),
      });

      return { hash, txToast };
    } catch (error) {
      if (txToast) toast.dismiss(txToast);
      throw error;
    }
  };

  // Core Logic - handle MINI token top-up transaction
  const handleMiniTopUp = async (option: TokenPaymentOption) => {
    if (!ready || !authenticated) {
      toast.error("Please connect your wallet first");
      return;
    }

    if (!wallets[0]?.address) {
      toast.error("No wallet connected");
      return;
    }

    if (!escrowContract) {
      toast.error("Escrow contract not loaded");
      return;
    }

    const wallet = wallets[0];
    let txToast: string | undefined;

    try {
      // Check MINI token balance first
      const balance = await publicClient.readContract({
        address: MINI_TOKEN_ADDRESS as `0x${string}`,
        abi: parseAbi(["function balanceOf(address) view returns (uint256)"]),
        functionName: "balanceOf",
        args: [walletAddress as `0x${string}`],
      });

      const requiredAmount = BigInt(option.amountInToken);
      if (balance < requiredAmount) {
        const balanceFormatted = (Number(balance) / 1e18).toLocaleString();
        const requiredFormatted = (
          Number(requiredAmount) / 1e18
        ).toLocaleString();
        toast.error(
          `Insufficient MINI balance. You have ${balanceFormatted} MINI but need ${requiredFormatted} MINI.`,
        );
        return;
      }
      logger.log("✅ MINI balance check passed:", {
        balance: balance.toString(),
        required: requiredAmount.toString(),
      });

      txToast = toast.loading("Step 1/2: Approving MINI tokens...");

      // Switch to Base network
      await wallet.switchChain(base.id);

      // Get Ethereum provider
      const eip1193 = await wallet.getEthereumProvider();

      // Step 1: Approve token
      const approveHash = await approveToken(
        MINI_TOKEN_ADDRESS,
        escrowContract.address,
        option.amountInToken,
        eip1193,
      );

      logger.log("✅ Approval tx sent:", approveHash);
      toast.loading("Waiting for approval confirmation...", { id: txToast });

      // Wait for approval transaction to be confirmed on-chain
      let approvalConfirmed = false;
      try {
        const receipt = await publicClient.waitForTransactionReceipt({
          hash: approveHash as `0x${string}`,
          confirmations: 1,
          timeout: 60_000, // 60 second timeout
        });

        if (receipt.status === "success") {
          logger.log("✅ Approval confirmed on-chain, status: success");
          approvalConfirmed = true;
        } else {
          logger.error("❌ Approval transaction failed on-chain");
          throw new Error("Approval transaction failed");
        }
      } catch (waitError) {
        logger.error("Error waiting for approval:", waitError);
        if (!approvalConfirmed) {
          // Fallback: wait longer and hope it confirms
          logger.log("Falling back to 15 second delay...");
          await new Promise((resolve) => setTimeout(resolve, 15000));
        }
      }

      // Verify allowance before deposit
      try {
        const allowance = await publicClient.readContract({
          address: MINI_TOKEN_ADDRESS as `0x${string}`,
          abi: parseAbi([
            "function allowance(address owner, address spender) view returns (uint256)",
          ]),
          functionName: "allowance",
          args: [
            walletAddress as `0x${string}`,
            escrowContract.address as `0x${string}`,
          ],
        });
        logger.log("📊 Current allowance:", allowance.toString());

        if (allowance < BigInt(option.amountInToken)) {
          logger.error("❌ Insufficient allowance:", {
            allowance: allowance.toString(),
            required: option.amountInToken,
          });
          throw new Error("Approval not yet reflected. Please try again.");
        }
      } catch (allowanceError) {
        logger.error("Error checking allowance:", allowanceError);
        // Continue anyway, let the contract handle it
      }

      // Step 2: Deposit token
      toast.loading("Step 2/2: Depositing MINI tokens...", { id: txToast });

      const agentId = keccak256(
        toBytes(escrowContract.depositFunction.agentIdParam),
      );

      // Verify agent is registered on the contract
      try {
        const developer = await publicClient.readContract({
          address: escrowContract.address as `0x${string}`,
          abi: parseAbi([
            "function developerOf(bytes32 agentId) view returns (address)",
          ]),
          functionName: "developerOf",
          args: [agentId as `0x${string}`],
        });
        logger.log("✅ Agent is registered, developer:", developer);
      } catch (agentError) {
        logger.error("❌ Agent not registered on contract:", agentError);
        logger.error("AgentId used:", agentId);
        logger.error(
          "AgentIdParam:",
          escrowContract.depositFunction.agentIdParam,
        );
        throw new Error(
          "Agent not registered on escrow contract. Contact support.",
        );
      }

      const depositAbi = parseAbi([
        "function depositToken(bytes32 agentId, address token, uint256 amount) external",
      ]);

      const data = encodeFunctionData({
        abi: depositAbi,
        functionName: "depositToken",
        args: [
          agentId as `0x${string}`,
          MINI_TOKEN_ADDRESS as `0x${string}`,
          BigInt(option.amountInToken),
        ],
      });

      logger.log("🔄 Preparing MINI deposit:", {
        to: escrowContract.address,
        agentId,
        agentIdParam: escrowContract.depositFunction.agentIdParam,
        token: MINI_TOKEN_ADDRESS,
        amount: option.amountInToken,
      });

      // Pre-flight: estimate gas to get better error messages
      let gasEstimate: bigint | undefined;
      try {
        gasEstimate = await publicClient.estimateContractGas({
          address: escrowContract.address as `0x${string}`,
          abi: depositAbi,
          functionName: "depositToken",
          args: [
            agentId as `0x${string}`,
            MINI_TOKEN_ADDRESS as `0x${string}`,
            BigInt(option.amountInToken),
          ],
          account: walletAddress as `0x${string}`,
        });
        logger.log("✅ Gas estimation successful:", gasEstimate.toString());
      } catch (gasError: unknown) {
        logger.error("❌ Gas estimation failed:", gasError);
        if (gasError instanceof Error) {
          logger.error("Error message:", gasError.message);
          if ("cause" in gasError) {
            logger.error("Error cause:", gasError.cause);
          }
        }
        throw new Error(
          `Transaction would fail: ${gasError instanceof Error ? gasError.message : "Unknown error"}`,
        );
      }

      const hash = (await eip1193.request({
        method: "eth_sendTransaction",
        params: [
          {
            from: walletAddress as `0x${string}`,
            to: escrowContract.address as `0x${string}`,
            data,
            gas: gasEstimate ? `0x${gasEstimate.toString(16)}` : undefined,
          },
        ],
      })) as string;

      return { hash, txToast };
    } catch (error) {
      if (txToast) toast.dismiss(txToast);
      throw error;
    }
  };

  // Main handler for top-up
  const handleTopUp = async (option: TopUpOption | TokenPaymentOption) => {
    if (!ready || !authenticated) {
      toast.error("Please connect your wallet first");
      return;
    }

    if (!walletAddress) {
      toast.error("No wallet connected");
      return;
    }

    if (!escrowContract) {
      toast.error("Escrow contract not loaded");
      return;
    }

    setProcessingOption(option.label);

    try {
      let result: { hash: string; txToast: string } | undefined;

      if (selectedPayment === "eth") {
        result = await handleEthTopUp(option as TopUpOption);
      } else {
        result = await handleMiniTopUp(option as TokenPaymentOption);
      }

      if (!result?.hash) {
        toast.error("Transaction was not completed");
        return;
      }

      const { hash, txToast } = result;
      const wallet = wallets[0];

      logger.log("Transaction hash:", hash);
      toast.success("Transaction sent! Processing...", { id: txToast });

      // Submit transaction to SDK
      const isToken = selectedPayment === "mini";
      const tokenOption = option as TokenPaymentOption;

      await activeAgent.submitTopUpTransaction({
        txHash: hash,
        walletAddress: wallet.address,
        amountInUSD: option.amountInUSD,
        amountInEth: isToken ? "0" : (option as TopUpOption).amountInEth,
        creditsToTopUp: option.creditsToTopUp,
        ...(isToken && {
          tokenAddress: MINI_TOKEN_ADDRESS,
          tokenSymbol: "MINIDEV",
          amountInToken: tokenOption.amountInToken,
        }),
      });
      logger.log("submitTopUpTransaction");

      // Get current balance for polling comparison
      const currentBalance = await activeAgent.getBalance({
        walletAddress: wallet.address,
      });
      logger.log(currentBalance, "currentBalance");

      // Poll for balance update
      activeAgent.pollForBalanceUpdate({
        walletAddress: wallet.address,
        initialBalance: currentBalance,
        onConfirmation: (newBalance: UserBalance) => {
          toast.success("Top-up successful! Balance updated.", { id: txToast });
          // Invalidate balance query to trigger refetch
          queryClient.invalidateQueries({ queryKey: ["balance"] });
          onSuccess(newBalance);
          setOpen(false);
        },
        onTimeout: () => {
          toast.error(
            "Transaction timeout. Please check your balance manually.",
            { id: txToast },
          );
        },
      });
    } catch (error: unknown) {
      // Always log the FULL error so we can debug from the console — but
      // never put viem's giant stack (request args, contract call, docs link,
      // version, etc.) in a user-facing toast. Categorize and show a short,
      // actionable message instead.
      logger.error("Top-up error:", error);
      toast.error(friendlyTopUpError(error));
    } finally {
      setProcessingOption(null);
    }
  };

  // Get display options based on selected payment method
  const getDisplayOptions = () => {
    if (!selectedMethod) return [];
    return selectedMethod.options || [];
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="max-w-md w-[calc(100vw-2rem)] max-h-[85vh] overflow-y-auto bg-white p-0 gap-0">
        {/* Header Section - Styled like API Key Modal */}
        <div className="bg-gray-50/80 px-6 py-4 border-b border-black-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-black/5 rounded-full flex items-center justify-center shrink-0">
              <svg
                className="w-5 h-5 text-black"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z"
                />
              </svg>
            </div>
            <DialogHeader className="text-left !mb-0">
              {feeModelType === "credit-based" ? (
                <>
                  <DialogTitle className="text-lg font-semibold text-black">
                    Buy Credits
                  </DialogTitle>
                  <DialogDescription className="text-[0.8rem] text-black/60">
                    Select payment method and package.
                  </DialogDescription>
                </>
              ) : (
                <>
                  <DialogTitle className="text-lg font-semibold text-black">
                    Add Funds
                  </DialogTitle>
                  <DialogDescription className="text-sm text-black-60">
                    Select an amount to add to your balance.
                  </DialogDescription>
                </>
              )}
            </DialogHeader>
          </div>
        </div>

        {/* Body Section */}
        <div className="px-6 justify-center pt-2 pb-5">
          {/* Discount Badge - only show for MINI */}
          {selectedPayment === "mini" &&
            paymentMethods &&
            paymentMethods.length > 0 && (
              //   <div className="mb-2 p-3">
              //     <p className="text-sm text-primary-hover font-medium text-center">
              //       50% discount when paying with MINI !
              //     </p>
              //   </div>
              <></>
            )}
          {/* Payment Method Selector */}
          {paymentMethods && paymentMethods.length > 0 && (
            <div className="flex gap-2 mb-4">
              <button
                onClick={() => setSelectedPayment("eth")}
                className={`flex-1 py-3 px-4 rounded-full font-semibold transition-all flex items-center gap-1.5
          min-h-[40px] border border-border justify-center ${
            selectedPayment === "eth"
              ? "bg-secondary"
              : "text-gray-500 bg-background hover:bg-gray-200 hover:opacity-80"
          }`}
              >
                <div className="flex items-center justify-center gap-2">
                  <img
                    src="https://res.cloudinary.com/dzr8cn56i/image/upload/v1764953338/ethereum-eth-logo_txcjrb.png"
                    alt="ETH"
                    className="w-5 h-5 rounded-full object-cover"
                  />
                  <span>ETH</span>
                </div>
              </button>
              <button
                onClick={() => setSelectedPayment("mini")}
                className={`flex-1 py-3 px-4 rounded-full font-medium transition-all flex items-center gap-1.5
          min-h-[40px] border border-border text-sm justify-center ${
            selectedPayment === "mini"
              ? "bg-secondary"
              : "text-gray-500 bg-background hover:bg-gray-200 hover:opacity-80"
          }`}
              >
                <div className="flex items-center justify-center gap-2">
                  <img
                    src="https://res.cloudinary.com/dzr8cn56i/image/upload/v1764841549/minidev-apps/ecgsobcs5a96lwq5tzby.jpg"
                    alt="MINI"
                    className="w-5 h-5 rounded-full object-cover"
                  />
                  <span>MINI</span>
                </div>
              </button>
            </div>
          )}

          <div className="space-y-3">
            {loading ? (
              <div className="text-center py-6">
                <div className="inline-flex items-center gap-2 text-sm text-black-60">
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-black-20 border-t-black-60"></div>
                  Loading options...
                </div>
              </div>
            ) : getDisplayOptions().length > 0 ? (
              <div className="space-y-2">
                {getDisplayOptions().map((option, index) => {
                  const isTokenOption = selectedPayment === "mini";
                  const tokenOpt = option as TokenPaymentOption;
                  const ethOpt = option as TopUpOption;

                  return (
                    <>
                      <div
                        key={`${option.label}-${index}`}
                        className="flex items-center justify-between p-4 border rounded-3xl bg-white transition-colors hover:border-black-20 hover:bg-gray-50/50"
                      >
                        <div className="flex flex-col">
                          <span className="font-medium text-black text-sm">
                            {option.label}
                          </span>
                          <span className="text-xs text-black-60 mt-0.5">
                            {isTokenOption
                              ? `≈ ${tokenOpt.amountInTokenHumanReadable || parseFloat(tokenOpt.amountInToken).toLocaleString()} MINI`
                              : `≈ ${ethOpt.amountInEth ? parseFloat(ethOpt.amountInEth).toFixed(5) : 0} ETH`}
                          </span>
                        </div>
                        <Button
                          onClick={() => handleTopUp(option)}
                          disabled={
                            processingOption === option.label || !walletAddress
                          }
                          className="shrink-0 px-6 py-3 text-sm font-semibold rounded-full bg-primary hover:bg-primary-hover text-secondary disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed transition-all shadow-sm"
                        >
                          {processingOption === option.label
                            ? "Processing..."
                            : "Buy"}
                        </Button>
                      </div>
                      <div>
                        {/* Token Info for MINI */}
                        {selectedPayment === "mini" &&
                          paymentMethods &&
                          paymentMethods.length > 0 && (
                            <div className="-mt-2 mb-4 p-3">
                              <p className="text-[0.8rem] text-black/60 font-medium flex justify-center gap-2">
                                MINI payments require 2 transactions: approve +
                                deposit
                              </p>
                            </div>
                          )}
                      </div>
                    </>
                  );
                })}
              </div>
            ) : (
              <div className="text-center py-6">
                <span className="text-sm text-black-60">
                  No top-up options available.
                </span>
              </div>
            )}

            {!walletAddress && (
              <div className="text-center py-3 text-sm text-amber-600 bg-amber-50 rounded-2xl border border-amber-100">
                Connect your wallet to top up.
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
