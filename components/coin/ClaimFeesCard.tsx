"use client";

/**
 * The "Claim Rewards" card, moved out of the (now-removed) tokens.fun admin page
 * and onto the coin page's right panel. Shown on EVERY Clanker token (not just
 * ones the viewer owns) so the surface is consistent across the catalog — the
 * card itself adapts to the connected wallet: it prompts to connect when there's
 * no wallet, and shows each recipient's own claimable share once connected.
 * Advanced changes (reward recipients, vault) live on clanker.world now; the
 * "Admin" button links out there.
 *
 * The on-chain read is gated on a connected wallet, so an anonymous visitor
 * still sees the card but pays no RPC for it — the reads only fire once someone
 * connects and there's actually a "your share" to compute.
 *
 * Doppler/external tokens have no Clanker fee locker, so the card is omitted for
 * them (hasClankerAdmin === false).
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
}: {
  tokenAddress: string;
  chainId: number;
  pairedToken?: string | null;
  protocol?: string | null;
}) {
  const { wallets } = useWallets();
  const connected = wallets[0]?.address?.toLowerCase();
  const isClanker = hasClankerAdmin(protocol);

  // Rules of hooks: always call it, but only READ on-chain once a wallet is
  // connected on a Clanker token — anonymous viewers get the card for free.
  const clanker = useClankerAdmin(tokenAddress, isClanker && !!connected, chainId, pairedToken);

  if (!isClanker) return null;

  return (
    <div className="mt-4 rounded-[2.5rem] border border-border bg-background px-6 py-4">
      <ClankerAdminPanel clanker={clanker} />
    </div>
  );
}
