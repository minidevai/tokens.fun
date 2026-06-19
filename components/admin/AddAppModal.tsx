"use client";

/**
 * AddAppModal — two-tab modal for attaching a new app to a token.
 *
 *   • External — creator pastes a url + name. Single POST, instant.
 *   • Build with minidev — creator writes a prompt + name. POSTs with
 *     type=minidev; response includes a projectId; we poll the build status
 *     until preview_ready OR a timeout. On timeout the row still exists and
 *     will surface as "Building…" on the admin list; the webhook will flip
 *     it when the build finishes.
 */

import { useCallback, useState } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { FiX } from "react-icons/fi";

type Props = {
  tokenAddress: string;
  onClose: () => void;
  onAdded: () => void | Promise<void>;
  // Agents only build apps — hides the External (paste-URL) tab.
  buildOnly?: boolean;
};

type Tab = "external" | "minidev";

export default function AddAppModal({
  tokenAddress,
  onClose,
  onAdded,
  buildOnly = false,
}: Props) {
  const { getAccessToken, authenticated } = usePrivy();
  const [tab, setTab] = useState<Tab>(buildOnly ? "minidev" : "external");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [buildStatus, setBuildStatus] = useState<string | null>(null);

  // External form state
  const [extName, setExtName] = useState("");
  const [extUrl, setExtUrl] = useState("");
  const [extImage, setExtImage] = useState("");
  const [extDesc, setExtDesc] = useState("");

  // Minidev form state
  const [mdName, setMdName] = useState("");
  const [mdPrompt, setMdPrompt] = useState("");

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

  async function submitExternal(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await authedFetch(`/api/v1/coin/${tokenAddress}/apps`, {
        method: "POST",
        body: JSON.stringify({
          type: "external",
          name: extName.trim(),
          url: extUrl.trim(),
          imageUrl: extImage.trim() || undefined,
          description: extDesc.trim() || undefined,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      await onAdded();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add app");
    } finally {
      setSubmitting(false);
    }
  }

  async function submitMinidev(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    setBuildStatus("queuing");
    try {
      const res = await authedFetch(`/api/v1/coin/${tokenAddress}/apps`, {
        method: "POST",
        body: JSON.stringify({
          type: "minidev",
          name: mdName.trim(),
          prompt: mdPrompt.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          data.error || data.message || `minidev accept failed (${res.status})`,
        );
      }
      // Build has been accepted. The admin list will show the placeholder
      // row with status=building. We close the modal now; the creator can
      // refresh or wait for the webhook to flip it to preview_ready.
      setBuildStatus("building");
      await onAdded();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start build");
      setBuildStatus(null);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div
        className="absolute inset-0 bg-black/40"
        onClick={onClose}
        aria-hidden
      />
      <div className="relative w-full max-w-xl bg-background rounded-[2.5rem] border border-border shadow-xl">
        <header className="flex items-center justify-between p-5 border-b border-border">
          <h2 className="text-lg font-semibold text-foreground">Add an app</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-full hover:bg-secondary transition-colors"
            aria-label="Close"
          >
            <FiX />
          </button>
        </header>

        <div className="p-5">
          {!buildOnly && (
            <div role="tablist" className="flex gap-2 mb-5">
              <button
                role="tab"
                aria-selected={tab === "external"}
                onClick={() => setTab("external")}
                className={`px-4 py-2 rounded-full border text-sm font-medium transition-colors ${
                  tab === "external"
                    ? "bg-foreground text-background border-text"
                    : "bg-background text-foreground border-border hover:border-border-hover"
                }`}
              >
                I already have an app
              </button>
              <button
                role="tab"
                aria-selected={tab === "minidev"}
                onClick={() => setTab("minidev")}
                className={`px-4 py-2 rounded-full border text-sm font-medium transition-colors ${
                  tab === "minidev"
                    ? "bg-foreground text-background border-text"
                    : "bg-background text-foreground border-border hover:border-border-hover"
                }`}
              >
                Build with minidev
              </button>
            </div>
          )}

          {tab === "external" ? (
            <form onSubmit={submitExternal} className="space-y-3">
              <Field label="App name" required>
                <input
                  type="text"
                  required
                  maxLength={255}
                  value={extName}
                  onChange={(e) => setExtName(e.target.value)}
                  placeholder="e.g. Earny"
                  className="w-full px-4 py-3 rounded-xl border border-border bg-secondary text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:border-gray-400"
                />
              </Field>
              <Field
                label="App URL"
                required
                hint="Must be https:// or http://"
              >
                <input
                  type="url"
                  required
                  value={extUrl}
                  onChange={(e) => setExtUrl(e.target.value)}
                  placeholder="https://yourapp.example"
                  className="w-full px-4 py-3 rounded-xl border border-border bg-secondary text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:border-gray-400"
                />
              </Field>
              <Field
                label="Image URL"
                hint="Optional. Shown as the app card icon."
              >
                <input
                  type="url"
                  value={extImage}
                  onChange={(e) => setExtImage(e.target.value)}
                  placeholder="https://cdn.example.com/icon.png"
                  className="w-full px-4 py-3 rounded-xl border border-border bg-secondary text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:border-gray-400"
                />
              </Field>
              <Field
                label="Description"
                hint="Optional. Shown under the app name."
              >
                <textarea
                  rows={2}
                  maxLength={500}
                  value={extDesc}
                  onChange={(e) => setExtDesc(e.target.value)}
                  placeholder="Short blurb"
                  className="w-full px-4 py-3 rounded-xl border border-border bg-secondary text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:border-gray-400 resize-none"
                />
              </Field>
              {error ? <p className="text-xs text-red-500">{error}</p> : null}
              <button
                type="submit"
                disabled={submitting || !extName.trim() || !extUrl.trim()}
                className="w-full py-3 rounded-full bg-foreground text-background text-sm font-semibold disabled:opacity-50 transition-opacity"
              >
                {submitting ? "Adding…" : "Add app"}
              </button>
            </form>
          ) : (
            <form onSubmit={submitMinidev} className="space-y-3">
              <Field label="App name" required>
                <input
                  type="text"
                  required
                  maxLength={255}
                  value={mdName}
                  onChange={(e) => setMdName(e.target.value)}
                  placeholder="e.g. My New App"
                  className="w-full px-4 py-3 rounded-xl border border-border bg-secondary text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:border-gray-400"
                />
              </Field>
              <Field
                label="What should minidev build?"
                required
                hint="Describe the app. Keep it short — the first version is a fast draft."
              >
                <textarea
                  required
                  rows={5}
                  maxLength={10_000}
                  value={mdPrompt}
                  onChange={(e) => setMdPrompt(e.target.value)}
                  placeholder="A leaderboard that shows on-chain activity for holders of this token..."
                  className="w-full px-4 py-3 rounded-xl border border-border bg-secondary text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:border-gray-400 resize-none"
                />
              </Field>
              {buildStatus === "building" ? (
                <p className="text-xs text-primary">
                  Build started. It will appear in your apps list as "Building…"
                  and update once the preview is ready.
                </p>
              ) : null}
              {error ? <p className="text-xs text-red-500">{error}</p> : null}
              <button
                type="submit"
                disabled={submitting || !mdName.trim() || !mdPrompt.trim()}
                className="w-full py-3 rounded-full bg-foreground text-background text-sm font-semibold disabled:opacity-50 transition-opacity"
              >
                {submitting ? "Starting build…" : "Build with minidev"}
              </button>
              <p className="text-xs text-muted-foreground">
                Rate limit: 3 builds per wallet per 24 hours. Preview uses the
                platform's keys — go live later with your own.
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

function Field({
  label,
  required,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-muted-foreground mb-1.5">
        {label}
        {required ? <span className="text-red-500"> *</span> : null}
      </span>
      {children}
      {hint ? (
        <span className="block text-[10px] text-muted-foreground mt-1">
          {hint}
        </span>
      ) : null}
    </label>
  );
}
