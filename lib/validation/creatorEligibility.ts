export interface SocialCheckResult {
  passed: boolean;
  reason?: string;
}

export interface EligibilityResult {
  eligible: boolean;
  checks: {
    twitter?: SocialCheckResult;
    farcaster?: SocialCheckResult;
    onchain?: SocialCheckResult;
  };
}

function getConfig() {
  return {
    minXAgeDays: parseFloat(process.env.MIN_X_ACCOUNT_AGE_DAYS ?? "7"),
    minXFollowers: parseInt(process.env.MIN_X_FOLLOWERS ?? "5", 10),
    minNeynarScore: parseFloat(process.env.MIN_NEYNAR_SCORE ?? "0.8"),
    minOnchainTx: parseInt(process.env.MIN_ONCHAIN_TX_COUNT ?? "3", 10),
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

async function checkOnchain(walletAddress: string): Promise<SocialCheckResult> {
  const apiKey = process.env.ALCHEMY_API_KEY;
  if (!apiKey) {
    console.warn("[eligibility] ALCHEMY_API_KEY not set, skipping onchain check");
    return { passed: true };
  }

  const { minOnchainTx } = getConfig();

  try {
    const res = await fetch(
      `https://base-mainnet.g.alchemy.com/v2/${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          method: "eth_getTransactionCount",
          params: [walletAddress, "latest"],
          id: 1,
        }),
        signal: AbortSignal.timeout(10_000),
      }
    );

    if (!res.ok) {
      console.warn(`[eligibility] Alchemy responded ${res.status}, skipping onchain check`);
      return { passed: true };
    }

    const data = await res.json();
    if (!data.result) {
      console.warn("[eligibility] Alchemy returned no result, skipping onchain check");
      return { passed: true };
    }

    const txCount = parseInt(data.result, 16);
    if (txCount < minOnchainTx) {
      return {
        passed: false,
        reason: `Wallet needs at least ${minOnchainTx} on-chain transactions on Base (yours has ${txCount})`,
      };
    }

    return { passed: true };
  } catch (e) {
    console.warn(`[eligibility] Alchemy check failed, skipping: ${(e as Error).message}`);
    return { passed: true };
  }
}

export async function checkCreatorEligibility(params: {
  twitter?: { subject: string };
  farcaster?: { fid: number };
  walletAddress?: string;
}): Promise<EligibilityResult> {
  const checks: EligibilityResult["checks"] = {};

  // Social checks run in parallel
  const [twitterResult, farcasterResult] = await Promise.all([
    params.twitter ? checkTwitter(params.twitter.subject) : undefined,
    params.farcaster ? checkFarcaster(params.farcaster.fid) : undefined,
  ]);

  if (twitterResult) checks.twitter = twitterResult;
  if (farcasterResult) checks.farcaster = farcasterResult;

  // Onchain check (separate — AND requirement, not OR with socials)
  if (params.walletAddress) {
    checks.onchain = await checkOnchain(params.walletAddress);
  }

  const socialChecks = [checks.twitter, checks.farcaster].filter(Boolean) as SocialCheckResult[];
  const socialEligible = socialChecks.length === 0 || socialChecks.some((c) => c.passed);
  const onchainEligible = checks.onchain ? checks.onchain.passed : true;
  const eligible = socialEligible && onchainEligible;

  return { eligible, checks };
}
