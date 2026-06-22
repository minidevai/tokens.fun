"use client";

import { useEffect, useRef } from "react";
import { usePrivy } from "@privy-io/react-auth";

export function TwitterLinker() {
  const { user, getAccessToken } = usePrivy();
  // Tracks the (wallet + X account) pair we've already synced this session so we
  // don't re-POST on every unrelated re-render. Only set on SUCCESS, so a failed
  // attempt is retried when deps change.
  const syncedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const twitterAccount = user?.linkedAccounts?.find(
      (a) => a.type === "twitter_oauth",
    ) as { type: string; username?: string; name?: string; subject?: string } | undefined;
    const wallet = user?.wallet?.address;
    if (!user?.id || !wallet || !twitterAccount) return;

    const subject = twitterAccount.subject ?? twitterAccount.username ?? "";
    const key = `${wallet}:${subject}`;
    if (syncedKeyRef.current === key) return;

    let cancelled = false;

    // Persist the X link to our DB. Retries a few times with backoff so a
    // transient network/auth blip doesn't leave a new account silently unlinked
    // (the X-bot would then keep replying "no linked wallet" forever).
    const sync = async (attempt = 1): Promise<void> => {
      try {
        const authToken = await getAccessToken();
        if (!authToken) throw new Error("no Privy access token");

        const res = await fetch("/api/link-twitter", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({}), // Body is ignored — server reads from verified JWT
        });
        if (!res.ok) throw new Error(`/api/link-twitter responded ${res.status}`);

        if (!cancelled) syncedKeyRef.current = key;
      } catch (err) {
        console.error(`[TwitterLinker] link attempt ${attempt} failed:`, err);
        if (!cancelled && attempt < 3) {
          setTimeout(() => {
            if (!cancelled) void sync(attempt + 1);
          }, attempt * 1500);
        }
      }
    };

    void sync();
    return () => {
      cancelled = true;
    };
  }, [user?.id, user?.wallet?.address, user?.linkedAccounts, getAccessToken]);

  return null;
}
