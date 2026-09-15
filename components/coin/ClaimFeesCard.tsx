"use client";

/**
 * The "Claim Rewards" card, moved out of the (now-removed) tokens.fun admin page
 * and onto the coin page's right panel. Shown only to the coin's OWNER (the
 * tokenAdmin / creator reward wallet) on Clanker tokens — buyers and visitors see
 * nothing, keeping the page clean. Advanced changes (reward recipients, vault)
 * live on clanker.world now; the "Admin" button links out there.
 *
 * The hook reads on-chain, so gating `enabled` on ownership means a normal viewer
 * pays no RPC for this card at all.
 */
import { useWallets } from "@privy-io/react-auth";
import { useClankerAdmin } from "@/hooks/useClankerAdmin";
import ClankerAdminPanel from "@/components/admin/ClankerAdminPanel";
import { hasClankerAdmin } from "@/lib/clanker/clankerTokenUrl";

export default function ClaimFeesCard({
  tokenAddress,
  chainId,
  pairedToken,
  protocol,
  tokenAdmin,
}: {
  tokenAddress: string;
  chainId: number;
  pairedToken?: string | null;
  protocol?: string | null;
  tokenAdmin?: string | null;
}) {
  const { wallets } = useWallets();
  const connected = wallets[0]?.address?.toLowerCase();
  const isOwner = !!connected && !!tokenAdmin && connected === tokenAdmin.toLowerCase();
  const show = hasClankerAdmin(protocol) && isOwner;

  // Rules of hooks: always call it, but `enabled=show` means it only READS when
  // the connected wallet is the owner of a Clanker token.
  const clanker = useClankerAdmin(tokenAddress, show, chainId, pairedToken);

  if (!show) return null;

  return (
    <div className="mt-4 rounded-2xl border border-border bg-background p-5">
      <ClankerAdminPanel clanker={clanker} />
    </div>
  );
}
