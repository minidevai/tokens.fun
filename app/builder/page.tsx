import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { db } from "@/db";
import { agents } from "@/db/schema";
import { sql } from "drizzle-orm";
import BuilderPreviewGate from "@/components/home/BuilderPreviewGate";
import {
  isBuilderLaunched,
  BUILDER_PREVIEW_COOKIE,
  BUILDER_PREVIEW_COOKIE_VALUE,
} from "@/lib/builder-launch";

export const dynamic = "force-dynamic";

/**
 * /builder — the stable front door to the Builder agent.
 *
 * Pre-launch + no unlock cookie → the password gate (server-verified, see
 * /api/builder-preview). Once unlocked (or once the launch instant passes),
 * this resolves the Builder agent row and redirects to its live page at
 * /agent/<coin>. Before genesis creates that row, it shows a holding screen —
 * the page simply doesn't exist yet, and this is the one URL that will always
 * do the right thing as the launch progresses.
 */
export default async function BuilderPage() {
  if (!isBuilderLaunched()) {
    const jar = await cookies();
    const unlocked = jar.get(BUILDER_PREVIEW_COOKIE)?.value === BUILDER_PREVIEW_COOKIE_VALUE;
    if (!unlocked) return <BuilderPreviewGate />;
  }

  // Resolve the Builder agent (newest row named Builder; falls back to the
  // newest agent row of all — pre-genesis there is exactly zero or one).
  let tokenAddress: string | null = null;
  try {
    const rows = await db
      .select({ tokenAddress: agents.tokenAddress })
      .from(agents)
      .where(sql`lower(${agents.name}) = 'builder'`)
      .orderBy(sql`${agents.createdAt} desc`)
      .limit(1);
    tokenAddress = rows[0]?.tokenAddress ?? null;
    if (!tokenAddress) {
      const any = await db
        .select({ tokenAddress: agents.tokenAddress })
        .from(agents)
        .orderBy(sql`${agents.createdAt} desc`)
        .limit(1);
      tokenAddress = any[0]?.tokenAddress ?? null;
    }
  } catch {
    tokenAddress = null;
  }

  if (tokenAddress) redirect(`/agent/${tokenAddress}`);

  // Unlocked (or launched) but genesis hasn't created the agent yet.
  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-card border border-border rounded-[2.5rem] p-8 text-center">
        <div className="w-20 h-20 mx-auto rounded-3xl overflow-hidden border border-border bg-[#0a1a3f] mb-5">
          <img src="/builder-logo.jpg" alt="Builder" className="w-full h-full object-cover" />
        </div>
        <h1 className="text-2xl font-bold text-foreground mb-2">Builder</h1>
        <p className="text-sm text-muted-foreground mb-6">
          You&apos;re in — genesis hasn&apos;t happened yet. Builder&apos;s coin and live dashboard
          appear here the moment it launches.
        </p>
        <Link
          href="/"
          className="inline-block rounded-2xl border border-border px-5 py-2.5 text-sm font-bold text-foreground"
        >
          Back home
        </Link>
      </div>
    </main>
  );
}
