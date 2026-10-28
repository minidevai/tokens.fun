import { NextResponse } from "next/server";
import { fetchBuilderTokens } from "@/lib/home/leaderboard";

const ADDR = /^0x[0-9a-fA-F]{40}$/;

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const home = new URL("/", req.url);
  try {
    const { id } = await ctx.params;
    if (!ADDR.test(id)) return NextResponse.redirect(home, 308);
    const hit = (await fetchBuilderTokens()).find((t) => t.coin.toLowerCase() === id.toLowerCase());
    return NextResponse.redirect(hit ? hit.page : home, 308);
  } catch {
    return NextResponse.redirect(home, 308);
  }
}
