import Link from "next/link";
import { IoArrowBack } from "react-icons/io5";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { deployedTokens, tokenApps } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import AppGoLiveForm from "@/components/AppGoLiveForm";

/**
 * /app/[appId]/go-live — per-app go-live page.
 *
 * Server shell: resolves the app (+ its linked token) on the server so we
 * know upfront whether go-live is even applicable here (source=minidev with
 * a build in preview). The actual form and key submission live in
 * AppGoLiveForm (client component) which wires to the new per-app go-live
 * endpoint.
 *
 * Does NOT touch the existing /coin/[id]/go-live page — that one stays as
 * the token-primary go-live flow for the legacy single-app path. This
 * page is the per-app equivalent.
 */

type ParamsPromise = Promise<{ appId: string }>;
type Props = { params: ParamsPromise };

async function fetchAppWithToken(appId: string) {
  const [row] = await db
    .select({ app: tokenApps, token: deployedTokens })
    .from(tokenApps)
    .innerJoin(
      deployedTokens,
      sql`lower(${deployedTokens.tokenAddress}) = lower(${tokenApps.tokenAddress})`,
    )
    .where(eq(tokenApps.id, appId))
    .limit(1);
  return row ?? null;
}

export default async function AppGoLivePage({ params }: Props) {
  const { appId } = await params;
  const row = await fetchAppWithToken(appId);
  if (!row) notFound();

  const { app, token } = row;

  // Surface the non-applicable states at the top so the user gets a clear
  // "can't go live here" message instead of a broken form.
  const isExternal = app.source !== "minidev";
  const missingProjectId = app.source === "minidev" && !app.minidevProjectId;
  const isBuilding = app.minidevBuildStatus === "building";

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <div className="px-5 pt-5 pb-4 border-b border-border flex items-center gap-4">
        <Link href={`/app/${app.id}`}>
          <button className="font-normal text-foreground bg-background border rounded-full px-4 h-9 inline-flex items-center gap-1.5 hover:border-border-hover transition-colors text-sm cursor-pointer">
            <IoArrowBack className="w-4 h-4" /> Back
          </button>
        </Link>
        <div>
          <h1 className="text-base font-bold text-foreground leading-tight">
            Go Live — {app.name}
          </h1>
          <p className="text-xs text-muted-foreground">
            Swap platform preview keys for your own so {app.name} runs under
            your credentials.
          </p>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center px-5 py-12">
        {isExternal ? (
          <div className="text-center max-w-sm">
            <p className="text-sm text-muted-foreground mb-4">
              This is an external app — go-live only applies to apps built with
              minidev. Keep managing {app.name} wherever you deployed it.
            </p>
            <Link
              href={`/coin/${token.tokenAddress}/admin`}
              className="text-sm underline text-muted-foreground hover:text-foreground"
            >
              Back to admin
            </Link>
          </div>
        ) : missingProjectId ? (
          <div className="text-center max-w-sm">
            <p className="text-sm text-muted-foreground mb-4">
              {app.name} hasn't finished its initial build yet. Wait for the
              preview to be ready before going live.
            </p>
            <Link
              href={`/app/${app.id}`}
              className="text-sm underline text-muted-foreground hover:text-foreground"
            >
              Back to app
            </Link>
          </div>
        ) : isBuilding ? (
          <div className="text-center max-w-sm">
            <p className="text-sm text-muted-foreground mb-4">
              {app.name} is still building. Wait for the preview to finish
              before submitting keys — the Go Live form will unlock once the
              build is ready.
            </p>
            <Link
              href={`/app/${app.id}`}
              className="text-sm underline text-muted-foreground hover:text-foreground"
            >
              Back to app
            </Link>
          </div>
        ) : (
          <AppGoLiveForm
            tokenAddress={token.tokenAddress}
            appId={app.id}
            appName={app.name}
            minidevProjectId={app.minidevProjectId ?? ""}
            tokenAdmin={token.originalAdmin ?? token.tokenAdmin}
            initiallyBuilding={isBuilding}
          />
        )}
      </div>
    </div>
  );
}
