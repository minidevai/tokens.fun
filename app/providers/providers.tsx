"use client";

import React, { useEffect, useState } from "react";
import { PrivyProvider } from "@privy-io/react-auth";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TwitterLinker } from "./TwitterLinker";
import { useSessionTracking } from "@/hooks/useSessionTracking";

function SessionTracker() {
  useSessionTracking();
  return null;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());

  useEffect(() => {
    // After Privy OAuth redirects back to the app (usually to the root "/"),
    // restore the page the user was on before the OAuth flow started.
    const returnPath = localStorage.getItem("privy_oauth_return");
    if (returnPath && window.location.pathname !== returnPath) {
      localStorage.removeItem("privy_oauth_return");
      window.location.replace(returnPath);
    }
  }, []);

  useEffect(() => {
    console.log("Privy App ID:", process.env.NEXT_PUBLIC_PRIVY_APP_ID);
    console.log("Privy App ID exists:", !!process.env.NEXT_PUBLIC_PRIVY_APP_ID);
    const origConsoleError = console.error;

    console.error = (...args: any[]) => {
      let msg = "";
      try {
        const first = args[0];
        msg =
          typeof first === "string"
            ? first
            : first && typeof first.toString === "function"
              ? String(first)
              : "";
      } catch {
        // If we couldn't stringify the arg, fall through and forward (safer)
        try {
          origConsoleError.apply(console, args);
        } catch {
          // swallow
        }
        return;
      }

      // Suppress React list-key warning (as before)
      if (
        msg.includes('Each child in a list should have a unique "key" prop.')
      ) {
        return;
      }

      // SUPPRESS: Turbopack / source-map noisy messages
      if (
        msg.includes("Invalid source map") ||
        msg.includes("sourceMapURL could not be parsed") ||
        msg.includes("sourceMappingURL could not be parsed")
      ) {
        // Intentionally do NOT call origConsoleError to avoid re-triggering the parsing.
        // If you want a tiny dev marker, use console.debug (less likely to trigger stack parsing).
        try {
          // console.debug is optional — remove this line if you want complete silence.
          console.debug?.("[dev] suppressed invalid source map message");
        } catch {
          // swallow
        }
        return;
      }

      // For everything else, forward to the original console.error safely
      try {
        origConsoleError.apply(console, args);
      } catch (applyErr) {
        // If the original console.error itself throws, fallback to console.log
        try {
          console.log(
            "[dev] console.error forwarding failed:",
            applyErr,
            ...args,
          );
        } catch {
          // last resort: swallow
        }
      }
    };

    return () => {
      console.error = origConsoleError;
    };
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
    <React.Fragment key="privy-root">
      <QueryClientProvider client={queryClient}>
        <PrivyProvider
          appId={privyAppId}
          config={{
            appearance: {
              theme: "light",
            },
            loginMethods: ["wallet"],
            // Configure Base as the default network
            defaultChain: {
              id: 8453,
              name: "Base",
              network: "base",
              nativeCurrency: {
                name: "Ether",
                symbol: "ETH",
                decimals: 18,
              },
              rpcUrls: {
                default: {
                  http: ["https://mainnet.base.org"],
                },
                public: {
                  http: ["https://mainnet.base.org"],
                },
              },
              blockExplorers: {
                default: {
                  name: "BaseScan",
                  url: "https://basescan.org",
                },
              },
            },
            // Supported chains
            supportedChains: [
              {
                id: 8453,
                name: "Base",
                network: "base",
                nativeCurrency: {
                  name: "Ether",
                  symbol: "ETH",
                  decimals: 18,
                },
                rpcUrls: {
                  default: {
                    http: ["https://mainnet.base.org"],
                  },
                  public: {
                    http: ["https://mainnet.base.org"],
                  },
                },
                blockExplorers: {
                  default: {
                    name: "BaseScan",
                    url: "https://basescan.org",
                  },
                },
              },
            ],
          }}
        >
          <TwitterLinker />
          <SessionTracker />
          {children}
        </PrivyProvider>
      </QueryClientProvider>
    </React.Fragment>
  );
}
