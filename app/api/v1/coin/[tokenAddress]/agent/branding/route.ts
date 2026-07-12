import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { agents } from "@/db/schema";
import { requireAgentOrOwner } from "@/lib/auth/requireAgentOrOwner";

type Params = Promise<{ tokenAddress: string }>;

const MAX_LINKS = 8;

/** Strict http(s) URL validation (same guard used across the apps routes). */
function isValidUrl(u: unknown): u is string {
  if (typeof u !== "string") return false;
  const trimmed = u.trim();
  if (trimmed.length === 0 || trimmed.length > 2048) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      (parsed.protocol === "https:" || parsed.protocol === "http:") &&
      parsed.hostname.length > 0
    );
  } catch {
    return false;
  }
}

type PatchBody = {
  tagline?: string | null;
  imageUrl?: string | null;
  links?: Array<{ title?: unknown; url?: unknown }>;
};

/**
 * PATCH /api/v1/coin/[tokenAddress]/agent/branding
 *
 * Owner (Privy JWT) or agent (mk_ key) edits the agent's Agent Activity
 * branding: tagline, external links, avatar (imageUrl). Ownership is
 * re-verified server-side. Only agent-coins (a row in `agents`) have branding —
 * 404 otherwise.
 */
export async function PATCH(request: NextRequest, { params }: { params: Params }) {
  const { tokenAddress } = await params;
  const lowerAddress = tokenAddress.toLowerCase();

  const auth = await requireAgentOrOwner(request, lowerAddress);
  if (auth instanceof NextResponse) return auth;

  let body: PatchBody;
  try {
    body = (await request.json()) as PatchBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const updates: Record<string, unknown> = {};

  if (body.tagline !== undefined) {
    if (body.tagline === null || body.tagline === "") {
      updates.tagline = null;
    } else if (typeof body.tagline !== "string" || body.tagline.length > 255) {
      return NextResponse.json(
        { error: "tagline must be a string up to 255 chars" },
        { status: 400 },
      );
    } else {
      updates.tagline = body.tagline.trim();
    }
  }

  if (body.imageUrl !== undefined) {
    if (body.imageUrl === null || body.imageUrl === "") {
      updates.imageUrl = null;
    } else if (!isValidUrl(body.imageUrl)) {
      return NextResponse.json(
        { error: "imageUrl must be a valid http(s) URL" },
        { status: 400 },
      );
    } else {
      updates.imageUrl = body.imageUrl.trim();
    }
  }

  if (body.links !== undefined) {
    if (!Array.isArray(body.links)) {
      return NextResponse.json(
        { error: "links must be an array" },
        { status: 400 },
      );
    }
    if (body.links.length > MAX_LINKS) {
      return NextResponse.json(
        { error: `links: max ${MAX_LINKS}` },
        { status: 400 },
      );
    }
    const cleaned: { title: string; url: string }[] = [];
    for (const l of body.links) {
      const title = typeof l?.title === "string" ? l.title.trim() : "";
      if (!title || title.length > 80) {
        return NextResponse.json(
          { error: "each link needs a title (1..80 chars)" },
          { status: 400 },
        );
      }
      if (!isValidUrl(l?.url)) {
        return NextResponse.json(
          { error: `link "${title}" needs a valid http(s) URL` },
          { status: 400 },
        );
      }
      cleaned.push({ title, url: (l.url as string).trim() });
    }
    updates.links = cleaned;
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json(
      { error: "No editable fields provided" },
      { status: 400 },
    );
  }

  updates.updatedAt = new Date();

  const [row] = await db
    .update(agents)
    .set(updates)
    .where(sql`lower(${agents.tokenAddress}) = ${lowerAddress}`)
    .returning({
      tagline: agents.tagline,
      imageUrl: agents.imageUrl,
      links: agents.links,
    });

  if (!row) {
    return NextResponse.json(
      { error: "No agent for this coin" },
      { status: 404 },
    );
  }

  return NextResponse.json({ branding: row });
}
