"use client";

/**
 * AppGoLiveForm — client form for the per-app go-live flow.
 *
 * Loads the required keys for this specific minidev project, renders an
 * input per key, submits to the per-app go-live endpoint
 * (/api/v1/coin/[tokenAddress]/apps/[appId]/go-live), and polls for
 * completion.
 *
 * This mirrors the logic in the existing IdeaGoLiveForm inside
 * /coin/[id]/go-live/page.tsx. We intentionally duplicate rather than
 * extract so the legacy token-primary flow stays untouched and battle-
 * tested; the two flows can diverge later without risk.
 */

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import { FaCircleNotch, FaCheckCircle } from "react-icons/fa";

type RequiredKey = {
  envVarName: string;
  displayName: string;
  description: string;
  isPublic: boolean;
  steps: string[];
};

type Props = {
  tokenAddress: string;
  appId: string;
  appName: string;
  minidevProjectId: string;
  tokenAdmin: string | null;
  initiallyBuilding?: boolean;
};

export default function AppGoLiveForm({
  tokenAddress,
  appId,
  appName,
  minidevProjectId,
  tokenAdmin,
  initiallyBuilding,
}: Props) {
  const router = useRouter();
  const { getAccessToken } = usePrivy();
  const { wallets } = useWallets();

  // Surface the wrong-wallet state explicitly so the creator understands why
  // they can't submit. We gate by originalAdmin (or tokenAdmin fallback) —
  // matches what requireTokenCreator enforces server-side.
  const externalWallet =
    wallets.find(
      (w) =>
        tokenAdmin &&
        w.address.toLowerCase() === tokenAdmin.toLowerCase() &&
        w.walletClientType !== "privy",
    ) ?? wallets.find((w) => w.walletClientType !== "privy");
  const isCorrectWallet =
    !tokenAdmin ||
    !externalWallet ||
    externalWallet.address.toLowerCase() === tokenAdmin.toLowerCase();

  const [requiredKeys, setRequiredKeys] = useState<RequiredKey[]>([]);
  const [keyValues, setKeyValues] = useState<Record<string, string>>({});
  const [loadingKeys, setLoadingKeys] = useState(true);
  const [submitting, setSubmitting] = useState(!!initiallyBuilding);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  // Fetch required keys by piggybacking on the existing /api/idea-status
  // endpoint. It returns requiredKeys for a minidev project_id regardless of
  // whether the project is the token's primary or a secondary app.
  useEffect(() => {
    (async () => {
      try {
        const authToken = await getAccessToken();
        const res = await fetch(
          `/api/idea-status?projectId=${encodeURIComponent(minidevProjectId)}`,
          {
            headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
          },
        );
        const data = await res.json();
        const keys: RequiredKey[] = data.requiredKeys || [];
        setRequiredKeys(keys);
        const initial: Record<string, string> = {};
        for (const k of keys) initial[k.envVarName] = "";
        setKeyValues(initial);
      } catch {
        setError("Failed to load required keys");
      } finally {
        setLoadingKeys(false);
      }
    })();
  }, [minidevProjectId, getAccessToken]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isCorrectWallet) return;

    const missing = requiredKeys.filter(
      (k) => !keyValues[k.envVarName]?.trim(),
    );
    if (missing.length > 0) {
      setError(`Missing: ${missing.map((k) => k.displayName).join(", ")}`);
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const authToken = await getAccessToken();
      const res = await fetch(
        `/api/v1/coin/${tokenAddress}/apps/${appId}/go-live`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          },
          body: JSON.stringify({ apiKeys: keyValues }),
        },
      );

      const data = await res.json().catch(() => ({}));
      if (!res.ok && res.status !== 202) {
        setError(data.error || "Failed to go live. Please try again.");
        setSubmitting(false);
        return;
      }

      // Poll the public apps endpoint for this token; when our app's
      // minidevBuildStatus flips to 'live' (or isLive goes true via the
      // webhook write to url + isLive), redirect to /app/[appId].
      const started = Date.now();
      const TIMEOUT_MS = 5 * 60 * 1000;
      const INTERVAL_MS = 5000;

      while (Date.now() - started < TIMEOUT_MS) {
        await new Promise((r) => setTimeout(r, INTERVAL_MS));
        try {
          const auth2 = await getAccessToken();
          const sres = await fetch(`/api/v1/coin/${tokenAddress}/apps`, {
            headers: auth2 ? { Authorization: `Bearer ${auth2}` } : {},
            cache: "no-store",
          });
          if (!sres.ok) continue;
          const sjson = await sres.json();
          const match = (sjson.apps || []).find(
            (a: { id: string; minidevBuildStatus?: string | null }) =>
              a.id === appId,
          );
          // Only treat `live` as success. `completed` is the pre-live
          // finished-build state (matches the legacy token flow in
          // /coin/[id]/go-live — see its polling loop). isLive=true OR
          // status==="live" means minidev has flipped the deployment onto
          // the creator's own keys.
          const reachedLive =
            match &&
            (match.minidevBuildStatus === "live" || match.isLive === true);
          if (reachedLive) {
            setSuccess(true);
            setTimeout(() => {
              router.push(`/app/${appId}`);
            }, 1200);
            return;
          }
          if (match && match.minidevBuildStatus === "failed") {
            setError("Build failed during go-live. Try again.");
            setSubmitting(false);
            return;
          }
        } catch {
          // swallow — keep polling until timeout
        }
      }

      setError(
        "The deploy is taking longer than expected. It may still finish — check back on the app page in a minute.",
      );
      setSubmitting(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Go-live failed");
      setSubmitting(false);
    }
  }

  if (loadingKeys) {
    return (
      <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
        <FaCircleNotch className="animate-spin" /> Loading required keys…
      </div>
    );
  }

  if (success) {
    return (
      <div className="text-center">
        <FaCheckCircle className="w-10 h-10 mx-auto text-green-500 mb-3" />
        <p className="text-sm font-semibold text-foreground">
          {appName} is live.
        </p>
        <p className="text-xs text-muted-foreground mt-1">Redirecting…</p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="w-full max-w-lg space-y-4">
      {!isCorrectWallet ? (
        <div className="rounded-2xl border border-yellow-200 bg-yellow-50 p-4 text-xs text-yellow-900">
          Connect the wallet{" "}
          <span className="font-mono">
            {tokenAdmin?.slice(0, 6)}…{tokenAdmin?.slice(-4)}
          </span>{" "}
          to submit keys for this app. The current wallet doesn't match.
        </div>
      ) : null}

      {requiredKeys.length === 0 ? (
        <div className="rounded-2xl border border-border bg-background p-4 text-sm text-muted-foreground">
          This app doesn't require any external API keys. Submit to deploy it
          under your own project.
        </div>
      ) : (
        requiredKeys.map((k) => (
          <div key={k.envVarName} className="space-y-1.5">
            <label className="block">
              <span className="text-xs font-medium text-muted-foreground">
                {k.displayName}{" "}
                {k.isPublic ? (
                  <span className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    public
                  </span>
                ) : null}
              </span>
              {k.description ? (
                <span className="block text-[10px] text-muted-foreground mt-0.5">
                  {k.description}
                </span>
              ) : null}
              <input
                type={k.isPublic ? "text" : "password"}
                value={keyValues[k.envVarName] ?? ""}
                onChange={(e) =>
                  setKeyValues((prev) => ({
                    ...prev,
                    [k.envVarName]: e.target.value,
                  }))
                }
                className="w-full mt-2 px-4 py-3 rounded-xl border border-border bg-secondary text-foreground text-sm focus:outline-none focus:border-gray-400"
                placeholder={k.isPublic ? "public value" : "paste secret value"}
                autoComplete="off"
                spellCheck={false}
              />
            </label>
            {k.steps?.length ? (
              <details className="text-[10px] text-muted-foreground">
                <summary className="cursor-pointer">How to get this</summary>
                <ol className="list-decimal list-inside space-y-0.5 mt-1">
                  {k.steps.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ol>
              </details>
            ) : null}
          </div>
        ))
      )}

      {error ? <p className="text-xs text-red-500">{error}</p> : null}

      <button
        type="submit"
        disabled={submitting || !isCorrectWallet}
        className="w-full py-3 rounded-full bg-foreground text-background text-sm font-semibold disabled:opacity-50 transition-opacity flex items-center justify-center gap-2"
      >
        {submitting ? (
          <>
            <FaCircleNotch className="animate-spin" /> Deploying…
          </>
        ) : (
          "Go Live"
        )}
      </button>

      <p className="text-[10px] text-muted-foreground text-center">
        Deploy can take a couple of minutes. You'll be redirected to the app
        page once it's live.
      </p>
    </form>
  );
}
