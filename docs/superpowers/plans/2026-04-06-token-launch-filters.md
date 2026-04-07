# Token Launch Filters Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Port all token content and creator eligibility filters from `tokens-fun-xbot` into the `tokens.fun` website — with inline client-side feedback as the user types, an early eligibility check when they connect their social, and a server-side hard gate before any deployment is saved.

**Architecture:** Static blocklists + a pure sync validator (`tokenContent.ts`) handle content checks and can run in both server and client components. An async service (`creatorEligibility.ts`) calls the Twitter API v2 and Neynar API for social eligibility and is server-only. A new `/api/check-eligibility` POST endpoint surfaces eligibility early in the create flow. `save-deployment/route.ts` runs both checks as a final hard gate (non-fatal on third-party API failure). `CreateSection.tsx` shows inline content errors as the user types and an eligibility badge after connecting a social.

**Tech Stack:** Next.js 14 App Router, TypeScript, Vitest, Twitter API v2 (Bearer Token), Neynar API v2

---

## File Map

| Action | Path | Responsibility |
|--------|------|----------------|
| Create | `lib/validation/reservedTickers.ts` | Static set of reserved crypto tickers |
| Create | `lib/validation/trademarkBlocklist.ts` | Static trademark/profanity/phrase lists |
| Create | `lib/validation/tokenContent.ts` | Pure sync validator — runs client & server |
| Create | `lib/validation/__tests__/tokenContent.test.ts` | Unit tests for content validator |
| Create | `lib/validation/creatorEligibility.ts` | Async Twitter + Neynar eligibility checks |
| Create | `lib/validation/__tests__/creatorEligibility.test.ts` | Unit tests for eligibility checker |
| Create | `app/api/check-eligibility/route.ts` | POST endpoint — checks eligibility early |
| Create | `app/api/check-eligibility/__tests__/route.test.ts` | Route-level tests |
| Modify | `app/api/save-deployment/route.ts` | Add eligibility + content hard gate |
| Modify | `components/CreateSection.tsx` | Inline content errors + eligibility badge UI |

**Env vars to add (with defaults):**
```env
MIN_X_ACCOUNT_AGE_DAYS=7
MIN_X_FOLLOWERS=5
MIN_NEYNAR_SCORE=0.8
NEYNAR_API_KEY=your_key_here
# TWITTER_BEARER_TOKEN already exists
```

---

## Task 1: Create Static Blocklists

**Files:**
- Create: `lib/validation/reservedTickers.ts`
- Create: `lib/validation/trademarkBlocklist.ts`

These are data files ported from `tokens-fun-xbot/src/config/`. No tests needed — they're static sets.

- [ ] **Step 1: Create `lib/validation/reservedTickers.ts`**

```ts
export const RESERVED_TICKERS = new Set<string>([
  // Major cryptocurrencies
  "ETH","BTC","USDC","USDT","SOL","BNB","BASE","WETH","DAI",
  "XRP","ADA","AVAX","MATIC","DOT","LINK","UNI","AAVE","CRV",
  "MKR","SNX","COMP","YFI","SUSHI","BAL","GRT","ENS","LDO",
  // L2s / newer chains
  "ARB","OP","BLUR","APE","IMX","SAND","MANA","AXS","GMT",
  // Collapsed / notable
  "FTT","FTM","NEAR","ALGO","ATOM","ICP","VET","THETA","EOS",
  "TRX","XLM","HBAR","EGLD","FLOW","KAVA","ONE","ZIL",
  // Fiat / stablecoin symbols
  "USD","EUR","GBP","JPY","CBDC",
  // tokens.fun native
  "TOKENS","TOKEN","COIN","MINI",
]);
```

- [ ] **Step 2: Create `lib/validation/trademarkBlocklist.ts`**

```ts
// Substring match against token name (case-insensitive)
export const TRADEMARK_NAME_TERMS: string[] = [
  "apple","nike","openai","anthropic","google","microsoft","amazon",
  "meta","tesla","twitter","facebook","instagram","tiktok","youtube",
  "netflix","spotify","coinbase","binance","opensea","uniswap",
  "chainlink","solana","ethereum","bitcoin","ripple","cardano",
  "samsung","sony","disney","nvidia","intel","oracle","salesforce",
  "paypal","stripe","robinhood","blackrock","vanguard","jpmorgan",
];

// Exact match against symbol (uppercase)
export const TRADEMARK_TICKER_TERMS: string[] = [
  "AAPL","GOOGL","GOOG","MSFT","AMZN","META","TSLA","NFLX",
  "NVDA","AMD","INTC","ORCL","IBM","UBER","LYFT","SNAP",
  "PYPL","JPM","BAC","GS","MS","WMT","DIS","SBUX",
];

// Substring match against token name (case-insensitive)
export const PROFANITY_TERMS: string[] = [
  // Add terms as needed — kept minimal to avoid false positives
];

// Substring match against description (case-insensitive)
export const FINANCIAL_RETURN_PHRASES: string[] = [
  "guaranteed return","guaranteed profit","safe investment",
  "risk-free","risk free","get rich","pump guaranteed",
  "moon guaranteed","100x guaranteed","no risk",
];

// Substring match against description (case-insensitive)
export const IMPERSONATION_PHRASES: string[] = [
  "official token of","approved by","partnership with",
  "endorsed by","affiliated with","sponsored by",
  "in partnership with","created by [brand]",
];

// Combined with any TRADEMARK_NAME_TERMS word in the name → impersonation signal
export const IMPERSONATION_TRIGGER_WORDS: string[] = [
  "official","real","verified","true","authentic","genuine","authorized",
];
```

- [ ] **Step 3: Commit**

```bash
cd "C:/2026 Projects/Minidev/tokens.fun"
git add lib/validation/reservedTickers.ts lib/validation/trademarkBlocklist.ts
git commit -m "feat: add token validation blocklists (ported from xbot)"
```

---

## Task 2: Token Content Validator

**Files:**
- Create: `lib/validation/tokenContent.ts`
- Create: `lib/validation/__tests__/tokenContent.test.ts`

Pure synchronous function — no async, no Node-only APIs. Safe to import in client components.

- [ ] **Step 1: Write the failing test**

Create `lib/validation/__tests__/tokenContent.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { validateTokenContent } from "@/lib/validation/tokenContent";

describe("validateTokenContent", () => {
  it("passes a valid token", () => {
    const result = validateTokenContent({ name: "Funky Token", symbol: "FUNK" });
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it("rejects a reserved ticker", () => {
    const result = validateTokenContent({ name: "Ethereum Clone", symbol: "ETH" });
    expect(result.valid).toBe(false);
    expect(result.errors).toContain("$ETH is a reserved ticker");
  });

  it("rejects a trademark ticker (AAPL)", () => {
    const result = validateTokenContent({ name: "Apple Token", symbol: "AAPL" });
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes("trademark-adjacent"))).toBe(true);
  });

  it("rejects a symbol shorter than 3 characters", () => {
    const result = validateTokenContent({ name: "My Token", symbol: "AB" });
    expect(result.valid).toBe(false);
    expect(result.errors).toContain("Token symbol must be 3–6 uppercase letters");
  });

  it("rejects a symbol longer than 6 characters", () => {
    const result = validateTokenContent({ name: "My Token", symbol: "TOOLONG" });
    expect(result.valid).toBe(false);
    expect(result.errors).toContain("Token symbol must be 3–6 uppercase letters");
  });

  it("rejects a name with a trademarked term", () => {
    const result = validateTokenContent({ name: "Nike Coin", symbol: "NKEC" });
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes('trademarked term ("nike")'))).toBe(true);
  });

  it("rejects a name that is too short", () => {
    const result = validateTokenContent({ name: "A", symbol: "FUNK" });
    expect(result.valid).toBe(false);
    expect(result.errors).toContain("Token name must be 2–40 characters");
  });

  it("rejects a name that is too long", () => {
    const result = validateTokenContent({ name: "A".repeat(41), symbol: "FUNK" });
    expect(result.valid).toBe(false);
    expect(result.errors).toContain("Token name must be 2–40 characters");
  });

  it("rejects a name containing a URL", () => {
    const result = validateTokenContent({ name: "https://scam.io Token", symbol: "SCAM" });
    expect(result.valid).toBe(false);
    expect(result.errors).toContain("Token name must not contain a URL");
  });

  it("rejects a name containing a contract address", () => {
    const result = validateTokenContent({ name: "0xabcdef1234567890abcdef1234567890abcdef12 token", symbol: "SCAM" });
    expect(result.valid).toBe(false);
    expect(result.errors).toContain("Token name must not contain a contract address");
  });

  it("rejects a description with a financial return phrase", () => {
    const result = validateTokenContent({
      name: "Legit Token",
      symbol: "LEGIT",
      description: "guaranteed return on your investment",
    });
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes("financial language"))).toBe(true);
  });

  it("rejects a description with an impersonation phrase", () => {
    const result = validateTokenContent({
      name: "Legit Token",
      symbol: "LEGIT",
      description: "official token of Nike",
    });
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes("impersonation language"))).toBe(true);
  });

  it("rejects impersonation signal: trademark name + trigger word in same name", () => {
    const result = validateTokenContent({ name: "Official Apple Token", symbol: "APPL" });
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes("impersonation signal"))).toBe(true);
  });

  it("collects multiple errors", () => {
    const result = validateTokenContent({ name: "A", symbol: "ETH" });
    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(1);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd "C:/2026 Projects/Minidev/tokens.fun"
npx vitest run lib/validation/__tests__/tokenContent.test.ts
```

Expected: FAIL — `Cannot find module '@/lib/validation/tokenContent'`

- [ ] **Step 3: Write the implementation**

Create `lib/validation/tokenContent.ts`:

```ts
import { RESERVED_TICKERS } from "./reservedTickers";
import {
  TRADEMARK_NAME_TERMS,
  TRADEMARK_TICKER_TERMS,
  PROFANITY_TERMS,
  FINANCIAL_RETURN_PHRASES,
  IMPERSONATION_PHRASES,
  IMPERSONATION_TRIGGER_WORDS,
} from "./trademarkBlocklist";

export interface ContentValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateTokenContent(params: {
  name: string;
  symbol: string;
  description?: string;
}): ContentValidationResult {
  const errors: string[] = [];
  const sym = params.symbol.trim().toUpperCase();

  // ── Symbol checks ────────────────────────────────────────────────────────
  if (!sym) {
    errors.push("Token symbol is required");
  } else if (!/^[A-Z]{3,6}$/.test(sym)) {
    errors.push("Token symbol must be 3–6 uppercase letters");
  } else if (RESERVED_TICKERS.has(sym)) {
    errors.push(`$${sym} is a reserved ticker`);
  } else if (TRADEMARK_TICKER_TERMS.includes(sym)) {
    errors.push(`$${sym} is a trademark-adjacent ticker`);
  }

  // ── Name checks ──────────────────────────────────────────────────────────
  const nm = params.name.trim();
  if (!nm) {
    errors.push("Token name is required");
  } else {
    if (nm.length < 2 || nm.length > 40) {
      errors.push("Token name must be 2–40 characters");
    }
    if (/https?:\/\//i.test(nm)) {
      errors.push("Token name must not contain a URL");
    }
    if (/0x[a-fA-F0-9]{40}/.test(nm)) {
      errors.push("Token name must not contain a contract address");
    }

    const nmLower = nm.toLowerCase();
    const trademarkedName = TRADEMARK_NAME_TERMS.find((t) => nmLower.includes(t));
    if (trademarkedName) {
      errors.push(`Token name contains a trademarked term ("${trademarkedName}")`);
    }

    const profaneWord = PROFANITY_TERMS.find((t) => nmLower.includes(t));
    if (profaneWord) {
      errors.push("Token name contains disallowed language");
    }

    const hasTrademark = TRADEMARK_NAME_TERMS.some((t) => nmLower.includes(t));
    const hasTrigger = IMPERSONATION_TRIGGER_WORDS.some((t) => nmLower.includes(t));
    if (hasTrademark && hasTrigger) {
      errors.push("Token name contains an impersonation signal");
    }
  }

  // ── Description checks ───────────────────────────────────────────────────
  const desc = (params.description ?? "").trim();
  if (desc) {
    const descLower = desc.toLowerCase();

    const financialPhrase = FINANCIAL_RETURN_PHRASES.find((p) => descLower.includes(p));
    if (financialPhrase) {
      errors.push(`Description contains disallowed financial language ("${financialPhrase}")`);
    }

    const impersonationPhrase = IMPERSONATION_PHRASES.find((p) => descLower.includes(p));
    if (impersonationPhrase) {
      errors.push(`Description contains impersonation language ("${impersonationPhrase}")`);
    }
  }

  return { valid: errors.length === 0, errors };
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npx vitest run lib/validation/__tests__/tokenContent.test.ts
```

Expected: All tests PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/validation/tokenContent.ts lib/validation/__tests__/tokenContent.test.ts
git commit -m "feat: add pure token content validator with tests"
```

---

## Task 3: Creator Eligibility Checker

**Files:**
- Create: `lib/validation/creatorEligibility.ts`
- Create: `lib/validation/__tests__/creatorEligibility.test.ts`

Reads thresholds from env at call time (not module load) so tests can override via `process.env`. Non-fatal on API errors — logs a warning and passes, same pattern as xbot.

- [ ] **Step 1: Write the failing test**

Create `lib/validation/__tests__/creatorEligibility.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Must import after setting up fetch mock
let checkCreatorEligibility: typeof import("@/lib/validation/creatorEligibility").checkCreatorEligibility;

describe("checkCreatorEligibility", () => {
  beforeEach(async () => {
    vi.stubGlobal("fetch", vi.fn());
    vi.resetModules();
    process.env.TWITTER_BEARER_TOKEN = "test_bearer";
    process.env.NEYNAR_API_KEY = "test_neynar";
    process.env.MIN_X_ACCOUNT_AGE_DAYS = "7";
    process.env.MIN_X_FOLLOWERS = "5";
    process.env.MIN_NEYNAR_SCORE = "0.8";
    const mod = await import("@/lib/validation/creatorEligibility");
    checkCreatorEligibility = mod.checkCreatorEligibility;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("returns eligible=true with no checks when no socials provided", async () => {
    const result = await checkCreatorEligibility({});
    expect(result.eligible).toBe(true);
    expect(result.checks).toEqual({});
  });

  it("passes when Twitter account is old enough and has enough followers", async () => {
    const oldDate = new Date(Date.now() - 30 * 86_400_000).toISOString();
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        data: { created_at: oldDate, public_metrics: { followers_count: 100 } },
      }),
    } as any);

    const result = await checkCreatorEligibility({ twitter: { subject: "123456" } });
    expect(result.eligible).toBe(true);
    expect(result.checks.twitter?.passed).toBe(true);
    expect(result.checks.twitter?.reason).toBeUndefined();
  });

  it("fails when Twitter account is too young", async () => {
    const youngDate = new Date(Date.now() - 2 * 86_400_000).toISOString();
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        data: { created_at: youngDate, public_metrics: { followers_count: 100 } },
      }),
    } as any);

    const result = await checkCreatorEligibility({ twitter: { subject: "123456" } });
    expect(result.eligible).toBe(false);
    expect(result.checks.twitter?.passed).toBe(false);
    expect(result.checks.twitter?.reason).toMatch(/days old/);
  });

  it("fails when Twitter account has too few followers", async () => {
    const oldDate = new Date(Date.now() - 30 * 86_400_000).toISOString();
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        data: { created_at: oldDate, public_metrics: { followers_count: 2 } },
      }),
    } as any);

    const result = await checkCreatorEligibility({ twitter: { subject: "123456" } });
    expect(result.eligible).toBe(false);
    expect(result.checks.twitter?.passed).toBe(false);
    expect(result.checks.twitter?.reason).toMatch(/followers/);
  });

  it("passes (non-fatal) when Twitter API returns non-OK status", async () => {
    vi.mocked(fetch).mockResolvedValueOnce({ ok: false, status: 503 } as any);

    const result = await checkCreatorEligibility({ twitter: { subject: "123456" } });
    expect(result.eligible).toBe(true);
    expect(result.checks.twitter?.passed).toBe(true);
  });

  it("passes (non-fatal) when Twitter API throws", async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new Error("Network error"));

    const result = await checkCreatorEligibility({ twitter: { subject: "123456" } });
    expect(result.eligible).toBe(true);
    expect(result.checks.twitter?.passed).toBe(true);
  });

  it("passes when Farcaster score meets threshold", async () => {
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        users: [{ experimental: { neynar_user_score: 0.9 } }],
      }),
    } as any);

    const result = await checkCreatorEligibility({ farcaster: { fid: 999 } });
    expect(result.eligible).toBe(true);
    expect(result.checks.farcaster?.passed).toBe(true);
  });

  it("fails when Farcaster score is below threshold", async () => {
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        users: [{ experimental: { neynar_user_score: 0.3 } }],
      }),
    } as any);

    const result = await checkCreatorEligibility({ farcaster: { fid: 999 } });
    expect(result.eligible).toBe(false);
    expect(result.checks.farcaster?.passed).toBe(false);
    expect(result.checks.farcaster?.reason).toMatch(/score too low/);
  });

  it("is eligible if Twitter fails but Farcaster passes (OR logic)", async () => {
    const youngDate = new Date(Date.now() - 2 * 86_400_000).toISOString();
    vi.mocked(fetch)
      // First call: Twitter
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: { created_at: youngDate, public_metrics: { followers_count: 100 } },
        }),
      } as any)
      // Second call: Neynar
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          users: [{ experimental: { neynar_user_score: 0.9 } }],
        }),
      } as any);

    const result = await checkCreatorEligibility({
      twitter: { subject: "123456" },
      farcaster: { fid: 999 },
    });
    expect(result.eligible).toBe(true);
    expect(result.checks.twitter?.passed).toBe(false);
    expect(result.checks.farcaster?.passed).toBe(true);
  });

  it("is ineligible if both Twitter and Farcaster fail", async () => {
    const youngDate = new Date(Date.now() - 2 * 86_400_000).toISOString();
    vi.mocked(fetch)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: { created_at: youngDate, public_metrics: { followers_count: 100 } },
        }),
      } as any)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          users: [{ experimental: { neynar_user_score: 0.3 } }],
        }),
      } as any);

    const result = await checkCreatorEligibility({
      twitter: { subject: "123456" },
      farcaster: { fid: 999 },
    });
    expect(result.eligible).toBe(false);
    expect(result.checks.twitter?.passed).toBe(false);
    expect(result.checks.farcaster?.passed).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run lib/validation/__tests__/creatorEligibility.test.ts
```

Expected: FAIL — `Cannot find module '@/lib/validation/creatorEligibility'`

- [ ] **Step 3: Write the implementation**

Create `lib/validation/creatorEligibility.ts`:

```ts
export interface SocialCheckResult {
  passed: boolean;
  reason?: string;
}

export interface EligibilityResult {
  eligible: boolean;
  checks: {
    twitter?: SocialCheckResult;
    farcaster?: SocialCheckResult;
  };
}

function getConfig() {
  return {
    minXAgeDays: parseFloat(process.env.MIN_X_ACCOUNT_AGE_DAYS ?? "7"),
    minXFollowers: parseInt(process.env.MIN_X_FOLLOWERS ?? "5", 10),
    minNeynarScore: parseFloat(process.env.MIN_NEYNAR_SCORE ?? "0.8"),
  };
}

async function checkTwitter(twitterUserId: string): Promise<SocialCheckResult> {
  const bearerToken = process.env.TWITTER_BEARER_TOKEN;
  if (!bearerToken) {
    console.warn("[eligibility] TWITTER_BEARER_TOKEN not set, skipping Twitter check");
    return { passed: true };
  }

  const { minXAgeDays, minXFollowers } = getConfig();

  try {
    const res = await fetch(
      `https://api.twitter.com/2/users/${twitterUserId}?user.fields=created_at,public_metrics`,
      {
        headers: { Authorization: `Bearer ${bearerToken}` },
        signal: AbortSignal.timeout(10_000),
      }
    );

    if (!res.ok) {
      console.warn(`[eligibility] Twitter API responded ${res.status}, skipping check`);
      return { passed: true };
    }

    const data = await res.json();
    const user = data.data;
    if (!user) {
      console.warn("[eligibility] Twitter API returned no user data, skipping check");
      return { passed: true };
    }

    const ageDays = (Date.now() - new Date(user.created_at).getTime()) / 86_400_000;
    if (ageDays < minXAgeDays) {
      return {
        passed: false,
        reason: `X account must be at least ${minXAgeDays} days old (yours is ${Math.floor(ageDays)} days)`,
      };
    }

    const followers = user.public_metrics?.followers_count ?? 0;
    if (followers < minXFollowers) {
      return {
        passed: false,
        reason: `X account needs at least ${minXFollowers} followers (yours has ${followers})`,
      };
    }

    return { passed: true };
  } catch (e) {
    console.warn(`[eligibility] Twitter check failed, skipping: ${(e as Error).message}`);
    return { passed: true };
  }
}

async function checkFarcaster(fid: number): Promise<SocialCheckResult> {
  const apiKey = process.env.NEYNAR_API_KEY;
  if (!apiKey) {
    console.warn("[eligibility] NEYNAR_API_KEY not set, skipping Farcaster check");
    return { passed: true };
  }

  const { minNeynarScore } = getConfig();

  try {
    const res = await fetch(
      `https://api.neynar.com/v2/farcaster/user/bulk?fids=${fid}`,
      {
        headers: { "x-api-key": apiKey, Accept: "application/json" },
        signal: AbortSignal.timeout(10_000),
      }
    );

    if (!res.ok) {
      console.warn(`[eligibility] Neynar API responded ${res.status}, skipping check`);
      return { passed: true };
    }

    const data = await res.json();
    const user = data.users?.[0];
    if (!user) {
      console.warn("[eligibility] Neynar returned no user, skipping check");
      return { passed: true };
    }

    const score: number = user.experimental?.neynar_user_score ?? 0;
    if (score < minNeynarScore) {
      return {
        passed: false,
        reason: `Farcaster account score too low (${score.toFixed(2)} < ${minNeynarScore})`,
      };
    }

    return { passed: true };
  } catch (e) {
    console.warn(`[eligibility] Neynar check failed, skipping: ${(e as Error).message}`);
    return { passed: true };
  }
}

export async function checkCreatorEligibility(params: {
  twitter?: { subject: string };
  farcaster?: { fid: number };
}): Promise<EligibilityResult> {
  const checks: EligibilityResult["checks"] = {};

  if (params.twitter) {
    checks.twitter = await checkTwitter(params.twitter.subject);
  }

  if (params.farcaster) {
    checks.farcaster = await checkFarcaster(params.farcaster.fid);
  }

  // Eligible if no socials were checked, or at least one linked social passes
  const linkedSocials = Object.values(checks);
  const eligible = linkedSocials.length === 0 || linkedSocials.some((c) => c.passed);

  return { eligible, checks };
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npx vitest run lib/validation/__tests__/creatorEligibility.test.ts
```

Expected: All tests PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/validation/creatorEligibility.ts lib/validation/__tests__/creatorEligibility.test.ts
git commit -m "feat: add creator eligibility checker (Twitter age/followers + Neynar score)"
```

---

## Task 4: `/api/check-eligibility` Endpoint

**Files:**
- Create: `app/api/check-eligibility/route.ts`
- Create: `app/api/check-eligibility/__tests__/route.test.ts`

Thin route that verifies the Privy JWT and delegates to `checkCreatorEligibility`. No body parsing — social identities come from the verified JWT.

- [ ] **Step 1: Write the failing test**

Create `app/api/check-eligibility/__tests__/route.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";

const mockVerifyPrivyToken = vi.fn();
vi.mock("@/lib/auth/verifyPrivyToken", () => ({
  verifyPrivyToken: (...args: any[]) => mockVerifyPrivyToken(...args),
}));

const mockCheckEligibility = vi.fn();
vi.mock("@/lib/validation/creatorEligibility", () => ({
  checkCreatorEligibility: (...args: any[]) => mockCheckEligibility(...args),
}));

function makeRequest(authHeader?: string) {
  return new Request("http://localhost:3000/api/check-eligibility", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(authHeader ? { Authorization: authHeader } : {}),
    },
  });
}

describe("POST /api/check-eligibility", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when not authenticated", async () => {
    mockVerifyPrivyToken.mockResolvedValueOnce(null);
    const { POST } = await import("../route");
    const res = await POST(makeRequest() as any);
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toMatch(/authentication/i);
  });

  it("passes Twitter subject to eligibility checker", async () => {
    mockVerifyPrivyToken.mockResolvedValueOnce({
      privyUserId: "user1",
      walletAddress: "0x" + "a".repeat(40),
      linkedTwitter: { username: "testuser", subject: "tw_123" },
      linkedFarcaster: undefined,
    });
    mockCheckEligibility.mockResolvedValueOnce({
      eligible: true,
      checks: { twitter: { passed: true } },
    });

    const { POST } = await import("../route");
    const res = await POST(makeRequest("Bearer tok") as any);
    expect(res.status).toBe(200);
    expect(mockCheckEligibility).toHaveBeenCalledWith({
      twitter: { subject: "tw_123" },
      farcaster: undefined,
    });
    const body = await res.json();
    expect(body.eligible).toBe(true);
  });

  it("passes Farcaster fid to eligibility checker", async () => {
    mockVerifyPrivyToken.mockResolvedValueOnce({
      privyUserId: "user2",
      walletAddress: "0x" + "b".repeat(40),
      linkedTwitter: undefined,
      linkedFarcaster: { fid: 9999, username: "alice.fc" },
    });
    mockCheckEligibility.mockResolvedValueOnce({
      eligible: false,
      checks: { farcaster: { passed: false, reason: "score too low (0.3 < 0.8)" } },
    });

    const { POST } = await import("../route");
    const res = await POST(makeRequest("Bearer tok") as any);
    expect(res.status).toBe(200);
    expect(mockCheckEligibility).toHaveBeenCalledWith({
      twitter: undefined,
      farcaster: { fid: 9999 },
    });
    const body = await res.json();
    expect(body.eligible).toBe(false);
    expect(body.checks.farcaster.passed).toBe(false);
  });

  it("passes both socials when user has linked both", async () => {
    mockVerifyPrivyToken.mockResolvedValueOnce({
      privyUserId: "user3",
      walletAddress: "0x" + "c".repeat(40),
      linkedTwitter: { username: "both", subject: "tw_456" },
      linkedFarcaster: { fid: 1234, username: "both.fc" },
    });
    mockCheckEligibility.mockResolvedValueOnce({
      eligible: true,
      checks: {
        twitter: { passed: false, reason: "too young" },
        farcaster: { passed: true },
      },
    });

    const { POST } = await import("../route");
    const res = await POST(makeRequest("Bearer tok") as any);
    expect(mockCheckEligibility).toHaveBeenCalledWith({
      twitter: { subject: "tw_456" },
      farcaster: { fid: 1234 },
    });
    const body = await res.json();
    expect(body.eligible).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run "app/api/check-eligibility/__tests__/route.test.ts"
```

Expected: FAIL — `Cannot find module '../route'`

- [ ] **Step 3: Write the route implementation**

Create `app/api/check-eligibility/route.ts`:

```ts
import { NextRequest, NextResponse } from "next/server";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";
import { checkCreatorEligibility } from "@/lib/validation/creatorEligibility";

export async function POST(request: NextRequest) {
  const verifiedUser = await verifyPrivyToken(request.headers.get("authorization"));
  if (!verifiedUser) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const result = await checkCreatorEligibility({
    twitter: verifiedUser.linkedTwitter
      ? { subject: verifiedUser.linkedTwitter.subject }
      : undefined,
    farcaster: verifiedUser.linkedFarcaster
      ? { fid: verifiedUser.linkedFarcaster.fid }
      : undefined,
  });

  return NextResponse.json(result);
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npx vitest run "app/api/check-eligibility/__tests__/route.test.ts"
```

Expected: All tests PASS.

- [ ] **Step 5: Commit**

```bash
git add app/api/check-eligibility/route.ts "app/api/check-eligibility/__tests__/route.test.ts"
git commit -m "feat: add /api/check-eligibility endpoint"
```

---

## Task 5: Hard Gate in `save-deployment`

**Files:**
- Modify: `app/api/save-deployment/route.ts`
- Modify: `app/api/save-deployment/__tests__/route.test.ts`

Add eligibility check right after the existing social presence check (before body parsing), and content validation right after the required-fields check. Both fail with 4xx before any on-chain verification or DB writes happen.

- [ ] **Step 1: Add failing tests to the existing test file**

Open `app/api/save-deployment/__tests__/route.test.ts`. At the top of the file, add two new mocks alongside the existing ones:

```ts
const mockValidateTokenContent = vi.fn();
vi.mock("@/lib/validation/tokenContent", () => ({
  validateTokenContent: (...args: any[]) => mockValidateTokenContent(...args),
}));

const mockCheckEligibility = vi.fn();
vi.mock("@/lib/validation/creatorEligibility", () => ({
  checkCreatorEligibility: (...args: any[]) => mockCheckEligibility(...args),
}));
```

In `beforeEach`, add defaults so existing tests continue to pass:

```ts
// Inside the existing beforeEach block, add:
mockValidateTokenContent.mockReturnValue({ valid: true, errors: [] });
mockCheckEligibility.mockResolvedValue({ eligible: true, checks: {} });
```

Add these new test cases in the existing `describe` block:

```ts
it("returns 403 when creator eligibility fails", async () => {
  mockVerifyPrivyToken.mockResolvedValueOnce({
    privyUserId: "user1",
    walletAddress: "0x" + "c".repeat(40),
    linkedTwitter: { username: "young_user", subject: "tw_123" },
    linkedFarcaster: undefined,
  });
  mockCheckEligibility.mockResolvedValueOnce({
    eligible: false,
    checks: {
      twitter: { passed: false, reason: "X account must be at least 7 days old (yours is 2 days)" },
    },
  });
  mockVerifyOnChain.mockResolvedValueOnce(true);

  const { POST } = await import("../route");
  const res = await POST(makeRequest(validBody, "Bearer token") as any);
  expect(res.status).toBe(403);
  const body = await res.json();
  expect(body.error).toMatch(/eligibility/i);
  expect(body.details).toEqual(["twitter: X account must be at least 7 days old (yours is 2 days)"]);
});

it("returns 400 when token content validation fails", async () => {
  mockVerifyPrivyToken.mockResolvedValueOnce({
    privyUserId: "user1",
    walletAddress: "0x" + "c".repeat(40),
    linkedTwitter: { username: "gooduser", subject: "tw_999" },
    linkedFarcaster: undefined,
  });
  mockCheckEligibility.mockResolvedValueOnce({ eligible: true, checks: {} });
  mockValidateTokenContent.mockReturnValueOnce({
    valid: false,
    errors: ["$ETH is a reserved ticker"],
  });
  mockVerifyOnChain.mockResolvedValueOnce(true);

  const { POST } = await import("../route");
  const res = await POST(
    makeRequest({ ...validBody, symbol: "ETH" }, "Bearer token") as any
  );
  expect(res.status).toBe(400);
  const body = await res.json();
  expect(body.error).toMatch(/token validation/i);
  expect(body.details).toContain("$ETH is a reserved ticker");
});
```

- [ ] **Step 2: Run new tests to verify they fail**

```bash
npx vitest run "app/api/save-deployment/__tests__/route.test.ts"
```

Expected: The two new tests FAIL; existing tests still pass.

- [ ] **Step 3: Modify `app/api/save-deployment/route.ts`**

Add imports at the top of the file (after the existing imports):

```ts
import { validateTokenContent } from "@/lib/validation/tokenContent";
import { checkCreatorEligibility } from "@/lib/validation/creatorEligibility";
```

Find this block (the existing social presence check, around line 124):

```ts
    if (!hasVerifiedTwitter && !hasVerifiedFarcaster) {
      return NextResponse.json(
        { error: "A verified social account (Twitter or Farcaster) is required to launch a token. Please connect your account via Privy first." },
        { status: 403 },
      );
    }

    const body: SaveDeploymentRequest = await request.json();
```

Replace it with:

```ts
    if (!hasVerifiedTwitter && !hasVerifiedFarcaster) {
      return NextResponse.json(
        { error: "A verified social account (Twitter or Farcaster) is required to launch a token. Please connect your account via Privy first." },
        { status: 403 },
      );
    }

    // ── Creator eligibility check ─────────────────────────────────────────
    const eligibility = await checkCreatorEligibility({
      twitter: verifiedUser.linkedTwitter
        ? { subject: verifiedUser.linkedTwitter.subject }
        : undefined,
      farcaster: verifiedUser.linkedFarcaster
        ? { fid: verifiedUser.linkedFarcaster.fid }
        : undefined,
    });
    if (!eligibility.eligible) {
      const details = Object.entries(eligibility.checks)
        .filter(([, c]) => !c.passed && c.reason)
        .map(([platform, c]) => `${platform}: ${c.reason}`);
      return NextResponse.json(
        { error: "Creator eligibility check failed", details },
        { status: 403 }
      );
    }

    const body: SaveDeploymentRequest = await request.json();
```

Find this block (the existing required fields check, around line 165):

```ts
    if (!body.tokenAddress || !body.txHash || !body.name || !body.symbol || !body.userWalletAddress) {
```

Add after the closing brace of that if-block (after the `return NextResponse.json({ error: "Missing required fields" }, ...)` return):

```ts
    // ── Token content validation ──────────────────────────────────────────
    const contentResult = validateTokenContent({
      name: body.name,
      symbol: body.symbol,
      description: body.description ?? undefined,
    });
    if (!contentResult.valid) {
      return NextResponse.json(
        { error: "Token validation failed", details: contentResult.errors },
        { status: 400 }
      );
    }
```

- [ ] **Step 4: Run all tests to verify they pass**

```bash
npx vitest run "app/api/save-deployment/__tests__/route.test.ts"
```

Expected: All tests PASS (including the two new ones and all existing ones).

- [ ] **Step 5: Commit**

```bash
git add app/api/save-deployment/route.ts "app/api/save-deployment/__tests__/route.test.ts"
git commit -m "feat: add content validation and eligibility hard gate to save-deployment"
```

---

## Task 6: Inline Content Errors in `CreateSection.tsx`

**Files:**
- Modify: `components/CreateSection.tsx`

Add `useMemo`-derived content validation that runs as the user types. Show field-specific errors inline. Block the launch button when content errors exist on non-empty fields.

No automated tests for UI — manually verify in the browser.

- [ ] **Step 1: Add import for the validator**

In `components/CreateSection.tsx`, find the existing import block at the top. After the last import line, add:

```ts
import { validateTokenContent } from "@/lib/validation/tokenContent";
```

- [ ] **Step 2: Add content validation derived value**

Find this existing line (around line 156):

```ts
  const [tokenSymbol, setTokenSymbol] = useState("");
```

After the block of `useState` declarations (look for the last `useState` before the first `useEffect` or `useMemo`), add:

```ts
  // Derived content validation — runs on every render, no extra state needed
  const contentValidation = useMemo(
    () =>
      validateTokenContent({
        name: appName,
        symbol: tokenSymbol,
        description: appIdea,
      }),
    [appName, tokenSymbol, appIdea]
  );

  // Only show errors for fields the user has started filling in
  const symbolErrors = tokenSymbol
    ? contentValidation.errors.filter((e) => e.includes("symbol") || e.includes("ticker") || e.includes("$"))
    : [];
  const nameErrors = appName
    ? contentValidation.errors.filter((e) => e.includes("name") || e.includes("URL") || e.includes("address") || e.includes("trademarked") || e.includes("impersonation") || e.includes("language"))
    : [];
  const descriptionErrors = appIdea
    ? contentValidation.errors.filter((e) => e.includes("Description") || e.includes("financial") || e.includes("impersonation language"))
    : [];
```

- [ ] **Step 3: Show symbol errors inline**

In `CreateSection.tsx`, find the token symbol input field in the TOKEN section (search for `field-tokenSymbol` or `tokenSymbol` near an `<input>` element). Directly after the input element for the token symbol, add:

```tsx
{symbolErrors.length > 0 && (
  <ul className="mt-1 space-y-0.5">
    {symbolErrors.map((e) => (
      <li key={e} className="text-xs text-red-600 flex items-center gap-1">
        <span>⚠</span> {e}
      </li>
    ))}
  </ul>
)}
```

- [ ] **Step 4: Show name errors inline**

Find the app name input field (search for `field-appName` or `appName` near an `<input>`). Directly after that input element, add:

```tsx
{nameErrors.length > 0 && (
  <ul className="mt-1 space-y-0.5">
    {nameErrors.map((e) => (
      <li key={e} className="text-xs text-red-600 flex items-center gap-1">
        <span>⚠</span> {e}
      </li>
    ))}
  </ul>
)}
```

- [ ] **Step 5: Show description errors inline**

Find the app idea / description textarea (search for `appIdea` near a `<textarea>`). Directly after that element, add:

```tsx
{descriptionErrors.length > 0 && (
  <ul className="mt-1 space-y-0.5">
    {descriptionErrors.map((e) => (
      <li key={e} className="text-xs text-red-600 flex items-center gap-1">
        <span>⚠</span> {e}
      </li>
    ))}
  </ul>
)}
```

- [ ] **Step 6: Block launch button when content errors exist on filled fields**

Find the existing launch button disable condition. It will contain something like:

```ts
!appName || !tokenSymbol || !appIdea
```

Add an additional condition:

```ts
!appName || !tokenSymbol || !appIdea || (appName.length > 0 && tokenSymbol.length > 0 && !contentValidation.valid)
```

- [ ] **Step 7: Manual browser test**

Start the dev server: `npm run dev`

1. Go to `/create` → TOKEN section → type `ETH` in the symbol field → verify error: `$ETH is a reserved ticker`
2. Type `Nike Token` in the name field → verify error about trademarked term
3. Type a valid name and symbol → verify errors clear
4. Verify the Launch button is disabled when errors exist on filled fields

- [ ] **Step 8: Commit**

```bash
git add components/CreateSection.tsx
git commit -m "feat: add inline content validation errors to create form"
```

---

## Task 7: Eligibility Badge in `CreateSection.tsx`

**Files:**
- Modify: `components/CreateSection.tsx`

Call `/api/check-eligibility` when a social account is connected. Show an inline eligibility badge in the Socials section. The badge is advisory — the server hard gate is the real enforcement.

- [ ] **Step 1: Add eligibility state variables**

In `components/CreateSection.tsx`, after the existing `useState` declarations (before the `useMemo` block you added in Task 6), add:

```ts
  const [eligibilityStatus, setEligibilityStatus] = useState<{
    eligible: boolean;
    checks: {
      twitter?: { passed: boolean; reason?: string };
      farcaster?: { passed: boolean; reason?: string };
    };
  } | null>(null);
  const [eligibilityLoading, setEligibilityLoading] = useState(false);
```

- [ ] **Step 2: Add useEffect to call eligibility check when socials change**

Find the existing `useEffect` blocks (search for `useEffect`). After the last `useEffect` block, add:

```ts
  // Check creator eligibility when social accounts change
  useEffect(() => {
    const hasSocial = !!farcasterAccount || !!twitterAccount;
    if (!hasSocial) {
      setEligibilityStatus(null);
      return;
    }

    let cancelled = false;
    setEligibilityLoading(true);

    getAccessToken().then(async (token) => {
      try {
        const res = await fetch("/api/check-eligibility", {
          method: "POST",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!cancelled && res.ok) {
          setEligibilityStatus(await res.json());
        }
      } catch {
        // Non-fatal — eligibility badge is advisory only
      } finally {
        if (!cancelled) setEligibilityLoading(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [farcasterAccount, twitterAccount]);
```

- [ ] **Step 3: Show eligibility badge in the Socials section**

Find the area in the Socials section where the connected social account is displayed (search for `twitterAccount.username` or `farcasterAccount.username` in the JSX). After the social account display block (around line 1519), add:

```tsx
{/* Eligibility status badge */}
{eligibilityLoading && (
  <p className="mt-2 text-xs text-gray-400">Checking account eligibility…</p>
)}
{!eligibilityLoading && eligibilityStatus && (
  <div
    className={`mt-2 rounded-lg px-3 py-2 text-xs ${
      eligibilityStatus.eligible
        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
        : "bg-amber-50 text-amber-700 border border-amber-200"
    }`}
  >
    {eligibilityStatus.eligible ? (
      <span>✓ Account verified — you're eligible to launch</span>
    ) : (
      <div className="space-y-1">
        <p className="font-semibold">Account eligibility issue:</p>
        {Object.entries(eligibilityStatus.checks)
          .filter(([, c]) => !c.passed && c.reason)
          .map(([platform, c]) => (
            <p key={platform}>
              {platform === "twitter" ? "X" : "Farcaster"}: {c.reason}
            </p>
          ))}
        {(eligibilityStatus.checks.twitter && !eligibilityStatus.checks.farcaster) && (
          <p className="mt-1 opacity-75">Try connecting your Farcaster account instead.</p>
        )}
        {(eligibilityStatus.checks.farcaster && !eligibilityStatus.checks.twitter) && (
          <p className="mt-1 opacity-75">Try connecting your X account instead.</p>
        )}
      </div>
    )}
  </div>
)}
```

- [ ] **Step 4: Manual browser test**

1. Go to `/create` → Socials section → connect a Twitter account → verify the eligibility badge appears (loading → result)
2. If the account is young/low followers → verify amber warning with reason text
3. If the account is eligible → verify green "Account verified" badge
4. Connect Farcaster (if available) with a low Neynar score → verify amber warning
5. With both connected where one passes → verify green badge (OR logic)

- [ ] **Step 5: Commit**

```bash
git add components/CreateSection.tsx
git commit -m "feat: add creator eligibility badge in socials section of create form"
```

---

## Final Check

Run the full test suite to confirm nothing is broken:

```bash
cd "C:/2026 Projects/Minidev/tokens.fun"
npx vitest run
```

Expected: All tests pass.

---

## Self-Review Notes

- **Spec coverage:** All 7 filters covered (reserved tickers ✓, trademark names/tickers ✓, financial phrases ✓, impersonation ✓, X age ✓, X followers ✓, Neynar score ✓). OR eligibility logic ✓. Env-driven thresholds ✓. Non-fatal on API errors ✓.
- **No placeholders:** All steps include complete code.
- **Type consistency:** `EligibilityResult.checks` shape is identical in `creatorEligibility.ts`, `check-eligibility/route.ts`, and the `CreateSection.tsx` state type. `ContentValidationResult` used identically in validator and save-deployment.
- **MINI added to reserved tickers:** tokens.fun's own token symbol should be reserved — added `"MINI"` to the list (not in xbot since xbot doesn't know about this).
