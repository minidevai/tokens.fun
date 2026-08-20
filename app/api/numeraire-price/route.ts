/**
 * Price of an allow-listed numeraire, in ETH per whole unit.
 *
 * The client-signed launch path builds its Clanker config in the browser, and
 * that config carries the starting tick. The tick is a RAW price ratio, so a
 * non-WETH numeraire has to be repriced or the coin launches mispriced by that
 * numeraire's price ratio — measured on Base at ~$0.000013 instead of ~$18.6K.
 *
 * The browser cannot compute it: the numeraire TWAP reads historical `getSlot0`,
 * which needs an archive-capable RPC the public browser endpoint is not. So the
 * server answers, and the value is re-derived server-side at save time anyway.
 *
 * Read-only and non-mutating, so no session is required — it exposes nothing a
 * caller could not read from the chain themselves.
 */
import { NextResponse } from "next/server";
import { getNumeraire } from "@/lib/launch/numeraires";
import { priceNumeraireChecked } from "@/lib/launch/numerairePrice";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const chainId = Number(searchParams.get("chainId"));
  const address = searchParams.get("address");

  const numeraire = Number.isFinite(chainId) ? getNumeraire(chainId, address) : null;
  if (!numeraire) {
    // Not allow-listed, malformed, or wrong chain — all the same answer, and all
    // a 400: there is no price to give for something that cannot be launched.
    return NextResponse.json(
      { error: "Numeraire is not allow-listed for this chain" },
      { status: 400 },
    );
  }

  // WETH is 1 ETH per unit by definition. Short-circuit so the common path costs
  // no metered RPC at all.
  if (numeraire.symbol === "WETH") {
    return NextResponse.json({ ethPerUnit: 1, method: "native-eth", samples: 0 });
  }

  const priced = await priceNumeraireChecked(numeraire);
  if (!priced) {
    // 503, never a fallback: a guessed price becomes a mispriced pool on-chain,
    // which is unrecoverable. Retrying later is the correct behaviour.
    return NextResponse.json(
      { error: `Cannot price ${numeraire.symbol} right now. Try again shortly.` },
      { status: 503 },
    );
  }
  return NextResponse.json({
    ethPerUnit: priced.ethPerUnit,
    method: priced.method,
    samples: priced.samples,
  });
}
