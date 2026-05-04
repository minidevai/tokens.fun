import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";

/**
 * PATCH /api/v1/users/me/bio
 *
 * Updates the signed-in user's bio (builder vision) on their own profile.
 * Keyed by the Privy JWT — a user can only ever edit their OWN row; there
 * is no admin path to mutate someone else's bio here.
 *
 * Body: { bio: string | null }
 *   - string is trimmed, collapsed whitespace runs to single spaces,
 *     truncated to 500 chars.
 *   - null or empty string clears the bio.
 *
 * Resolves the user row by wallet address (lowercased) since the Privy
 * ID in the JWT and the `users.id` stored in Crystals are not
 * guaranteed to align for every historical row — the wallet is the
 * stable key across the system (same key requireTokenCreator uses).
 */
export async function PATCH(request: NextRequest) {
  const authHeader = request.headers.get("authorization");
  const privyUser = await verifyPrivyToken(authHeader);
  if (!privyUser || !privyUser.walletAddress) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { bio?: unknown };
  try {
    body = (await request.json()) as { bio?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // Normalize: null/undefined/empty → clear; otherwise trim, collapse
  // whitespace, cap length. Keep the cleaning in one place so clients
  // can't sneak in 10KB of whitespace.
  let cleaned: string | null;
  if (body.bio === null || body.bio === undefined || body.bio === "") {
    cleaned = null;
  } else if (typeof body.bio === "string") {
    const collapsed = body.bio.trim().replace(/\s+/g, " ");
    if (collapsed.length === 0) {
      cleaned = null;
    } else if (collapsed.length > 500) {
      return NextResponse.json(
        { error: "bio too long (max 500 chars)" },
        { status: 400 },
      );
    } else {
      cleaned = collapsed;
    }
  } else {
    return NextResponse.json(
      { error: "bio must be a string or null" },
      { status: 400 },
    );
  }

  // Look up the user by wallet. If no row exists yet we refuse rather
  // than auto-create — a bio without any user activity is not a thing
  // we want to support.
  const walletLower = privyUser.walletAddress.toLowerCase();
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.walletAddress, walletLower))
    .limit(1);
  if (!existing) {
    return NextResponse.json(
      {
        error:
          "No user record for this wallet. Deploy a token or launch an app first.",
      },
      { status: 404 },
    );
  }

  try {
    const [updated] = await db
      .update(users)
      .set({ bio: cleaned, updatedAt: new Date() })
      .where(eq(users.id, existing.id))
      .returning({ id: users.id, bio: users.bio });
    return NextResponse.json({ user: updated });
  } catch (err) {
    console.error("[PATCH /api/v1/users/me/bio] failed:", err);
    return NextResponse.json(
      { error: "Failed to update bio" },
      { status: 500 },
    );
  }
}
