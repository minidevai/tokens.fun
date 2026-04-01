import { PrivyClient } from "@privy-io/server-auth";

const privyClient = new PrivyClient(
  process.env.NEXT_PUBLIC_PRIVY_APP_ID!,
  process.env.PRIVY_APP_SECRET!,
);

export interface VerifiedPrivyUser {
  privyUserId: string;
  walletAddress: string | null;
  linkedTwitter?: { username: string; subject: string };
  linkedFarcaster?: { fid: number; username: string; displayName?: string };
}

/**
 * Verify a Privy JWT from the Authorization header.
 * Returns the authenticated user's identity including verified social accounts,
 * or null if authentication fails.
 */
export async function verifyPrivyToken(
  authHeader: string | null,
): Promise<VerifiedPrivyUser | null> {
  if (!authHeader?.startsWith("Bearer ")) return null;

  const token = authHeader.slice(7);
  try {
    const claims = await privyClient.verifyAuthToken(token);
    const user = await privyClient.getUser(claims.userId);

    const wallet = user.linkedAccounts.find(
      (a: any) => a.type === "wallet" && a.chainType === "ethereum",
    ) as any;

    const twitter = user.linkedAccounts.find(
      (a: any) => a.type === "twitter_oauth",
    ) as any;

    const farcaster = user.linkedAccounts.find(
      (a: any) => a.type === "farcaster",
    ) as any;

    return {
      privyUserId: user.id,
      walletAddress: wallet?.address?.toLowerCase() ?? null,
      linkedTwitter: twitter
        ? { username: twitter.username, subject: twitter.subject }
        : undefined,
      linkedFarcaster: farcaster
        ? { fid: farcaster.fid, username: farcaster.username, displayName: farcaster.displayName }
        : undefined,
    };
  } catch (err) {
    console.error("[verifyPrivyToken] Verification failed:", err);
    return null;
  }
}
