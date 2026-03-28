"use client";

import { useEffect } from "react";
import { usePrivy } from "@privy-io/react-auth";

export function TwitterLinker() {
  const { user } = usePrivy();

  useEffect(() => {
    const privyUserId = user?.id;
    const wallet = user?.wallet?.address;
    const twitterAccount = user?.linkedAccounts?.find((a) => a.type === "twitter_oauth");
    const twitterUserId = (twitterAccount as any)?.subject;
    const twitterUsername = (twitterAccount as any)?.username;

    if (!privyUserId || !wallet || !twitterUserId || !twitterUsername) return;

    fetch("/api/link-twitter", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        privyUserId,
        walletAddress: wallet,
        twitterHandle: twitterUsername,
        twitterUserId,
      }),
    }).catch(() => {});
  }, [user?.id, user?.wallet?.address, user?.linkedAccounts]);

  return null;
}
