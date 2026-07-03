"use client";

import { useEffect, useRef, useState } from "react";
import { Sparkles, Gift } from "lucide-react";
import { useEarnKit } from "@/hooks/useEarnKit";
import { Button } from "@/components/ui/button";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import { EarnKitApiError, type SplitsPaymentConfig, type TopUpOption } from "earnkit-sdk";
import { toast } from "react-hot-toast";
import { logger } from "@/lib/logger";
import { createPublicClient, parseAbi, encodeFunctionData, http } from "viem";
import { base } from "viem/chains";
import { createPaymentIntent, recordPayment } from "@/lib/payment-intents";

const MINI_TOKEN_ADDRESS = "0x534b7aad1cdb6f02ec48cabe428f0d9131e40b07";
const DIEM_TOKEN_ADDRESS = "0xf4d97f2da56e8c3098f3a8d538db630a2606a024";
const ETH_ICON_URL =
  "https://res.cloudinary.com/dzr8cn56i/image/upload/v1764953338/ethereum-eth-logo_txcjrb.png";
const MINI_ICON_URL =
  "https://res.cloudinary.com/dzr8cn56i/image/upload/v1764841549/minidev-apps/ecgsobcs5a96lwq5tzby.jpg";
const DIEM_ICON_URL =
  "https://assets.coingecko.com/coins/images/68436/standard/DIEM_SeaMid_-_200px.png?1755734213";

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
  token?: { symbol: string; address: string };
  options: (EthPaymentOption | TokenPaymentOption)[];
}

interface EscrowContract {
  address: string;
  depositFunction: { name: string; signature: string; agentIdParam: string };
  depositTokenFunction?: {
    name: string;
    signature: string;
    agentIdParam: string;
  };
  network: { chainId: number; name: string; rpcUrl: string };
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

function friendlyTopUpError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  const msg = raw.toLowerCase();
  if (/^insufficient\s+.+\s+balance\./i.test(raw))
    return raw;
  if (
    msg.includes("user rejected") ||
    msg.includes("user denied") ||
    msg.includes("user cancel") ||
    msg.includes("rejected the request") ||
    msg.includes("rejected by user") ||
    /\brejected\b/.test(msg)
  )
    return "Transaction cancelled";
  if (
    msg.includes("insufficient funds") ||
    msg.includes("insufficient balance") ||
    msg.includes("exceeds the balance")
  )
    return "Insufficient ETH balance — top up your wallet";
  if (
    msg.includes("wrong network") ||
    msg.includes("chain mismatch") ||
    msg.includes("unsupported chain") ||
    (msg.includes("chain id") && msg.includes("does not match"))
  )
    return "Wrong network — switch to Base in your wallet";
  if (
    msg.includes("connector") ||
    msg.includes("not connected") ||
    msg.includes("no provider") ||
    msg.includes("provider is not")
  )
    return "Wallet connection issue — reconnect and try again";
  if (msg.includes("nonce"))
    return "Pending transaction in your wallet — confirm or cancel it first";
  if (
    msg.includes("gas") &&
    (msg.includes("estimate") ||
      msg.includes("required exceeds") ||
      msg.includes("intrinsic"))
  )
    return "Transaction would fail — try a different amount";
  if (msg.includes("allowance") || msg.includes("approve"))
    return "Token approval failed — please try again";
  if (msg.includes("timeout"))
    return "Transaction timed out — check your wallet for status";
  return "Transaction failed — please try again";
}

export default function BalanceChip() {
  const {
    earnKit,
    walletAddress: earnKitAddress,
    balance,
    isBalanceLoading,
    refetchBalance,
  } = useEarnKit();
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[] | null>(
    null,
  );
  const [escrowContract, setEscrowContract] = useState<EscrowContract | null>(
    null,
  );
  const [splitsConfig, setSplitsConfig] = useState<SplitsPaymentConfig | null>(
    null,
  );
  const [loadingOptions, setLoadingOptions] = useState(false);
  const [processingOption, setProcessingOption] = useState<string | null>(null);
  const [selectedPayment, setSelectedPayment] = useState<PaymentType>("eth");
  const [redeemCode, setRedeemCode] = useState("");
  const [redeeming, setRedeeming] = useState(false);

  const { ready, authenticated } = usePrivy();
  const { wallets } = useWallets();
  // Single source of truth for the credits UI: the wallet resolved by
  // useEarnKit (the connected wallet). Display and top-up gating both key off
  // this so the chip and the dropdown can never disagree — on disconnect it
  // goes undefined and every branch falls back to the "Connect wallet" state.
  // The live connector object (`wallets[0]`) is still used directly for
  // signing, guarded so we never sign from a wallet that isn't connected.
  const walletAddress = earnKitAddress;

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && earnKit && walletAddress && !paymentMethods) {
      const fetchTopUpDetails = async () => {
        setLoadingOptions(true);
        try {
          const response = (await earnKit.getTopUpDetails()) as {
            paymentMethods?: PaymentMethod[];
            escrowContract?: EscrowContract;
            splitsConfig?: SplitsPaymentConfig;
          };
          setPaymentMethods(response.paymentMethods || []);
          setEscrowContract(response.escrowContract || null);
          setSplitsConfig(response.splitsConfig || null);
        } catch (error) {
          logger.error("Error fetching top-up details:", error);
          toast.error("Failed to load top-up options. Please try again.");
        } finally {
          setLoadingOptions(false);
        }
      };
      fetchTopUpDetails();
    }
  }, [isOpen, earnKit, walletAddress, paymentMethods]);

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

  const getSelectedMethod = (): PaymentMethod | null => {
    if (!paymentMethods) return null;
    if (selectedPayment === "eth")
      return paymentMethods.find((m) => m.type === "eth") || null;
    const expectedSymbol = TOKEN_INFO[selectedPayment].symbol;
    return (
      paymentMethods.find(
        (m) => m.type === "token" && m.token?.symbol === expectedSymbol,
      ) || null
    );
  };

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

  const signTokenTransfer = async (
    tokenAddress: string,
    label: string,
    atomicAmount: string,
    destination: string,
    txToast: string,
  ) => {
    const wallet = wallets[0];
    const bal = await publicClient.readContract({
      address: tokenAddress as `0x${string}`,
      abi: parseAbi(["function balanceOf(address) view returns (uint256)"]),
      functionName: "balanceOf",
      args: [wallet.address as `0x${string}`],
    });
    const requiredAmount = BigInt(atomicAmount);
    if (bal < requiredAmount) {
      const balFmt = (Number(bal) / 1e18).toLocaleString();
      const reqFmt = (Number(requiredAmount) / 1e18).toLocaleString();
      throw new Error(
        `Insufficient ${label} balance. You have ${balFmt} ${label} but need ${reqFmt} ${label}.`,
      );
    }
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
    const hash = (await eip1193.request({
      method: "eth_sendTransaction",
      params: [
        {
          from: wallet.address as `0x${string}`,
          to: tokenAddress as `0x${string}`,
          data,
        },
      ],
    })) as string;
    return hash;
  };

  const handleTopUp = async (
    option: EthPaymentOption | TokenPaymentOption,
  ) => {
    if (
      !ready ||
      !authenticated ||
      !walletAddress ||
      !escrowContract ||
      !earnKit
    )
      return;

    const wallet = wallets[0];
    // walletAddress may be known from the persisted session while the live
    // connector hasn't reattached yet. Signing needs the live wallet, so bail
    // with a clear prompt rather than throwing on an undefined connector.
    if (!wallet) {
      toast.error("Reconnect your wallet to top up");
      return;
    }

    setProcessingOption(option.label);
    const isToken = selectedPayment !== "eth";
    const tokenInfo = isToken ? TOKEN_INFO[selectedPayment] : null;

    // Splits-mode agents with a server-issued packageId use the new
    // payment-intents flow. Escrow-mode and hardcoded-fallback options
    // (no packageId) fall back to the legacy submit-after-sign flow.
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

        toast.loading(
          `Top-up sent — ${intent.creditsToTopUp} credits processing...`,
          { id: txToast },
        );

        await recordPayment({
          intentId: intent.id,
          txHash: hash,
          customerWalletAddress: wallet.address,
        });

        const currentBalance = await earnKit.getBalance({
          walletAddress: wallet.address,
        });
        earnKit.pollForBalanceUpdate({
          walletAddress: wallet.address,
          initialBalance: currentBalance,
          onConfirmation: () => {
            toast.success(
              `Top-up successful! +${intent.creditsToTopUp} credits`,
              { id: txToast },
            );
            refetchBalance();
            setIsOpen(false);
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
      const atomicAmount = isToken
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

      toast.success("Transaction sent! Processing...", { id: txToast });

      const tokenOption = option as TokenPaymentOption;
      await earnKit.submitTopUpTransaction({
        txHash: hash,
        walletAddress: wallet.address,
        amountInUSD: option.amountInUSD,
        amountInEth: isToken ? "0" : (option as TopUpOption).amountInEth,
        creditsToTopUp: option.creditsToTopUp,
        ...(tokenInfo && {
          tokenAddress: tokenInfo.address,
          tokenSymbol: tokenInfo.symbol,
          amountInToken: tokenOption.amountInToken,
        }),
      });
      const currentBalance = await earnKit.getBalance({
        walletAddress: wallet.address,
      });
      earnKit.pollForBalanceUpdate({
        walletAddress: wallet.address,
        initialBalance: currentBalance,
        onConfirmation: () => {
          toast.success("Top-up successful! Balance updated.", { id: txToast });
          refetchBalance();
          setIsOpen(false);
        },
        onTimeout: () => {
          toast.error(
            "Transaction timeout. Please check your balance manually.",
            { id: txToast },
          );
        },
      });
    } catch (error) {
      logger.error("Top-up error:", error);
      if (txToast) toast.dismiss(txToast);
      toast.error(friendlyTopUpError(error));
    } finally {
      setProcessingOption(null);
    }
  };

  const handleRedeem = async () => {
    if (!earnKit || !walletAddress) return;
    const code = redeemCode.trim().toUpperCase();
    if (!code) {
      toast.error("Enter a code");
      return;
    }
    setRedeeming(true);
    const redeemToast = toast.loading("Redeeming code...");
    try {
      const result = await earnKit.redeemGiftCode({ code, walletAddress });
      const newCredits = formatCredits(result.balance.credits);
      toast.success(
        `+${result.creditsAdded.toLocaleString()} credits added — balance: ${newCredits}`,
        { id: redeemToast },
      );
      setRedeemCode("");
      refetchBalance();
    } catch (error) {
      logger.error("Redeem gift code error:", error);
      const message =
        error instanceof EarnKitApiError
          ? extractApiErrorMessage(error) ?? error.message
          : error instanceof Error
            ? error.message
            : "Failed to redeem code";
      toast.error(message, { id: redeemToast });
    } finally {
      setRedeeming(false);
    }
  };

  const credits = earnKit && earnKitAddress ? (balance?.credits ?? "0") : "0";
  const display = isBalanceLoading ? "..." : credits;
  const compactDisplay = formatCredits(display);
  const selectedMethod = getSelectedMethod();
  const displayOptions = selectedMethod?.options || [];

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        className="px-3 md:px-5 py-2 md:py-2.5 min-h-[40px] md:min-h-[44px] bg-background border border-border rounded-full flex gap-1.5 md:gap-2 items-center justify-center text-sm md:text-base hover:border-border-hover cursor-pointer transition-colors active:scale-95"
      >
        <Sparkles
          className="h-4 w-4 shrink-0 text-foreground"
          strokeWidth={2.2}
        />
        <span className="font-medium">
          {earnKitAddress ? compactDisplay : "Connect wallet"}
        </span>
      </button>

      {isOpen && (
        <div
          className={`
            fixed left-1/2 -translate-x-1/2 top-[76px] lg:absolute lg:left-auto lg:right-0 lg:translate-x-0 lg:top-full lg:mt-3
            z-[100] w-[94vw] max-w-[420px] lg:w-[360px]
            rounded-[2rem] border border-border bg-background shadow-2xl overflow-hidden
            animate-in fade-in zoom-in-95 duration-150
          `}
        >
          <div className="px-4 py-5 border-b border-border bg-secondary/30">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-foreground text-background">
                <Sparkles className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-semibold text-foreground">Credits</p>
                <p className="text-xs text-foreground/60">
                  Top up with ETH, MINI, or DIEM
                </p>
              </div>
            </div>
          </div>

          <div className="p-4 space-y-4 max-h-[70vh] overflow-y-auto">
            <div className="rounded-[1.5rem] border border-border bg-secondary/40 px-5 py-4">
              <p className="text-[11px] uppercase tracking-[0.16em] text-foreground/50">
                Available
              </p>
              <p className="mt-1 text-2xl font-bold text-foreground">
                {earnKitAddress
                  ? `${compactDisplay} Credits`
                  : "Connect wallet"}
              </p>
            </div>

            {earnKit && walletAddress ? (
              <>
                {availablePaymentTabs.length > 0 && (
                  <div
                    className="relative grid gap-2 p-1.5 bg-secondary/20 rounded-full border border-border"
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
                        className={`relative z-10 py-2 px-4 rounded-full font-semibold transition-all duration-200 ease-out flex items-center justify-center gap-2 text-xs ${
                          selectedPayment === tab.type
                            ? "text-foreground scale-[1.01]"
                            : "text-foreground/50 hover:text-foreground hover:scale-[1.01]"
                        }`}
                      >
                        <img
                          src={tab.icon}
                          alt={tab.label}
                          className={`w-4 h-4 rounded-full transition-transform duration-200 ${
                            selectedPayment === tab.type ? "scale-100" : "scale-95"
                          }`}
                        />
                        {tab.label}
                      </button>
                    ))}
                  </div>
                )}

                <div className="space-y-2.5">
                  {loadingOptions ? (
                    <div className="flex items-center justify-center gap-2 py-10 text-sm text-foreground/60">
                      <div className="h-4 w-4 animate-spin rounded-full border-2 border-foreground/20 border-t-foreground/60" />
                      Loading options...
                    </div>
                  ) : displayOptions.length > 0 ? (
                    displayOptions.map((option, index) => {
                      const isTokenOption = selectedPayment !== "eth";
                      const tokenLabel = isTokenOption
                        ? TOKEN_INFO[selectedPayment].label
                        : "";
                      const tokenOpt = option as TokenPaymentOption;
                      const ethOpt = option as TopUpOption;
                      return (
                        <div
                          key={`${option.label}-${index}`}
                          className="flex items-center justify-between px-4 py-3.5 border border-border rounded-2xl bg-card hover:border-foreground/20 transition-colors"
                        >
                          <div className="flex flex-col">
                            <span className="font-semibold text-foreground text-sm">
                              {option.label}
                            </span>
                            <span className="text-[11px] text-foreground/50 mt-0.5">
                              {isTokenOption
                                ? `≈ ${tokenOpt.amountInTokenHumanReadable || parseFloat(tokenOpt.amountInToken).toLocaleString()} ${tokenLabel}`
                                : `≈ ${ethOpt.amountInEth ? parseFloat(ethOpt.amountInEth).toFixed(5) : 0} ETH`}
                            </span>
                          </div>
                          <Button
                            onClick={() => handleTopUp(option)}
                            disabled={!!processingOption}
                            size="sm"
                            className="h-8 px-5 rounded-full text-xs font-semibold"
                          >
                            {processingOption === option.label ? "..." : "Buy"}
                          </Button>
                        </div>
                      );
                    })
                  ) : paymentMethods !== null ? (
                    <p className="text-xs text-foreground/50 text-center py-6">
                      No options available
                    </p>
                  ) : null}
                </div>

                <div className="rounded-2xl border border-border bg-card px-4 py-3.5">
                  <div className="flex items-center gap-2 mb-2.5">
                    <Gift className="h-3.5 w-3.5 text-foreground/70" />
                    <p className="text-xs font-semibold text-foreground">
                      Have an invite code?
                    </p>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={redeemCode}
                      onChange={(e) =>
                        setRedeemCode(e.target.value.toUpperCase())
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !redeeming) {
                          e.preventDefault();
                          handleRedeem();
                        }
                      }}
                      placeholder="EK-XXXX-XXXX-XXXX"
                      maxLength={32}
                      disabled={redeeming}
                      spellCheck={false}
                      autoCapitalize="characters"
                      autoCorrect="off"
                      className="flex-1 min-w-0 h-9 px-3 rounded-full border border-border bg-background text-xs font-mono text-foreground placeholder:text-foreground/30 focus:outline-none focus:border-foreground/40 disabled:opacity-50"
                    />
                    <Button
                      onClick={handleRedeem}
                      disabled={redeeming || !redeemCode.trim()}
                      size="sm"
                      className="h-9 px-5 rounded-full text-xs font-semibold shrink-0"
                    >
                      {redeeming ? "Redeeming..." : "Redeem"}
                    </Button>
                  </div>
                </div>
              </>
            ) : (
              <div className="rounded-2xl border border-border bg-secondary/20 px-6 py-8 text-center">
                <p className="text-xs text-foreground/60 leading-relaxed">
                  Connect your wallet to view your balance and top up credits.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function formatCredits(value: string) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return value;
  return numeric.toLocaleString("en-US", {
    maximumFractionDigits: numeric % 1 === 0 ? 0 : 2,
  });
}

// EarnKitApiError.message is the HTTP status line; the actionable text
// lives in responseBody.error (or .message). Surface that to the toast.
function extractApiErrorMessage(error: EarnKitApiError): string | null {
  const body = error.responseBody;
  if (body && typeof body === "object") {
    const obj = body as Record<string, unknown>;
    if (typeof obj.error === "string") return obj.error;
    if (typeof obj.message === "string") return obj.message;
  }
  return null;
}
