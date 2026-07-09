"use client";

/**
 * ManageAppsSection — the creator-facing admin UI for managing the apps
 * attached to a token. Rendered inside the /coin/[id]/admin page.
 *
 * Responsibilities:
 *   - List all apps attached to the token (primary first).
 *   - "Add app" button → modal with two tabs:
 *       • External — paste a URL + name (+ optional image/description).
 *       • Build with minidev — prompt + name, kicks off a build.
 *   - Per-row actions: edit (name/url/image/description), promote to primary,
 *     delete.
 *   - All mutations go through the /api/v1/coin/[tokenAddress]/apps routes,
 *     which re-verify the creator wallet server-side via requireTokenCreator.
 *     The Privy JWT is attached as Bearer auth on each mutation.
 *
 * This is fetched client-side so we can gate affordances by wallet without
 * a server round-trip on every admin view. Page owner is already verified
 * by the admin page's server-side access gate (AdminPageClient).
 */

import { useCallback, useEffect, useState } from "react";
import { usePrivy } from "@privy-io/react-auth";
import Link from "next/link";
import {
  FiExternalLink,
  FiStar,
  FiTrash2,
  FiEdit2,
  FiZap,
} from "react-icons/fi";
import type { TokenAppSummary } from "@/components/TokenAppsGallery";
import AddAppModal from "@/components/admin/AddAppModal";
import EditAppModal from "@/components/admin/EditAppModal";

interface Props {
  tokenAddress: string;
  // Agents only build apps — hides external-URL adding; "Build app" only.
  buildOnly?: boolean;
}

export default function ManageAppsSection({
  tokenAddress,
  buildOnly = false,
}: Props) {
  const { getAccessToken, authenticated } = usePrivy();
  const [apps, setApps] = useState<TokenAppSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<TokenAppSummary | null>(null);
  const [mutating, setMutating] = useState<string | null>(null); // appId currently being mutated

  const authedFetch = useCallback(
    async (url: string, init?: RequestInit) => {
      const token = authenticated ? await getAccessToken() : null;
      const headers = new Headers(init?.headers);
      headers.set("Content-Type", "application/json");
      if (token) headers.set("Authorization", `Bearer ${token}`);
      return fetch(url, { ...init, headers });
    },
    [authenticated, getAccessToken],
  );

  const refresh = useCallback(async () => {
    try {
      setLoading(true);
      const res = await authedFetch(`/api/v1/coin/${tokenAddress}/apps`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as { apps: TokenAppSummary[] };
      setApps(data.apps || []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load apps");
    } finally {
      setLoading(false);
    }
  }, [tokenAddress, authedFetch]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function promoteToPrimary(appId: string) {
    setMutating(appId);
    try {
      const res = await authedFetch(
        `/api/v1/coin/${tokenAddress}/apps/${appId}`,
        {
          method: "PATCH",
          body: JSON.stringify({ isPrimary: true }),
        },
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      await refresh();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to promote");
    } finally {
      setMutating(null);
    }
  }

  async function deleteApp(app: TokenAppSummary) {
    if (apps.length <= 1) {
      alert(
        "This is the only app on this token. Edit it instead, or add another app first.",
      );
      return;
    }
    const confirmed = window.confirm(
      `Delete "${app.name}"? This cannot be undone.`,
    );
    if (!confirmed) return;

    setMutating(app.id);
    try {
      const res = await authedFetch(
        `/api/v1/coin/${tokenAddress}/apps/${app.id}`,
        { method: "DELETE" },
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      await refresh();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to delete");
    } finally {
      setMutating(null);
    }
  }

  return (
    <section className="w-full max-w-3xl mx-auto mt-10 px-4">
      <header className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-xl font-bold text-text">
            {buildOnly ? "Apps your agent has built" : "Apps on this coin"}
          </h2>
          <p className="text-sm text-text-muted mt-1">
            {buildOnly
              ? "Build new apps with minidev, all backed by this agent's coin."
              : "Add external links or build new apps with minidev, all backed by this token."}
          </p>
        </div>
        {/* Add/Build app is temporarily disabled. This section is gated behind
            AdminAccessGate (creator-only) and app creation is being reworked, so
            the entry point is commented out for now. Re-enable when ready.
        <button
          type="button"
          onClick={() => setAddOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 bg-foreground text-background rounded-full text-sm font-semibold hover:opacity-90 transition-opacity"
        >
          <FiPlus /> {buildOnly ? "Build app" : "Add app"}
        </button>
        */}
      </header>

      {loading ? (
        <div className="rounded-3xl border border-border bg-background py-8 text-center text-sm text-text-muted">
          Loading apps…
        </div>
      ) : error ? (
        <div className="rounded-3xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}{" "}
          <button
            onClick={() => void refresh()}
            className="underline font-medium"
          >
            retry
          </button>
        </div>
      ) : apps.length === 0 ? (
        <div className="rounded-3xl border border-border bg-background py-8 text-center text-sm text-text-muted">
          No apps yet. Click{" "}
          <span className="font-semibold">
            {buildOnly ? "Build app" : "Add app"}
          </span>{" "}
          to {buildOnly ? "build your first one" : "attach your first one"}.
        </div>
      ) : (
        <ul className="space-y-3">
          {apps.map((app) => (
            <li
              key={app.id}
              className="flex items-center gap-4 p-4 rounded-3xl border border-border bg-background hover:border-border-hover transition-colors"
            >
              <div className="relative w-12 h-12 shrink-0 rounded-2xl overflow-hidden bg-white border border-border">
                {app.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={app.imageUrl}
                    alt=""
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-gray-100 to-gray-200" />
                )}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold text-text truncate">
                    {app.name}
                  </h3>
                  {app.isPrimary ? (
                    <span className="text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded bg-primary/10 text-primary font-semibold">
                      primary
                    </span>
                  ) : null}
                  {app.source === "minidev" ? (
                    <span className="text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded bg-gray-100 text-gray-700 font-semibold">
                      minidev
                    </span>
                  ) : null}
                </div>
                {app.url ? (
                  <a
                    href={app.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-text-muted hover:text-text truncate"
                  >
                    {app.url} <FiExternalLink className="shrink-0" />
                  </a>
                ) : (
                  <span className="text-xs text-text-muted">
                    {app.minidevBuildStatus === "building"
                      ? "Building…"
                      : "No URL yet"}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {/* Go Live — only for minidev apps not yet live and with a
                    project id. External apps manage their own hosting so
                    this doesn't apply. Links to /app/[appId]/go-live where
                    the creator submits their own API keys. */}
                {app.source === "minidev" &&
                !app.isLive &&
                app.minidevBuildStatus !== "building" ? (
                  <Link
                    href={`/app/${app.id}/go-live`}
                    title="Submit your own API keys and go live"
                    className="p-2 rounded-full border border-primary/30 text-primary hover:bg-primary/5 transition-colors"
                  >
                    <FiZap />
                  </Link>
                ) : null}
                {!app.isPrimary ? (
                  <button
                    type="button"
                    disabled={mutating === app.id}
                    onClick={() => void promoteToPrimary(app.id)}
                    title="Set as primary app"
                    className="p-2 rounded-full border border-border text-text-muted hover:text-text hover:border-border-hover disabled:opacity-50 transition-colors"
                  >
                    <FiStar />
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setEditing(app)}
                  title="Edit"
                  className="p-2 rounded-full border border-border text-text-muted hover:text-text hover:border-border-hover transition-colors"
                >
                  <FiEdit2 />
                </button>
                <button
                  type="button"
                  disabled={mutating === app.id || apps.length <= 1}
                  onClick={() => void deleteApp(app)}
                  title={
                    apps.length <= 1
                      ? "Can't delete the only app"
                      : "Delete app"
                  }
                  className="p-2 rounded-full border border-border text-red-500 hover:border-red-300 hover:bg-red-50 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                >
                  <FiTrash2 />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {addOpen ? (
        <AddAppModal
          tokenAddress={tokenAddress}
          buildOnly={buildOnly}
          onClose={() => setAddOpen(false)}
          onAdded={async () => {
            setAddOpen(false);
            await refresh();
          }}
        />
      ) : null}
      {editing ? (
        <EditAppModal
          tokenAddress={tokenAddress}
          app={editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await refresh();
          }}
        />
      ) : null}
    </section>
  );
}
