"use client";

// Agent Activity tab — the agent's apps, activity, and branding (TOK-31/TOK-37).
// Financials moved to the Dashboard tab (see DashboardPanel). This tab is the
// curated showcase: read-only for visitors; when the connected wallet owns the
// coin (isOwner), inline controls appear (app display-status, reorder, branding)
// that call the write API with the Privy JWT. The server re-verifies ownership
// on every write regardless.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { usePrivy } from "@privy-io/react-auth";

export type AppDisplayStatus = "active" | "featured" | "deprecated" | "hidden";

const DISPLAY_STATUSES: AppDisplayStatus[] = [
  "active",
  "featured",
  "deprecated",
  "hidden",
];

export interface AgentActivityApp {
  id: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  url: string;
  displayStatus: AppDisplayStatus;
  buildStatus: string | null;
}

export interface AgentActivityEvent {
  id: string;
  kind: "built" | "shipped";
  title: string;
  /** ISO timestamp. */
  at: string;
}

export interface AgentPublicPost {
  id: string;
  kind: string;
  body: string;
  refTxHash: string | null;
  at: string;
}

export interface AgentActivityData {
  appCount: number;
  apps: AgentActivityApp[];
  activity: AgentActivityEvent[];
  /** The agent's public one/two-liner updates (post_update). Rendered only when
   *  NEXT_PUBLIC_AGENT_PUBLIC_LOG !== "off" — the kill switch for bad posts. */
  publicLog?: AgentPublicPost[];
  branding: { tagline: string | null; links: { title: string; url: string }[] };
}

function timeAgo(iso: string): string {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return "";
  const s = Math.max(0, Math.floor((Date.now() - then) / 1000));
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  return `${d}d`;
}

export default function AgentActivityPanel({
  data,
  tokenAddress,
  isOwner = false,
}: {
  data: AgentActivityData;
  tokenAddress: string;
  isOwner?: boolean;
}) {
  const { getAccessToken } = usePrivy();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingBranding, setEditingBranding] = useState(false);

  const { branding } = data;

  /** Authenticated write to the curation API, then refresh server data. */
  async function mutate(
    path: string,
    method: "PATCH" | "POST",
    body: unknown,
  ): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      const token = await getAccessToken();
      const res = await fetch(path, {
        method,
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const e = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(e.error || `Request failed (${res.status})`);
      }
      router.refresh();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
      return false;
    } finally {
      setBusy(false);
    }
  }

  function setStatus(appId: string, status: AppDisplayStatus) {
    return mutate(`/api/v1/coin/${tokenAddress}/apps/${appId}`, "PATCH", {
      displayStatus: status,
    });
  }

  /** Move a visible app up/down and persist the full order (set-equality). */
  function moveApp(appId: string, dir: -1 | 1) {
    const ids = showcase.map((a) => a.id);
    const i = ids.indexOf(appId);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    const rest = data.apps.map((a) => a.id).filter((id) => !ids.includes(id));
    void mutate(`/api/v1/coin/${tokenAddress}/apps/reorder`, "POST", {
      orderedAppIds: [...ids, ...rest],
    });
  }

  // Showcase ordering: featured first, then active; deprecated in its own
  // section; hidden excluded (owner sees hidden so they can un-hide).
  const featured = data.apps.filter((a) => a.displayStatus === "featured");
  const active = data.apps.filter((a) => a.displayStatus === "active");
  const deprecated = data.apps.filter((a) => a.displayStatus === "deprecated");
  const hidden = data.apps.filter((a) => a.displayStatus === "hidden");
  const showcase = [...featured, ...active];

  return (
    <div className="h-[70vh] overflow-y-auto rounded-[2.25rem] border border-border bg-background p-5 scrollbar-hide">
      {error && (
        <div className="mb-3 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-500">
          {error}
        </div>
      )}

      {/* Branding header */}
      <BrandingHeader
        branding={branding}
        isOwner={isOwner}
        busy={busy}
        editing={editingBranding}
        onEdit={() => setEditingBranding(true)}
        onCancel={() => setEditingBranding(false)}
        onSave={async (next) => {
          const ok = await mutate(
            `/api/v1/coin/${tokenAddress}/agent/branding`,
            "PATCH",
            next,
          );
          if (ok) setEditingBranding(false);
        }}
      />

      {/* App showcase */}
      <div>
        <h3 className="mb-2 text-sm font-semibold text-foreground">
          Apps ({data.appCount})
        </h3>
        {showcase.length === 0 ? (
          <p className="rounded-2xl border border-border p-4 text-sm text-muted-foreground">
            No apps built yet.
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {showcase.map((app, i) => (
              <AppRow
                key={app.id}
                app={app}
                isOwner={isOwner}
                busy={busy}
                canMoveUp={i > 0}
                canMoveDown={i < showcase.length - 1}
                onMove={(dir) => moveApp(app.id, dir)}
                onStatus={(s) => setStatus(app.id, s)}
              />
            ))}
          </div>
        )}

        {deprecated.length > 0 && (
          <ManagedGroup
            title="Deprecated"
            apps={deprecated}
            isOwner={isOwner}
            busy={busy}
            onStatus={setStatus}
          />
        )}
        {isOwner && hidden.length > 0 && (
          <ManagedGroup
            title="Hidden (owner only)"
            apps={hidden}
            isOwner={isOwner}
            busy={busy}
            onStatus={setStatus}
          />
        )}
      </div>

      {/* Live from the agent — its public posts to traders/press. Kill switch:
          set NEXT_PUBLIC_AGENT_PUBLIC_LOG="off" to hide instantly. */}
      {process.env.NEXT_PUBLIC_AGENT_PUBLIC_LOG !== "off" &&
        (data.publicLog?.length ?? 0) > 0 && (
          <div className="mt-5">
            <h3 className="mb-2 text-sm font-semibold text-foreground">
              Live from the agent
            </h3>
            <div className="flex flex-col gap-2">
              {data.publicLog!.map((p) => (
                <div key={p.id} className="rounded-2xl border border-border p-3">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="rounded-full border border-border bg-secondary px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
                      {p.kind}
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {timeAgo(p.at)}
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap text-sm text-foreground">
                    {p.body}
                  </p>
                  {p.refTxHash && (
                    <a
                      href={`https://basescan.org/tx/${p.refTxHash}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1.5 inline-block text-xs text-muted-foreground underline decoration-dotted hover:text-foreground"
                    >
                      tx {p.refTxHash.slice(0, 10)}…{p.refTxHash.slice(-6)}
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

      {/* Recent activity */}
      <div className="mt-5">
        <h3 className="mb-2 text-sm font-semibold text-foreground">
          Recent activity
        </h3>
        {data.activity.length === 0 ? (
          <p className="rounded-2xl border border-border p-4 text-sm text-muted-foreground">
            No activity yet.
          </p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {data.activity.map((e) => (
              <li
                key={e.id}
                className="flex items-center justify-between rounded-xl border border-border px-3 py-2 text-sm"
              >
                <span className="truncate text-foreground">
                  <span className="mr-2 text-muted-foreground">
                    {e.kind === "shipped" ? "Shipped" : "Built"}
                  </span>
                  {e.title}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {timeAgo(e.at)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/** Deterministic initials avatar for apps with no logo — "Agent Task Router
 *  API" → "AT" on a gradient keyed by the name, so every app looks intentional. */
function AppInitials({ name }: { name: string }) {
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join("") || "?";
  const gradients = [
    "from-emerald-400 to-teal-600",
    "from-sky-400 to-indigo-600",
    "from-amber-400 to-orange-600",
    "from-rose-400 to-pink-600",
    "from-violet-400 to-purple-600",
  ];
  const g = gradients[(name.charCodeAt(0) || 0) % gradients.length];
  return (
    <span
      className={`flex h-full w-full items-center justify-center bg-gradient-to-br ${g} text-xs font-bold text-white`}
    >
      {initials}
    </span>
  );
}

/** A single showcase app card with optional owner controls. */
function AppRow({
  app,
  isOwner,
  busy,
  canMoveUp,
  canMoveDown,
  onMove,
  onStatus,
}: {
  app: AgentActivityApp;
  isOwner: boolean;
  busy: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMove: (dir: -1 | 1) => void;
  onStatus: (s: AppDisplayStatus) => void;
}) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-border p-3">
      <span className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-border bg-white">
        {app.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={app.imageUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          <AppInitials name={app.name} />
        )}
      </span>
      <a
        href={app.url}
        target="_blank"
        rel="noopener noreferrer"
        className="min-w-0 flex-1"
      >
        <span className="flex items-center gap-1.5 truncate text-sm font-medium text-foreground">
          {app.name}
          {app.displayStatus === "featured" && (
            <span className="rounded-full bg-foreground px-1.5 py-0.5 text-[9px] uppercase text-background">
              Featured
            </span>
          )}
        </span>
        {app.description && (
          <span className="block truncate text-xs text-muted-foreground">
            {app.description}
          </span>
        )}
      </a>
      {isOwner && (
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            disabled={busy || !canMoveUp}
            onClick={() => onMove(-1)}
            className="rounded-md border border-border px-1.5 py-0.5 text-xs text-foreground disabled:opacity-30"
            aria-label="Move up"
          >
            ↑
          </button>
          <button
            type="button"
            disabled={busy || !canMoveDown}
            onClick={() => onMove(1)}
            className="rounded-md border border-border px-1.5 py-0.5 text-xs text-foreground disabled:opacity-30"
            aria-label="Move down"
          >
            ↓
          </button>
          <StatusSelect value={app.displayStatus} busy={busy} onChange={onStatus} />
        </div>
      )}
    </div>
  );
}

/** Deprecated/hidden groups — dimmed rows with a status select for owners. */
function ManagedGroup({
  title,
  apps,
  isOwner,
  busy,
  onStatus,
}: {
  title: string;
  apps: AgentActivityApp[];
  isOwner: boolean;
  busy: boolean;
  onStatus: (id: string, s: AppDisplayStatus) => void;
}) {
  return (
    <div className="mt-3">
      <h4 className="mb-1.5 text-xs uppercase tracking-wide text-muted-foreground">
        {title}
      </h4>
      <div className="flex flex-col gap-1.5">
        {apps.map((app) => (
          <div
            key={app.id}
            className="flex items-center justify-between gap-2 rounded-xl border border-border/60 p-2 text-sm text-muted-foreground"
          >
            <span className="truncate">{app.name}</span>
            {isOwner && (
              <StatusSelect
                value={app.displayStatus}
                busy={busy}
                onChange={(s) => onStatus(app.id, s)}
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function StatusSelect({
  value,
  busy,
  onChange,
}: {
  value: AppDisplayStatus;
  busy: boolean;
  onChange: (s: AppDisplayStatus) => void;
}) {
  return (
    <select
      value={value}
      disabled={busy}
      onChange={(e) => onChange(e.target.value as AppDisplayStatus)}
      className="rounded-md border border-border bg-background px-1.5 py-1 text-xs text-foreground disabled:opacity-50"
    >
      {DISPLAY_STATUSES.map((s) => (
        <option key={s} value={s}>
          {s}
        </option>
      ))}
    </select>
  );
}

/** Branding header with an inline owner editor (tagline + links). */
function BrandingHeader({
  branding,
  isOwner,
  busy,
  editing,
  onEdit,
  onCancel,
  onSave,
}: {
  branding: AgentActivityData["branding"];
  isOwner: boolean;
  busy: boolean;
  editing: boolean;
  onEdit: () => void;
  onCancel: () => void;
  onSave: (next: {
    tagline: string | null;
    links: { title: string; url: string }[];
  }) => void;
}) {
  const [tagline, setTagline] = useState(branding.tagline ?? "");
  const [links, setLinks] = useState<{ title: string; url: string }[]>(
    branding.links,
  );

  if (isOwner && editing) {
    return (
      <div className="mb-4 rounded-2xl border border-border p-4">
        <label className="mb-1 block text-xs uppercase tracking-wide text-muted-foreground">
          Tagline
        </label>
        <input
          value={tagline}
          maxLength={255}
          onChange={(e) => setTagline(e.target.value)}
          placeholder="What this agent does"
          className="mb-3 w-full rounded-lg border border-border bg-secondary px-3 py-2 text-sm text-foreground"
        />
        <span className="mb-1 block text-xs uppercase tracking-wide text-muted-foreground">
          Links
        </span>
        <div className="flex flex-col gap-2">
          {links.map((l, i) => (
            <div key={i} className="flex gap-2">
              <input
                value={l.title}
                placeholder="Title"
                onChange={(e) =>
                  setLinks((ls) =>
                    ls.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)),
                  )
                }
                className="w-1/3 rounded-lg border border-border bg-secondary px-2 py-1.5 text-sm text-foreground"
              />
              <input
                value={l.url}
                placeholder="https://…"
                onChange={(e) =>
                  setLinks((ls) =>
                    ls.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)),
                  )
                }
                className="flex-1 rounded-lg border border-border bg-secondary px-2 py-1.5 text-sm text-foreground"
              />
              <button
                type="button"
                onClick={() => setLinks((ls) => ls.filter((_, j) => j !== i))}
                className="rounded-lg border border-border px-2 text-sm text-muted-foreground"
                aria-label="Remove link"
              >
                ✕
              </button>
            </div>
          ))}
          {links.length < 8 && (
            <button
              type="button"
              onClick={() => setLinks((ls) => [...ls, { title: "", url: "" }])}
              className="self-start rounded-lg border border-border px-2 py-1 text-xs text-foreground"
            >
              + Add link
            </button>
          )}
        </div>
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              onSave({
                tagline: tagline.trim() || null,
                links: links.filter((l) => l.title.trim() && l.url.trim()),
              })
            }
            className="rounded-lg bg-foreground px-3 py-1.5 text-sm font-medium text-background disabled:opacity-50"
          >
            {busy ? "Saving…" : "Save"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-lg border border-border px-3 py-1.5 text-sm text-foreground"
          >
            Cancel
          </button>
        </div>
      </div>
    );
  }

  const hasBranding = branding.tagline || branding.links.length > 0;
  if (!hasBranding && !isOwner) return null;

  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div className="min-w-0">
        {branding.tagline && (
          <p className="text-sm text-muted-foreground">{branding.tagline}</p>
        )}
        {branding.links.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {branding.links.map((l) => (
              <a
                key={l.url}
                href={l.url}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-full border border-border px-3 py-1 text-xs text-foreground hover:border-border-hover"
              >
                {l.title}
              </a>
            ))}
          </div>
        )}
        {!hasBranding && isOwner && (
          <p className="text-sm text-muted-foreground/70">No branding set yet.</p>
        )}
      </div>
      {isOwner && (
        <button
          type="button"
          onClick={onEdit}
          className="shrink-0 rounded-full border border-border px-3 py-1 text-xs text-foreground hover:border-border-hover"
        >
          Edit
        </button>
      )}
    </div>
  );
}
