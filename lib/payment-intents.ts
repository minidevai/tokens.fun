/**
 * Direct client for EarnKit's payment-intents API.
 *
 * The earnkit-sdk does not yet expose these endpoints, so we call them with
 * fetch. Server issues the quote (amountAtomic) before the user signs, then
 * we record the txHash so the verifier worker can confirm on-chain.
 *
 * Only used for splits-mode agents — escrow-mode still uses the legacy
 * POST /api/top-up-details submit flow because the verifier worker only
 * handles splits-mode intents today.
 */

const DEFAULT_BASE_URL = "https://api.earnkit.com";

function getBaseUrl(): string {
  return process.env.NEXT_PUBLIC_EARNKIT_BASE_URL || DEFAULT_BASE_URL;
}

function getApiKey(): string {
  const key = process.env.NEXT_PUBLIC_EARNKIT_API_KEY;
  if (!key) throw new Error("NEXT_PUBLIC_EARNKIT_API_KEY is not set");
  return key;
}

export interface CreatePaymentIntentParams {
  agentId: string;
  packageId: string;
  /** "eth" for native ETH, or an ERC-20 address. */
  tokenAddress: string;
  customerWalletAddress: string;
  chainId: number;
}

export interface PaymentIntent {
  id: string;
  clientSecret?: string;
  /** Atomic units — wei for ETH, base units for ERC-20. Sign exactly this. */
  amountAtomic: string;
  creditsToTopUp: number;
  amountInUSD: string;
  status?: string;
}

export async function createPaymentIntent(
  params: CreatePaymentIntentParams,
): Promise<PaymentIntent> {
  const res = await fetch(`${getBaseUrl()}/api/payment-intents`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${getApiKey()}`,
    },
    body: JSON.stringify(params),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success || !json?.data) {
    const msg = json?.message || `HTTP ${res.status}`;
    throw new Error(`createPaymentIntent failed: ${msg}`);
  }
  return json.data as PaymentIntent;
}

export interface RecordPaymentParams {
  intentId: string;
  txHash: string;
  customerWalletAddress: string;
}

export async function recordPayment(
  params: RecordPaymentParams,
): Promise<unknown> {
  const { intentId, txHash, customerWalletAddress } = params;
  const res = await fetch(
    `${getBaseUrl()}/api/payment-intents/${intentId}/record-payment`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${getApiKey()}`,
      },
      body: JSON.stringify({ txHash, customerWalletAddress }),
    },
  );
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    const msg = json?.message || `HTTP ${res.status}`;
    throw new Error(`recordPayment failed: ${msg}`);
  }
  return json.data;
}
