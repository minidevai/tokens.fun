"use client";

import React, { useEffect, useState } from "react";
import { PrivyProvider } from "@privy-io/react-auth";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "react-hot-toast";
import { TwitterLinker } from "./TwitterLinker";
import { SocialsButton } from "@/components/navbar/SocialsButton";
import { useSessionTracking } from "@/hooks/useSessionTracking";
import { ChainProvider } from "./ChainProvider";
import {
  CHAINS,
  SUPPORTED_VIEM_CHAINS,
  DEFAULT_CHAIN_ID,
} from "@/lib/chains/registry";

function SessionTracker() {
  useSessionTracking();
  return null;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());

  useEffect(() => {
    const returnPath = localStorage.getItem("privy_oauth_return");
    if (returnPath && window.location.pathname !== returnPath) {
      localStorage.removeItem("privy_oauth_return");
      window.location.replace(returnPath);
    }
  }, []);

  const privyAppId = process.env.NEXT_PUBLIC_PRIVY_APP_ID;

  if (!privyAppId) {
    console.error("NEXT_PUBLIC_PRIVY_APP_ID is not set!");
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-xl font-bold text-red-600 mb-4">
            Configuration Error
          </h2>
          <p className="text-gray-600">
            NEXT_PUBLIC_PRIVY_APP_ID environment variable is not set.
          </p>
          <p className="text-gray-500 text-sm mt-2">
            Please check your .env file and restart the server.
          </p>
        </div>
      </div>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <PrivyProvider
        appId={privyAppId}
        config={{
          appearance: {
            theme: "light",
          },
          loginMethods: ["wallet"],
          // Registry-driven: Base stays the default; every supported chain
          // (Robinhood, Arbitrum, …) is added so the wallet can switch to it for
          // launches/trades. Adding a chain to the registry is enough — no edit here.
          defaultChain: CHAINS[DEFAULT_CHAIN_ID].viemChain,
          supportedChains: SUPPORTED_VIEM_CHAINS,
        }}
      >
        <ChainProvider>
        <TwitterLinker />
        <SessionTracker />
        {/* Mounted globally so the X-bot's connect link opens the Socials modal
            on any route, including the site root. Accepts both `?modal=socials`
            and `#socials` (the bot uses the hash form so link unfurlers resolve
            the preview card to bare tokens.fun). Renders nothing until present. */}
        <SocialsButton />
        {children}
        </ChainProvider>
        {/* Toaster for react-hot-toast — used by TopUpDialog for tx feedback. */}
        <Toaster
          position="top-center"
          toastOptions={{
            style: {
              background: "var(--background)",
              color: "var(--foreground)",
              border: "1px solid var(--border)",
              borderRadius: "999px",
              fontSize: "14px",
            },
          }}
        />
      </PrivyProvider>
    </QueryClientProvider>
  );
}
