"use client";

/**
 * BuilderBio — renders the builder's vision/bio on /profile/[walletAddress]
 * and, for the signed-in owner of that wallet, provides an inline edit
 * form.
 *
 * The edit affordance only appears when the connected Privy wallet matches
 * the page's walletAddress. Server enforces the same check via Privy JWT
 * in PATCH /api/v1/users/me/bio, so the UI gate is a hint — not a
 * security boundary.
 */

import { useCallback, useState } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { FiEdit2, FiX } from "react-icons/fi";

type Props = {
  walletAddress: string;
  initialBio: string | null;
};

const MAX_LEN = 500;

export default function BuilderBio({ walletAddress, initialBio }: Props) {
  const { user, authenticated, getAccessToken } = usePrivy();
  const connectedWallet = user?.wallet?.address?.toLowerCase();
  const isOwner =
    authenticated &&
    !!connectedWallet &&
    connectedWallet === walletAddress.toLowerCase();

  const [bio, setBio] = useState<string | null>(initialBio);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(initialBio ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startEdit = useCallback(() => {
    setDraft(bio ?? "");
    setEditing(true);
    setError(null);
  }, [bio]);

  const cancel = () => {
    setEditing(false);
    setError(null);
  };

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const token = await getAccessToken();
      const res = await fetch("/api/v1/users/me/bio", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ bio: draft }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      setBio(data.user?.bio ?? null);
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  }

  // Non-owner view: bio is there, render it plainly; not there, render nothing.
  if (!isOwner && !bio) return null;

  if (!isOwner && bio) {
    return (
      <p className="text-muted-foreground text-sm max-w-2xl mt-3 whitespace-pre-wrap">
        {bio}
      </p>
    );
  }

  // Owner view
  if (editing) {
    return (
      <div className="mt-3 max-w-2xl">
        <textarea
          rows={3}
          maxLength={MAX_LEN}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="What are you building? Write your vision in a few sentences."
          className="w-full px-4 py-3 rounded-2xl border border-border bg-background text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:border-gray-400 resize-none"
        />
        <div className="flex items-center justify-between mt-2">
          <span className="text-[10px] text-muted-foreground">
            {draft.length} / {MAX_LEN}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={cancel}
              className="px-4 py-2 rounded-full border border-border text-sm font-medium hover:border-border-hover transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void save()}
              className="px-4 py-2 rounded-full bg-foreground text-background text-sm font-semibold disabled:opacity-50 transition-opacity"
            >
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </div>
        {error ? <p className="text-xs text-red-500 mt-2">{error}</p> : null}
      </div>
    );
  }

  return (
    <div className="mt-3 max-w-2xl group/bio">
      {bio ? (
        <p className="text-muted-foreground text-sm whitespace-pre-wrap inline">
          {bio}
        </p>
      ) : (
        <p className="text-muted-foreground text-sm italic inline">
          Add a short description of what you're building.
        </p>
      )}
      <button
        type="button"
        onClick={startEdit}
        className="ml-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
        title={bio ? "Edit bio" : "Add bio"}
      >
        <FiEdit2 className="w-3 h-3" />
        {bio ? "Edit" : "Add bio"}
      </button>
    </div>
  );
}

// Unused — kept here so the import surface matches future usage when we
// also want a dedicated close button in the edit form for mobile.
void FiX;
