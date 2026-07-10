import { PrivyClient } from "@privy-io/server-auth";

const privyClient = new PrivyClient(
  process.env.NEXT_PUBLIC_PRIVY_APP_ID!,
  process.env.PRIVY_APP_SECRET!,
);

export interface VerifiedPrivyUser {
  privyUserId: string;
  /** Primary linked Ethereum wallet (first in linkedAccounts). Lowercased. */
  walletAddress: string | null;
  /** All Ethereum wallets cryptographically linked to this Privy user (SIWE-proven at link time). Lowercased. */
  linkedWalletAddresses: string[];
  linkedTwitter?: { username: string; subject: string };
  linkedFarcaster?: { fid: number; username: string; displayName?: string };
}

/**
 * Verify a Privy JWT from the Authorization header.
 * Returns the authenticated user's identity including verified social accounts,
 * or null if authentication fails.
 */
/**
 * Look up a user's verified social accounts by wallet address.
 * Uses Privy's server API — no JWT needed.
 */
export async function getVerifiedSocialsByWallet(
  walletAddress: string,
): Promise<{ twitter?: { username: string; subject: string }; farcaster?: { fid: number; username: string; displayName?: string } } | null> {
  try {
    const user = await privyClient.getUserByWalletAddress(walletAddress);
    if (!user) return null;

    const twitter = user.linkedAccounts.find(
      (a: any) => a.type === "twitter_oauth",
    ) as any;

    const farcaster = user.linkedAccounts.find(
      (a: any) => a.type === "farcaster",
    ) as any;

    return {
      twitter: twitter ? { username: twitter.username, subject: twitter.subject } : undefined,
      farcaster: farcaster ? { fid: farcaster.fid, username: farcaster.username, displayName: farcaster.displayName } : undefined,
    };
  } catch (err) {
    console.error("[getVerifiedSocialsByWallet] Failed:", err);
    return null;
  }
}

export async function verifyPrivyToken(
  authHeader: string | null,
): Promise<VerifiedPrivyUser | null> {
  if (!authHeader?.startsWith("Bearer ")) return null;

  const token = authHeader.slice(7);
  try {
    const claims = await privyClient.verifyAuthToken(token);
    const user = await privyClient.getUser(claims.userId);

    // Collect ALL Ethereum wallets linked to this Privy account.
    // Each one was SIWE-proven at link time, so all are equally trustworthy
    // as deployment signers — no reason to favor only the first.
    const linkedWalletAddresses: string[] = user.linkedAccounts
      .filter((a: any) => a.type === "wallet" && a.chainType === "ethereum" && typeof a.address === "string")
      .map((a: any) => (a.address as string).toLowerCase());

    const twitter = user.linkedAccounts.find(
      (a: any) => a.type === "twitter_oauth",
    ) as any;

    const farcaster = user.linkedAccounts.find(
      (a: any) => a.type === "farcaster",
    ) as any;

    return {
      privyUserId: user.id,
      walletAddress: linkedWalletAddresses[0] ?? null,
      linkedWalletAddresses,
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
