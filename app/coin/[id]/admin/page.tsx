import { redirect, notFound } from "next/navigation";
import { getTokenWithUserByAddress } from "@/lib/server/token-read-model";
import { clankerTokenUrl, hasClankerAdmin } from "@/lib/clanker/clankerTokenUrl";

type Props = { params: Promise<{ id: string }> };

/**
 * The custom tokens.fun coin-admin page was removed to simplify the product.
 * Claiming fees now lives on the coin page's right panel (owner-only, see
 * ClaimFeesCard); everything else — reward recipients, vault, advanced config —
 * is managed on clanker.world.
 *
 * This route remains only as a redirect so any existing /coin/[id]/admin link
 * still resolves: a Clanker token routes out to its clanker.world admin; anything
 * else (Doppler/external — no clanker.world page) goes back to the coin page.
 */
export default async function CoinAdminRedirect({ params }: Props) {
  const { id } = await params;
  if (!id) notFound();

  const row = await getTokenWithUserByAddress(id);
  if (!row) notFound();

  if (hasClankerAdmin(row.token.protocol)) {
    redirect(clankerTokenUrl(id));
  }
  redirect(`/coin/${id}`);
}
