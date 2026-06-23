"use client";

import { useEffect, useRef } from "react";
import { usePrivy } from "@privy-io/react-auth";

export function TwitterLinker() {
  const { user, getAccessToken } = usePrivy();
  // Last (wallet + X account) pair we successfully synced to the server. Lets us
  // detect a link→unlink transition and skip redundant re-POSTs. Only set on a
  // successful link; cleared on a successful unlink.
  const syncedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const wallet = user?.wallet?.address;
    if (!user?.id || !wallet) return;

    const twitterAccount = user.linkedAccounts?.find(
      (a) => a.type === "twitter_oauth",
    ) as { type: string; username?: string; name?: string; subject?: string } | undefined;

    let cancelled = false;

    // Server reads the user's identity from the verified Privy JWT, not the body.
    const postWithAuth = async (path: string): Promise<void> => {
      const authToken = await getAccessToken();
      if (!authToken) throw new Error("no Privy access token");
      const res = await fetch(path, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({}),
      });
      if (!res.ok) throw new Error(`${path} responded ${res.status}`);
    };

    // Retry a few times with backoff so a transient network/auth blip doesn't
    // leave the DB out of sync with Privy (new account never linked, or a
    // disconnect never revoked → bot keeps launching on their behalf).
    const withRetry = (path: string, onSuccess: () => void) => {
      const attemptOnce = async (attempt = 1): Promise<void> => {
        try {
          await postWithAuth(path);
          if (!cancelled) onSuccess();
        } catch (err) {
          console.error(`[TwitterLinker] ${path} attempt ${attempt} failed:`, err);
          if (!cancelled && attempt < 3) {
            setTimeout(() => {
              if (!cancelled) void attemptOnce(attempt + 1);
            }, attempt * 1500);
          }
        }
      };
      void attemptOnce();
    };

    if (twitterAccount) {
      // LINK: persist the X link for this wallet + account pair.
      const subject = twitterAccount.subject ?? twitterAccount.username ?? "";
      const key = `${wallet}:${subject}`;
      if (syncedKeyRef.current === key) return;
      withRetry("/api/link-twitter", () => {
        syncedKeyRef.current = key;
      });
    } else if (syncedKeyRef.current) {
      // UNLINK: X was linked earlier this session and is now gone — revoke on the
      // server so the X-bot can no longer launch on this user's behalf.
      withRetry("/api/unlink-twitter", () => {
        syncedKeyRef.current = null;
      });
    }

    return () => {
      cancelled = true;
    };
  }, [user?.id, user?.wallet?.address, user?.linkedAccounts, getAccessToken]);

  return null;
}
