"use client";

/**
 * EditAppModal — edits an existing token_apps row in place. Which fields
 * are editable depends on the app's source:
 *   • external: name, description, imageUrl, url
 *   • minidev : name, description, imageUrl (url is managed by the build
 *     pipeline; PATCH rejects url changes for minidev apps server-side)
 */

import { useCallback, useState } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { FiX } from "react-icons/fi";
import type { TokenAppSummary } from "@/components/TokenAppsGallery";

type Props = {
  tokenAddress: string;
  app: TokenAppSummary;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
};

export default function EditAppModal({
  tokenAddress,
  app,
  onClose,
  onSaved,
}: Props) {
  const { getAccessToken, authenticated } = usePrivy();
  const [name, setName] = useState(app.name);
  const [description, setDescription] = useState(app.description ?? "");
  const [imageUrl, setImageUrl] = useState(app.imageUrl ?? "");
  const [url, setUrl] = useState(app.url);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isMinidev = app.source === "minidev";

  const authedFetch = useCallback(
    async (u: string, init?: RequestInit) => {
      const token = authenticated ? await getAccessToken() : null;
      const headers = new Headers(init?.headers);
      headers.set("Content-Type", "application/json");
      if (token) headers.set("Authorization", `Bearer ${token}`);
      return fetch(u, { ...init, headers });
    },
    [authenticated, getAccessToken],
  );

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    // Only send changed fields to the server. The PATCH handler rejects the
    // request if no editable fields are provided, so avoid that when the
    // form hasn't changed.
    const body: Record<string, string | null> = {};
    if (name.trim() !== app.name) body.name = name.trim();
    if (description.trim() !== (app.description ?? "")) {
      body.description = description.trim() || null;
    }
    if (imageUrl.trim() !== (app.imageUrl ?? "")) {
      body.imageUrl = imageUrl.trim() || null;
    }
    if (!isMinidev && url.trim() !== app.url) {
      body.url = url.trim();
    }

    if (Object.keys(body).length === 0) {
      setSubmitting(false);
      onClose();
      return;
    }

    try {
      const res = await authedFetch(
        `/api/v1/coin/${tokenAddress}/apps/${app.id}`,
        {
          method: "PATCH",
          body: JSON.stringify(body),
        },
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save");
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
          <h2 className="text-lg font-semibold text-foreground">Edit app</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-full hover:bg-secondary transition-colors cursor-pointer"
            aria-label="Close"
          >
            <FiX />
          </button>
        </header>

        <form onSubmit={submit} className="p-5 space-y-3">
          <Field label="App name" required>
            <input
              type="text"
              required
              maxLength={255}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-4 py-3 rounded-xl border border-border bg-secondary text-foreground text-sm focus:outline-none focus:border-gray-400"
            />
          </Field>
          <Field
            label="App URL"
            hint={
              isMinidev
                ? "Managed by minidev's build pipeline — not editable here."
                : "Must be https:// or http://"
            }
          >
            <input
              type="url"
              disabled={isMinidev}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className="w-full px-4 py-3 rounded-xl border border-border bg-secondary text-foreground text-sm focus:outline-none focus:border-gray-400 disabled:opacity-60"
            />
          </Field>
          <Field label="Image URL" hint="Optional.">
            <input
              type="url"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              className="w-full px-4 py-3 rounded-xl border border-border bg-secondary text-foreground text-sm focus:outline-none focus:border-gray-400"
            />
          </Field>
          <Field label="Description" hint="Optional.">
            <textarea
              rows={2}
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-4 py-3 rounded-xl border border-border bg-secondary text-foreground text-sm focus:outline-none focus:border-gray-400 resize-none"
            />
          </Field>
          {error ? <p className="text-xs text-red-500">{error}</p> : null}
          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-3 rounded-full border border-border text-sm font-medium hover:border-border-hover transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 py-3 rounded-full bg-foreground text-background text-sm font-semibold disabled:opacity-50 transition-opacity cursor-pointer"
            >
              {submitting ? "Saving…" : "Save"}
            </button>
          </div>
        </form>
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
