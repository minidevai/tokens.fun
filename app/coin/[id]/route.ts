import { NextResponse } from "next/server";
import { fetchBuilderTokens } from "@/lib/home/leaderboard";

const ADDR = /^0x[0-9a-fA-F]{40}$/;

// Behind Railway's proxy req.url is the internal host (localhost:8080), so home uses the public base URL.
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const home = new URL("/", process.env.NEXT_PUBLIC_BASE_URL || "https://tokens.fun");
  try {
    const { id } = await ctx.params;
    if (!ADDR.test(id)) return NextResponse.redirect(home, 307);
    const hit = (await fetchBuilderTokens()).find((t) => t.coin.toLowerCase() === id.toLowerCase());
    return NextResponse.redirect(hit ? hit.page : home, 307);
  } catch {
    return NextResponse.redirect(home, 307);
  }
}
