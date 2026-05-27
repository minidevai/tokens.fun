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
import type {
  EarnKit,
  SplitsPaymentConfig,
  TopUpOption,
  UserBalance,
} from "earnkit-sdk";
import { useEffect, useState } from "react";
import { toast } from "react-hot-toast";
import {
  createPublicClient,
  parseAbi,
  encodeFunctionData,
  http,
} from "viem";
import { base } from "viem/chains";
import { createPaymentIntent, recordPayment } from "@/lib/payment-intents";

// MINI token contract address on Base
const MINI_TOKEN_ADDRESS = "0x534b7aad1cdb6f02ec48cabe428f0d9131e40b07";
// DIEM token contract address on Base
const DIEM_TOKEN_ADDRESS = "0xf4d97f2da56e8c3098f3a8d538db630a2606a024";
const ETH_ICON_URL =
  "https://res.cloudinary.com/dzr8cn56i/image/upload/v1764953338/ethereum-eth-logo_txcjrb.png";
const MINI_ICON_URL =
  "https://res.cloudinary.com/dzr8cn56i/image/upload/v1764841549/minidev-apps/ecgsobcs5a96lwq5tzby.jpg";
const DIEM_ICON_URL =
  "https://assets.coingecko.com/coins/images/68436/standard/DIEM_SeaMid_-_200px.png?1755734213";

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

  if (/^insufficient\s+.+\s+balance\./i.test(raw)) {
    return raw;
  }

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
  packageId?: string;
  amountInToken: string;
  amountInTokenHumanReadable?: string;
}

interface EthPaymentOption extends TopUpOption {
  packageId?: string;
}

interface PaymentMethod {
  type: "eth" | "token";
  token?: {
    symbol: string;
    address: string;
  };
  options: (EthPaymentOption | TokenPaymentOption)[];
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

type PaymentType = "eth" | "mini" | "diem";
type TokenPaymentType = Exclude<PaymentType, "eth">;

const TOKEN_INFO: Record<
  TokenPaymentType,
  { address: string; symbol: string; label: string; icon: string }
> = {
  mini: {
    address: MINI_TOKEN_ADDRESS,
    symbol: "MINIDEV",
    label: "MINI",
    icon: MINI_ICON_URL,
  },
  diem: {
    address: DIEM_TOKEN_ADDRESS,
    symbol: "DIEM",
    label: "DIEM",
    icon: DIEM_ICON_URL,
  },
};

const PAYMENT_TABS: { type: PaymentType; label: string; icon: string }[] = [
  { type: "eth", label: "ETH", icon: ETH_ICON_URL },
  { type: "mini", label: "MINI", icon: MINI_ICON_URL },
  { type: "diem", label: "DIEM", icon: DIEM_ICON_URL },
];

function hasPaymentMethod(
  methods: PaymentMethod[] | null,
  paymentType: PaymentType,
): boolean {
  if (!methods) return false;
  if (paymentType === "eth") {
    return methods.some((method) => method.type === "eth");
  }
  return methods.some(
    (method) =>
      method.type === "token" &&
      method.token?.symbol === TOKEN_INFO[paymentType].symbol,
  );
}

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
  const [splitsConfig, setSplitsConfig] = useState<SplitsPaymentConfig | null>(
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
    const expectedSymbol = TOKEN_INFO[selectedPayment].symbol;
    return (
      paymentMethods.find(
        (m) => m.type === "token" && m.token?.symbol === expectedSymbol,
      ) || null
    );
  };

  const selectedMethod = getSelectedMethod();
  const availablePaymentTabs = PAYMENT_TABS.filter(({ type }) =>
    hasPaymentMethod(paymentMethods, type),
  );
  const selectedPaymentTabIndex = Math.max(
    availablePaymentTabs.findIndex(({ type }) => type === selectedPayment),
    0,
  );
  const tabInsetRem = 0.375;
  const tabGapRem = 0.5;
  const selectedPaymentIndicatorWidth =
    availablePaymentTabs.length > 0
      ? `calc((100% - ${tabInsetRem * 2}rem - ${(availablePaymentTabs.length - 1) * tabGapRem}rem) / ${availablePaymentTabs.length})`
      : "0px";
  const selectedPaymentIndicatorLeft =
    availablePaymentTabs.length > 0
      ? `calc(${tabInsetRem}rem + ${selectedPaymentTabIndex} * (${selectedPaymentIndicatorWidth} + ${tabGapRem}rem))`
      : "0px";

  // Data Fetching - fetch top-up details when dialog opens
  useEffect(() => {
    if (open && !paymentMethods) {
      const fetchTopUpDetails = async () => {
        setLoading(true);
        try {
          const response = (await activeAgent.getTopUpDetails()) as {
            paymentMethods?: PaymentMethod[];
            escrowContract?: EscrowContract;
            splitsConfig?: SplitsPaymentConfig;
          };
          logger.log(response, "api response top up details");

          setPaymentMethods(response.paymentMethods || []);
          setEscrowContract(response.escrowContract || null);
          setSplitsConfig(response.splitsConfig || null);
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

  useEffect(() => {
    if (!paymentMethods?.length) return;
    if (hasPaymentMethod(paymentMethods, selectedPayment)) return;

    const fallbackPayment =
      availablePaymentTabs[0]?.type ||
      PAYMENT_TABS.find(({ type }) => hasPaymentMethod(paymentMethods, type))
        ?.type ||
      "eth";

    if (fallbackPayment !== selectedPayment) {
      setSelectedPayment(fallbackPayment);
    }
  }, [availablePaymentTabs, paymentMethods, selectedPayment]);

  // Core Logic - sign an ETH transfer for `atomicAmount` wei to `destination`.
  const signEthTransfer = async (
    atomicAmount: string,
    destination: string,
    txToast: string,
  ) => {
    const wallet = wallets[0];
    await wallet.switchChain(base.id);
    const eip1193 = await wallet.getEthereumProvider();
    toast.loading("Sending ETH transaction...", { id: txToast });
    const hash = (await eip1193.request({
      method: "eth_sendTransaction",
      params: [
        {
          from: wallet.address as `0x${string}`,
          to: destination as `0x${string}`,
          value: `0x${BigInt(atomicAmount).toString(16)}`,
        },
      ],
    })) as string;
    return hash;
  };

  // Core Logic - sign an ERC-20 transfer of `atomicAmount` to `destination`.
  const signTokenTransfer = async (
    tokenAddress: string,
    label: string,
    atomicAmount: string,
    destination: string,
    txToast: string,
  ) => {
    const wallet = wallets[0];

    const balance = await publicClient.readContract({
      address: tokenAddress as `0x${string}`,
      abi: parseAbi(["function balanceOf(address) view returns (uint256)"]),
      functionName: "balanceOf",
      args: [walletAddress as `0x${string}`],
    });
    const requiredAmount = BigInt(atomicAmount);
    if (balance < requiredAmount) {
      const balanceFormatted = (Number(balance) / 1e18).toLocaleString();
      const requiredFormatted = (
        Number(requiredAmount) / 1e18
      ).toLocaleString();
      throw new Error(
        `Insufficient ${label} balance. You have ${balanceFormatted} ${label} but need ${requiredFormatted} ${label}.`,
      );
    }
    logger.log(`✅ ${label} balance check passed:`, {
      balance: balance.toString(),
      required: requiredAmount.toString(),
    });

    await wallet.switchChain(base.id);
    const eip1193 = await wallet.getEthereumProvider();
    toast.loading(`Sending ${label} tokens...`, { id: txToast });

    const transferAbi = parseAbi([
      "function transfer(address to, uint256 amount) external returns (bool)",
    ]);
    const data = encodeFunctionData({
      abi: transferAbi,
      functionName: "transfer",
      args: [destination as `0x${string}`, requiredAmount],
    });

    logger.log(`🔄 ${label} transfer:`, {
      to: destination,
      amount: atomicAmount,
    });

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

  // Main handler for top-up
  const handleTopUp = async (option: EthPaymentOption | TokenPaymentOption) => {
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
    const isToken = selectedPayment !== "eth";
    const tokenInfo = isToken ? TOKEN_INFO[selectedPayment] : null;
    const wallet = wallets[0];

    // New payment-intents flow only runs for splits-mode agents with a
    // server-issued packageId. Anything else (escrow-mode, or legacy
    // hardcoded fallback options without a packageId) keeps the original
    // submit-after-sign flow so unconfigured agents still work.
    const useIntentsFlow = !!splitsConfig && !!option.packageId;

    let txToast: string | undefined;

    try {
      if (useIntentsFlow) {
        const agentId = process.env.NEXT_PUBLIC_EARNKIT_AGENT_ID;
        if (!agentId) throw new Error("NEXT_PUBLIC_EARNKIT_AGENT_ID is not set");

        txToast = toast.loading("Quoting price...");

        const intent = await createPaymentIntent({
          agentId,
          packageId: option.packageId!,
          tokenAddress: tokenInfo ? tokenInfo.address : "eth",
          customerWalletAddress: wallet.address,
          chainId: base.id,
        });
        logger.log("created payment intent", intent);

        const destination = splitsConfig!.paymentAddress;
        toast.loading(
          tokenInfo
            ? `Preparing ${tokenInfo.label} transaction...`
            : "Preparing ETH transaction...",
          { id: txToast },
        );

        const hash = tokenInfo
          ? await signTokenTransfer(
              tokenInfo.address,
              tokenInfo.label,
              intent.amountAtomic,
              destination,
              txToast,
            )
          : await signEthTransfer(intent.amountAtomic, destination, txToast);

        logger.log("Transaction hash:", hash);
        toast.loading(
          `Top-up sent — ${intent.creditsToTopUp} credits processing...`,
          { id: txToast },
        );

        await recordPayment({
          intentId: intent.id,
          txHash: hash,
          customerWalletAddress: wallet.address,
        });
        logger.log("recordPayment ok");

        const currentBalance = await activeAgent.getBalance({
          walletAddress: wallet.address,
        });
        activeAgent.pollForBalanceUpdate({
          walletAddress: wallet.address,
          initialBalance: currentBalance,
          onConfirmation: (newBalance: UserBalance) => {
            toast.success(
              `Top-up successful! +${intent.creditsToTopUp} credits`,
              { id: txToast },
            );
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
        return;
      }

      // Legacy flow — escrow-mode agents or hardcoded-fallback options.
      txToast = toast.loading(
        tokenInfo
          ? `Preparing ${tokenInfo.label} transaction...`
          : "Preparing ETH transaction...",
      );

      const destination = escrowContract.address;
      const atomicAmount = tokenInfo
        ? (option as TokenPaymentOption).amountInToken
        : (option as EthPaymentOption).value;

      const hash = tokenInfo
        ? await signTokenTransfer(
            tokenInfo.address,
            tokenInfo.label,
            atomicAmount,
            destination,
            txToast,
          )
        : await signEthTransfer(atomicAmount, destination, txToast);

      logger.log("Transaction hash:", hash);
      toast.success("Transaction sent! Processing...", { id: txToast });

      const tokenOption = option as TokenPaymentOption;
      await activeAgent.submitTopUpTransaction({
        txHash: hash,
        walletAddress: wallet.address,
        amountInUSD: option.amountInUSD,
        amountInEth: tokenInfo ? "0" : (option as TopUpOption).amountInEth,
        creditsToTopUp: option.creditsToTopUp,
        ...(tokenInfo && {
          tokenAddress: tokenInfo.address,
          tokenSymbol: tokenInfo.symbol,
          amountInToken: tokenOption.amountInToken,
        }),
      });
      logger.log("submitTopUpTransaction");

      const currentBalance = await activeAgent.getBalance({
        walletAddress: wallet.address,
      });
      activeAgent.pollForBalanceUpdate({
        walletAddress: wallet.address,
        initialBalance: currentBalance,
        onConfirmation: (newBalance: UserBalance) => {
          toast.success("Top-up successful! Balance updated.", { id: txToast });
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
      if (txToast) toast.dismiss(txToast);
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
          {/* Payment Method Selector */}
          {availablePaymentTabs.length > 0 && (
            <div
              className="relative grid gap-2 p-1.5 mb-4 bg-secondary/20 rounded-full border border-border"
              style={{
                gridTemplateColumns: `repeat(${availablePaymentTabs.length}, minmax(0, 1fr))`,
              }}
            >
              <div
                aria-hidden="true"
                className="absolute top-1.5 bottom-1.5 rounded-full bg-background border border-border shadow-sm transition-all duration-300 ease-out"
                style={{
                  left: selectedPaymentIndicatorLeft,
                  width: selectedPaymentIndicatorWidth,
                }}
              />
              {availablePaymentTabs.map((tab) => (
                <button
                  key={tab.type}
                  onClick={() => setSelectedPayment(tab.type)}
                  className={`relative z-10 min-h-[40px] py-2.5 px-4 rounded-full font-semibold transition-all duration-200 ease-out flex items-center gap-2 text-sm justify-center ${
            selectedPayment === tab.type
              ? "text-black scale-[1.01]"
              : "text-gray-500 hover:text-black hover:scale-[1.01]"
          }`}
                >
                  <img
                    src={tab.icon}
                    alt={tab.label}
                    className={`w-5 h-5 rounded-full object-cover transition-transform duration-200 ${
                      selectedPayment === tab.type ? "scale-100" : "scale-95"
                    }`}
                  />
                  <span>{tab.label}</span>
                </button>
              ))}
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
                  const isTokenOption = selectedPayment !== "eth";
                  const tokenLabel = isTokenOption
                    ? TOKEN_INFO[selectedPayment].label
                    : "";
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
                              ? `≈ ${tokenOpt.amountInTokenHumanReadable || parseFloat(tokenOpt.amountInToken).toLocaleString()} ${tokenLabel}`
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
                      <div />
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
