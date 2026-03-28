"use client";

import { useEffect } from "react";
import { usePrivy } from "@privy-io/react-auth";

export function TwitterLinker() {
  const { user } = usePrivy();

  useEffect(() => {
    const wallet = user?.wallet?.address;
    const twitterAccount = user?.linkedAccounts?.find((a) => a.type === "twitter_oauth");
    const twitterUserId = (twitterAccount as any)?.subject;
    const twitterUsername = (twitterAccount as any)?.username;

    if (!wallet || !twitterUserId || !twitterUsername) return;

    fetch("/api/link-twitter", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        walletAddress: wallet,
        twitterHandle: twitterUsername,
        twitterUserId,
      }),
    }).catch(() => {});
  }, [user?.wallet?.address, user?.linkedAccounts]);

  return null;
}
