"use client";

import { useEffect, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { useEarnKit } from "@/hooks/useEarnKit";
import { Button } from "@/components/ui/button";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import { useQueryClient } from "@tanstack/react-query";
import type { TopUpOption, UserBalance } from "@earnkit/earn";
import { toast } from "react-hot-toast";
import { logger } from "@/lib/logger";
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

const MINI_TOKEN_ADDRESS = "0x534b7aad1cdb6f02ec48cabe428f0d9131e40b07";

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
  token?: { symbol: string; address: string };
  options: (TopUpOption | TokenPaymentOption)[];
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

type PaymentType = "eth" | "mini";

function friendlyTopUpError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  const msg = raw.toLowerCase();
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
  const { earnKit, walletAddress: earnKitAddress, balance, isBalanceLoading, refetchBalance } =
    useEarnKit();
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Top-up state
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[] | null>(null);
  const [escrowContract, setEscrowContract] = useState<EscrowContract | null>(null);
  const [loadingOptions, setLoadingOptions] = useState(false);
  const [processingOption, setProcessingOption] = useState<string | null>(null);
  const [selectedPayment, setSelectedPayment] = useState<PaymentType>("eth");

  const { ready, authenticated } = usePrivy();
  const { wallets } = useWallets();
  const queryClient = useQueryClient();
  const walletAddress = wallets[0]?.address;

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen]);

  // Fetch top-up details when dropdown opens
  useEffect(() => {
    if (isOpen && earnKit && walletAddress && !paymentMethods) {
      const fetchTopUpDetails = async () => {
        setLoadingOptions(true);
        try {
          const response = (await earnKit.getTopUpDetails()) as {
            paymentMethods?: PaymentMethod[];
            escrowContract?: EscrowContract;
          };
          setPaymentMethods(response.paymentMethods || []);
          setEscrowContract(response.escrowContract || null);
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

  const getSelectedMethod = (): PaymentMethod | null => {
    if (!paymentMethods) return null;
    if (selectedPayment === "eth")
      return paymentMethods.find((m) => m.type === "eth") || null;
    return (
      paymentMethods.find(
        (m) => m.type === "token" && m.token?.symbol === "MINIDEV",
      ) || null
    );
  };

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
    const hash = (await eip1193.request({
      method: "eth_sendTransaction",
      params: [{ from: walletAddress as `0x${string}`, to: tokenAddress as `0x${string}`, data }],
    })) as string;
    return hash;
  };

  const handleEthTopUp = async (option: TopUpOption) => {
    if (!escrowContract) { toast.error("Escrow contract not loaded"); return; }
    const wallet = wallets[0];
    let txToast: string | undefined;
    try {
      txToast = toast.loading("Preparing ETH transaction...");
      await wallet.switchChain(base.id);
      const eip1193 = await wallet.getEthereumProvider();
      const walletClient = createWalletClient({
        chain: base,
        transport: custom(eip1193),
        account: wallet.address as `0x${string}`,
      });
      const abi = parseAbi(["function deposit(bytes32 agentId) external payable"]);
      toast.loading("Sending ETH transaction...", { id: txToast });
      const agentId = keccak256(toBytes(escrowContract.depositFunction.agentIdParam));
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

  const handleMiniTopUp = async (option: TokenPaymentOption) => {
    if (!escrowContract) { toast.error("Escrow contract not loaded"); return; }
    const wallet = wallets[0];
    let txToast: string | undefined;
    try {
      const bal = await publicClient.readContract({
        address: MINI_TOKEN_ADDRESS as `0x${string}`,
        abi: parseAbi(["function balanceOf(address) view returns (uint256)"]),
        functionName: "balanceOf",
        args: [walletAddress as `0x${string}`],
      });
      const requiredAmount = BigInt(option.amountInToken);
      if (bal < requiredAmount) {
        const balFmt = (Number(bal) / 1e18).toLocaleString();
        const reqFmt = (Number(requiredAmount) / 1e18).toLocaleString();
        toast.error(`Insufficient MINI balance. You have ${balFmt} MINI but need ${reqFmt} MINI.`);
        return;
      }
      txToast = toast.loading("Step 1/2: Approving MINI tokens...");
      await wallet.switchChain(base.id);
      const eip1193 = await wallet.getEthereumProvider();
      const approveHash = await approveToken(MINI_TOKEN_ADDRESS, escrowContract.address, option.amountInToken, eip1193);
      toast.loading("Waiting for approval confirmation...", { id: txToast });
      let approvalConfirmed = false;
      try {
        const receipt = await publicClient.waitForTransactionReceipt({
          hash: approveHash as `0x${string}`,
          confirmations: 1,
          timeout: 60_000,
        });
        if (receipt.status === "success") approvalConfirmed = true;
        else throw new Error("Approval transaction failed");
      } catch {
        if (!approvalConfirmed) await new Promise((r) => setTimeout(r, 15000));
      }
      try {
        const allowance = await publicClient.readContract({
          address: MINI_TOKEN_ADDRESS as `0x${string}`,
          abi: parseAbi(["function allowance(address owner, address spender) view returns (uint256)"]),
          functionName: "allowance",
          args: [walletAddress as `0x${string}`, escrowContract.address as `0x${string}`],
        });
        if (allowance < BigInt(option.amountInToken))
          throw new Error("Approval not yet reflected. Please try again.");
      } catch (allowanceError) {
        logger.error("Error checking allowance:", allowanceError);
      }
      toast.loading("Step 2/2: Depositing MINI tokens...", { id: txToast });
      const agentId = keccak256(toBytes(escrowContract.depositFunction.agentIdParam));
      try {
        const developer = await publicClient.readContract({
          address: escrowContract.address as `0x${string}`,
          abi: parseAbi(["function developerOf(bytes32 agentId) view returns (address)"]),
          functionName: "developerOf",
          args: [agentId as `0x${string}`],
        });
        logger.log("Agent registered, developer:", developer);
      } catch {
        throw new Error("Agent not registered on escrow contract. Contact support.");
      }
      const depositAbi = parseAbi([
        "function depositToken(bytes32 agentId, address token, uint256 amount) external",
      ]);
      const data = encodeFunctionData({
        abi: depositAbi,
        functionName: "depositToken",
        args: [agentId as `0x${string}`, MINI_TOKEN_ADDRESS as `0x${string}`, BigInt(option.amountInToken)],
      });
      let gasEstimate: bigint | undefined;
      try {
        gasEstimate = await publicClient.estimateContractGas({
          address: escrowContract.address as `0x${string}`,
          abi: depositAbi,
          functionName: "depositToken",
          args: [agentId as `0x${string}`, MINI_TOKEN_ADDRESS as `0x${string}`, BigInt(option.amountInToken)],
          account: walletAddress as `0x${string}`,
        });
      } catch (gasError) {
        throw new Error(`Transaction would fail: ${gasError instanceof Error ? gasError.message : "Unknown error"}`);
      }
      const hash = (await eip1193.request({
        method: "eth_sendTransaction",
        params: [{
          from: walletAddress as `0x${string}`,
          to: escrowContract.address as `0x${string}`,
          data,
          gas: gasEstimate ? `0x${gasEstimate.toString(16)}` : undefined,
        }],
      })) as string;
      return { hash, txToast };
    } catch (error) {
      if (txToast) toast.dismiss(txToast);
      throw error;
    }
  };

  const handleTopUp = async (option: TopUpOption | TokenPaymentOption) => {
    if (!ready || !authenticated) { toast.error("Please connect your wallet first"); return; }
    if (!walletAddress) { toast.error("No wallet connected"); return; }
    if (!escrowContract) { toast.error("Escrow contract not loaded"); return; }
    if (!earnKit) return;

    setProcessingOption(option.label);
    try {
      let result: { hash: string; txToast: string } | undefined;
      if (selectedPayment === "eth") {
        result = await handleEthTopUp(option as TopUpOption);
      } else {
        result = await handleMiniTopUp(option as TokenPaymentOption);
      }
      if (!result?.hash) { toast.error("Transaction was not completed"); return; }
      const { hash, txToast } = result;
      const wallet = wallets[0];
      toast.success("Transaction sent! Processing...", { id: txToast });
      const isToken = selectedPayment === "mini";
      const tokenOption = option as TokenPaymentOption;
      await earnKit.submitTopUpTransaction({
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
      const currentBalance = await earnKit.getBalance({ walletAddress: wallet.address });
      earnKit.pollForBalanceUpdate({
        walletAddress: wallet.address,
        initialBalance: currentBalance,
        onConfirmation: (newBalance: UserBalance) => {
          toast.success("Top-up successful! Balance updated.", { id: txToast });
          queryClient.invalidateQueries({ queryKey: ["balance"] });
          refetchBalance();
          setIsOpen(false);
        },
        onTimeout: () => {
          toast.error("Transaction timeout. Please check your balance manually.", { id: txToast });
        },
      });
    } catch (error) {
      logger.error("Top-up error:", error);
      toast.error(friendlyTopUpError(error));
    } finally {
      setProcessingOption(null);
    }
  };

  const credits = earnKit && earnKitAddress ? balance?.credits ?? "0" : "0";
  const display = isBalanceLoading ? "..." : credits;
  const compactDisplay = formatCredits(display);
  const selectedMethod = getSelectedMethod();
  const displayOptions = selectedMethod?.options || [];

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        className="inline-flex h-[44px] items-center gap-2 rounded-full border border-border bg-background px-4 text-foreground transition-colors hover:border-border-hover cursor-pointer"
      >
        <span className="flex shrink-0 items-center justify-center text-foreground">
          <Sparkles className="h-4 w-4" strokeWidth={2.2} />
        </span>
        <span className="text-[18px] font-semibold leading-none tracking-[-0.02em] text-foreground">
          {earnKitAddress ? compactDisplay : "Credits"}
        </span>
      </button>

      {isOpen && (
        <div className="absolute right-0 top-full mt-2 w-[320px] rounded-[2rem] border border-border bg-background shadow-2xl overflow-hidden z-40">
          {/* Header */}
          <div className="px-4 py-4 border-b border-border bg-secondary/30">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-foreground text-background">
                <Sparkles className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-semibold text-foreground">Credits</p>
                <p className="text-xs text-foreground/60">Top up with ETH or MINI</p>
              </div>
            </div>
          </div>

          <div className="p-4 space-y-3">
            {/* Balance */}
            <div className="rounded-[1.5rem] border border-border bg-secondary/40 px-4 py-3">
              <p className="text-[11px] uppercase tracking-[0.16em] text-foreground/50">
                Available
              </p>
              <p className="mt-1 text-xl font-semibold text-foreground">
                {earnKitAddress ? `${compactDisplay} Credits` : "Connect wallet"}
              </p>
            </div>

            {earnKit && walletAddress ? (
              <>
                {/* Payment method tabs */}
                {paymentMethods && paymentMethods.length > 0 && (
                  <div className="flex gap-2">
                    <button
                      onClick={() => setSelectedPayment("eth")}
                      className={`flex-1 py-2.5 px-4 rounded-full font-semibold transition-all flex items-center justify-center gap-2 text-sm border border-border ${
                        selectedPayment === "eth"
                          ? "bg-secondary"
                          : "text-gray-500 bg-background hover:bg-gray-200 hover:opacity-80"
                      }`}
                    >
                      <img
                        src="https://res.cloudinary.com/dzr8cn56i/image/upload/v1764953338/ethereum-eth-logo_txcjrb.png"
                        alt="ETH"
                        className="w-4 h-4 rounded-full object-cover"
                      />
                      ETH
                    </button>
                    <button
                      onClick={() => setSelectedPayment("mini")}
                      className={`flex-1 py-2.5 px-4 rounded-full font-medium transition-all flex items-center justify-center gap-2 text-sm border border-border ${
                        selectedPayment === "mini"
                          ? "bg-secondary"
                          : "text-gray-500 bg-background hover:bg-gray-200 hover:opacity-80"
                      }`}
                    >
                      <img
                        src="https://res.cloudinary.com/dzr8cn56i/image/upload/v1764841549/minidev-apps/ecgsobcs5a96lwq5tzby.jpg"
                        alt="MINI"
                        className="w-4 h-4 rounded-full object-cover"
                      />
                      MINI
                    </button>
                  </div>
                )}

                {/* Options list */}
                {loadingOptions ? (
                  <div className="flex items-center justify-center gap-2 py-4 text-sm text-foreground/60">
                    <div className="h-4 w-4 animate-spin rounded-full border-2 border-foreground/20 border-t-foreground/60" />
                    Loading options...
                  </div>
                ) : displayOptions.length > 0 ? (
                  <div className="space-y-2">
                    {displayOptions.map((option, index) => {
                      const isTokenOption = selectedPayment === "mini";
                      const tokenOpt = option as TokenPaymentOption;
                      const ethOpt = option as TopUpOption;
                      return (
                        <div
                          key={`${option.label}-${index}`}
                          className="flex items-center justify-between px-4 py-3 border border-border rounded-2xl bg-white hover:border-foreground/20 hover:bg-gray-50/50 transition-colors"
                        >
                          <div className="flex flex-col">
                            <span className="font-medium text-foreground text-sm">
                              {option.label}
                            </span>
                            <span className="text-xs text-foreground/50 mt-0.5">
                              {isTokenOption
                                ? `≈ ${tokenOpt.amountInTokenHumanReadable || parseFloat(tokenOpt.amountInToken).toLocaleString()} MINI`
                                : `≈ ${ethOpt.amountInEth ? parseFloat(ethOpt.amountInEth).toFixed(5) : 0} ETH`}
                            </span>
                          </div>
                          <Button
                            onClick={() => handleTopUp(option)}
                            disabled={processingOption === option.label}
                            className="shrink-0 px-5 py-2 text-sm font-semibold rounded-full bg-foreground hover:opacity-90 text-background disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed transition-all"
                          >
                            {processingOption === option.label ? "Processing..." : "Buy"}
                          </Button>
                        </div>
                      );
                    })}
                    {selectedPayment === "mini" && (
                      <p className="text-[0.75rem] text-foreground/50 text-center pt-1">
                        MINI payments require 2 transactions: approve + deposit
                      </p>
                    )}
                  </div>
                ) : !loadingOptions && paymentMethods !== null ? (
                  <p className="text-sm text-foreground/60 text-center py-3">
                    No top-up options available.
                  </p>
                ) : null}
              </>
            ) : earnKit ? (
              <p className="rounded-[1.25rem] border border-border bg-secondary/30 px-4 py-3 text-sm text-foreground/70">
                Connect your wallet to view your balance and top up credits.
              </p>
            ) : (
              <p className="rounded-[1.25rem] border border-border bg-secondary/30 px-4 py-3 text-sm text-foreground/70">
                Credits are currently unavailable here, but the button stays in place in the navbar.
              </p>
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
