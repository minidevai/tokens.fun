"use client";

import { useEffect } from "react";
import { usePrivy } from "@privy-io/react-auth";

export function TwitterLinker() {
  const { user, getAccessToken } = usePrivy();

  useEffect(() => {
    const twitterAccount = user?.linkedAccounts?.find((a) => a.type === "twitter_oauth");
    if (!user?.id || !user?.wallet?.address || !twitterAccount) return;

    (async () => {
      const authToken = await getAccessToken();
      if (!authToken) return;

      fetch("/api/link-twitter", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({}), // Body is ignored — server reads from verified JWT
      }).catch(() => {});
    })();
  }, [user?.id, user?.wallet?.address, user?.linkedAccounts, getAccessToken]);

  return null;
}
