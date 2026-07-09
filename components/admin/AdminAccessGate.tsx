"use client";

/**
 * AdminAccessGate — client-side ownership gate for the admin pages.
 *
 * The admin routes render for anyone who knows the URL, but only the token's
 * creator wallet should see the admin dashboard. This wraps the admin content
 * and, when the connected wallet is NOT the owner, replaces the whole page body
 * with a single clean full-height panel (connect / wrong-wallet) instead of
 * showing the real admin UI behind a partial blurred overlay (which left the
 * page scrollable and leaked affordances like "Add app").
 *
 * `ownerAddress` is the authoritative creator wallet (originalAdmin ?? tokenAdmin)
 * passed from the server. Mutations are still re-verified server-side via
 * requireTokenCreator — this gate is purely for UX.
 */

import type { ReactNode } from "react";
import Link from "next/link";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import { LuWallet } from "react-icons/lu";
import { IoArrowBack } from "react-icons/io5";
import ConnectWalletButton from "@/components/ConnectWallet";

interface Props {
  ownerAddress?: string | null;
  backHref: string;
  children: ReactNode;
}

function GateShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center justify-center px-4 min-h-[70vh]">
      <div className="bg-background p-8 sm:p-10 rounded-[3rem] border border-border flex flex-col items-center text-center max-w-md w-full">
        {children}
      </div>
    </div>
  );
}

export default function AdminAccessGate({
  ownerAddress,
  backHref,
  children,
}: Props) {
  const { ready, authenticated, connectWallet, logout } = usePrivy();
  const { wallets } = useWallets();

  const owner = ownerAddress?.toLowerCase() ?? null;
  const connectedWallets = authenticated ? wallets : [];
  // Match against ANY connected wallet, not just wallets[0] — a creator often
  // has a Privy embedded wallet at index 0 while their real (external) wallet
  // sits later in the list. Requiring [0] would falsely reject them.
  const isOwner =
    !!owner && connectedWallets.some((w) => w.address.toLowerCase() === owner);
  // Best-guess address to show in the wrong-wallet state: the external wallet
  // if there is one, otherwise the first connected wallet.
  const shownWallet =
    connectedWallets.find((w) => w.walletClientType !== "privy")?.address ??
    connectedWallets[0]?.address ??
    null;

  // No known owner to check against (e.g. missing admin data) — don't lock the
  // creator out over a data gap; server routes still enforce ownership.
  if (!owner) return <>{children}</>;

  // Privy still initializing — show a neutral loader, not the wrong state.
  if (!ready) {
    return (
      <GateShell>
        <div className="w-12 h-12 rounded-full border-2 border-border border-t-foreground animate-spin" />
      </GateShell>
    );
  }

  // Owner — render the real admin dashboard.
  if (isOwner) return <>{children}</>;

  // Not connected at all.
  if (connectedWallets.length === 0) {
    return (
      <GateShell>
        <div className="w-16 h-16 bg-info-50 text-primary rounded-full flex items-center justify-center mb-4">
          <LuWallet size={32} />
        </div>
        <h3 className="font-title font-bold text-xl text-foreground mb-2">
          Connect your wallet
        </h3>
        <p className="text-sm text-muted-foreground mb-6">
          Connect the creator wallet for this token to manage its admin
          settings.
        </p>
        <ConnectWalletButton variant="primary" />
      </GateShell>
    );
  }

  // Connected, but not the creator wallet.
  return (
    <GateShell>
      <div className="w-16 h-16 bg-red-50 text-red-500 rounded-full flex items-center justify-center mb-4">
        <LuWallet size={32} />
      </div>
      <h3 className="font-title font-bold text-xl text-foreground mb-2">
        Wrong wallet connected
      </h3>
      <p className="text-sm text-muted-foreground mb-2">
        This admin dashboard belongs to a different wallet. Switch to the
        creator wallet to manage this token.
      </p>
      {shownWallet && (
        <p className="text-xs font-mono text-muted-foreground mb-6">
          Connected as {shownWallet.slice(0, 6)}…{shownWallet.slice(-4)}
        </p>
      )}
      <div className="flex flex-col items-stretch gap-2 w-full max-w-[15rem]">
        <button
          type="button"
          onClick={() => connectWallet()}
          className="px-4 py-2.5 rounded-full bg-foreground text-background text-sm font-semibold hover:opacity-90 transition-opacity"
        >
          Switch wallet
        </button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => logout()}
            className="flex-1 px-4 py-2 rounded-full border border-border text-sm text-foreground hover:border-border-hover transition-colors"
          >
            Disconnect
          </button>
          <Link
            href={backHref}
            className="flex-1 inline-flex items-center justify-center gap-1 px-4 py-2 rounded-full border border-border text-sm text-foreground hover:border-border-hover transition-colors"
          >
            <IoArrowBack /> Back
          </Link>
        </div>
      </div>
    </GateShell>
  );
}
