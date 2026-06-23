"use client";

import { IoIosWarning, IoMdClose } from "react-icons/io";
import { Dialog, DialogContent, DialogTrigger } from "../ui/dialog";
import { usePrivy } from "@privy-io/react-auth";
import { useState, useEffect, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import ConnectWalletButton from "../ConnectWallet";

function SocialsButtonInner() {
  const [open, onOpenChange] = useState(false);
  const searchParams = useSearchParams();
  const router = useRouter();


  const isSocialsDeepLink = () => {
    if (searchParams.get("modal") === "socials") return true;
    if (typeof window === "undefined") return false;
    const hash = window.location.hash.replace(/^#/, "");
    return hash === "socials" || hash === "modal=socials";
  };

  useEffect(() => {
    if (isSocialsDeepLink()) {
      onOpenChange(true);
    }
  }, []);

  const handleOpenChange = (value: boolean) => {
    onOpenChange(value);
    if (!value && isSocialsDeepLink()) {
      router.replace("/", { scroll: false });
    }
  };
  const {
    user,
    authenticated,
    linkFarcaster,
    linkTwitter,
    unlinkFarcaster,
    unlinkTwitter,
  } = usePrivy();

  const farcasterAccount = user?.linkedAccounts?.find(
    (account: any) => account.type === "farcaster",
  ) as
    | {
        type: string;
        username?: string;
        displayName?: string;
        pfp?: string;
        fid?: number;
      }
    | undefined;

  const twitterAccount = user?.linkedAccounts?.find(
    (account: any) => account.type === "twitter_oauth",
  ) as
    | { type: string; username?: string; name?: string; subject?: string }
    | undefined;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-3xl bg-background p-0 overflow-hidden rounded-[3rem] shadow-2xl flex flex-col max-h-[90vh]">
        <div className="bg-background/50 px-8 py-6 border-b border-border">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-foreground">Socials</h2>
            <IoMdClose
              className="h-5 w-5 cursor-pointer"
              onClick={() => handleOpenChange(false)}
            />
          </div>
        </div>

        <div className="p-8 overflow-y-auto scrollbar-hide flex-1 bg-background space-y-6">
          {!authenticated ? (
            <div className="w-full bg-background p-10 text-center">
              <div className="w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center mx-auto mb-6">
                <IoIosWarning className="w-8 h-8 text-primary" />
              </div>
              <h3 className="text-xl font-bold text-foreground mb-2">
                Wallet Required
              </h3>
              <p className="text-sm text-muted-foreground mb-8">
                Please connect your wallet to access the token creation suite.
              </p>
              <ConnectWalletButton variant="primary" />
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between p-3 bg-secondary rounded-3xl border border-border">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full flex items-center justify-center">
                    <img
                      src={"/images/farcaster.svg"}
                      className="rounded-full w-8 h-8"
                      alt="Farcaster"
                    />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-foreground">
                      Farcaster
                    </p>
                    <p className="text-xs text-muted-foreground/60">
                      {farcasterAccount
                        ? `@${farcasterAccount.username || farcasterAccount.displayName}`
                        : "Not connected"}
                    </p>
                  </div>
                </div>
                {farcasterAccount ? (
                  <button
                    onClick={() => unlinkFarcaster(farcasterAccount.fid!)}
                    className="px-4 py-2 text-red-400 text-xs font-bold rounded-full hover:bg-red-400/10 transition-colors"
                  >
                    Disconnect
                  </button>
                ) : (
                  <button
                    onClick={() => linkFarcaster()}
                    className="px-4 py-2 text-purple-600 text-xs font-bold rounded-full hover:bg-purple-600/10 transition-colors"
                  >
                    Connect
                  </button>
                )}
              </div>

              <div className="flex items-center justify-between p-3 bg-secondary rounded-3xl border border-border">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full flex items-center justify-center">
                    <svg
                      className="w-4 h-4 text-foreground"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                    >
                      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                    </svg>
                  </div>
                  <div>
                    <p className="text-sm font-medium text-foreground">X</p>
                    <p className="text-xs text-muted-foreground/60">
                      {twitterAccount
                        ? `@${twitterAccount.username}`
                        : "Not connected"}
                    </p>
                  </div>
                </div>
                {twitterAccount ? (
                  <button
                    onClick={() =>
                      twitterAccount.subject &&
                      unlinkTwitter(twitterAccount.subject)
                    }
                    className="px-4 py-2 text-red-400 text-xs font-bold rounded-full hover:bg-red-400/10 transition-colors"
                  >
                    Disconnect
                  </button>
                ) : (
                  <button
                    onClick={() => {
                      linkTwitter();
                    }}
                    className="px-4 py-2 text-foreground text-xs font-bold rounded-full hover:bg-black/10 transition-colors"
                  >
                    Connect
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function SocialsButton() {
  return (
    <Suspense>
      <SocialsButtonInner />
    </Suspense>
  );
}
