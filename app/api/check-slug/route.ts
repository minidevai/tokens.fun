import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { eq } from "drizzle-orm";

const SLUG_REGEX = /^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/;

export async function GET(request: NextRequest) {
  const slug = request.nextUrl.searchParams.get("slug")?.toLowerCase().trim();

  if (!slug) {
    return NextResponse.json({ available: false, error: "slug is required" }, { status: 400 });
  }

  if (!SLUG_REGEX.test(slug)) {
    return NextResponse.json({ available: false, error: "Invalid format" });
  }

  const existing = await db
    .select({ id: deployedTokens.id })
    .from(deployedTokens)
    .where(eq(deployedTokens.customSlug, slug))
    .limit(1);

  return NextResponse.json({ available: existing.length === 0 });
}
