import { notFound } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { tokenApps, deployedTokens, users } from "@/db/schema";
import Navbar from "@/components/layout/NavBar";
import BuildExperienceClient from "./BuildExperienceClient";
import type { Metadata } from "next";

/**
 * /app/[appId]/build — chat-style build experience for tokens.fun-launched
 * apps. Server resolves the app + token + creator wallet; client gates on
 * Privy session matching the creator wallet.
 *
 * 404 (deliberately conflated) for:
 *   - missing app
 *   - app.source !== 'minidev' (no chat surface for external apps)
 *   - app.minidevProjectId missing
 *   - app.buildExperienceEnabled !== true (legacy form-only apps)
 *
 * The client gate is UX only — every API call to /api/minidev/* re-verifies
 * the creator wallet server-side, so a crafted URL doesn't get past the
 * proxies even if a non-creator hits this page.
 */

export const dynamic = "force-dynamic";
export const revalidate = 0;

type ParamsPromise = Promise<{ appId: string }>;
type Props = { params: ParamsPromise };

async function fetchAppForBuild(appId: string) {
  const [row] = await db
    .select({
      app: {
        id: tokenApps.id,
        name: tokenApps.name,
        source: tokenApps.source,
        minidevProjectId: tokenApps.minidevProjectId,
        url: tokenApps.url,
        minidevPreviewUrl: tokenApps.minidevPreviewUrl,
        minidevBuildStatus: tokenApps.minidevBuildStatus,
        buildExperienceEnabled: tokenApps.buildExperienceEnabled,
        tokenAddress: tokenApps.tokenAddress,
      },
      token: {
        symbol: deployedTokens.symbol,
        name: deployedTokens.name,
      },
      creatorWallet: users.walletAddress,
    })
    .from(tokenApps)
    .innerJoin(
      deployedTokens,
      sql`lower(${deployedTokens.tokenAddress}) = lower(${tokenApps.tokenAddress})`,
    )
    .innerJoin(users, eq(tokenApps.addedByUserId, users.id))
    .where(eq(tokenApps.id, appId))
    .limit(1);
  return row ?? null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { appId } = await params;
  const row = await fetchAppForBuild(appId);
  if (!row) return { title: "Build" };
  return {
    title: `Build — ${row.app.name}`,
    robots: { index: false, follow: false },
  };
}

export default async function BuildPage({ params }: Props) {
  const { appId } = await params;
  const row = await fetchAppForBuild(appId);

  if (
    !row ||
    !row.app.buildExperienceEnabled ||
    row.app.source !== "minidev" ||
    !row.app.minidevProjectId
  ) {
    notFound();
  }

  const previewUrl = row.app.url || row.app.minidevPreviewUrl || null;

  return (
    <div className="min-h-screen lg:h-screen w-full flex flex-col overflow-auto lg:overflow-hidden bg-background">
      <Navbar authMode="context" />
      <BuildExperienceClient
        appId={row.app.id}
        appName={row.app.name}
        tokenSymbol={row.token.symbol ?? ""}
        tokenAddress={row.app.tokenAddress}
        creatorWallet={row.creatorWallet ?? ""}
        previewUrl={previewUrl}
        initialBuildStatus={row.app.minidevBuildStatus ?? null}
        // Needed by the keys side panel + the required-keys polling that
        // detects newly-surfaced API keys after follow-up generations.
        minidevProjectId={row.app.minidevProjectId ?? ""}
      />
    </div>
  );
}
