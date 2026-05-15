"use client";

import React, { useState, useCallback } from "react";
import { FaRegCopy, FaCheck, FaTrash } from "react-icons/fa";
import { usePrivy } from "@privy-io/react-auth";
import { Dialog, DialogContent, DialogTrigger } from "../ui/dialog";
import ConnectWalletButton from "../ConnectWallet";

const GITHUB_LINK = "https://github.com/minidevai/minidev-skills";

interface KeyMeta {
  id: string;
  keyPrefix: string;
  name: string | null;
  isActive: boolean;
  lastUsedAt: string | null;
  createdAt: string;
}

export function SkillButton() {
  const { authenticated, login, getAccessToken } = usePrivy();

  const [open, setOpen] = useState(false);
  const [keys, setKeys] = useState<KeyMeta[]>([]);
  const [loadingKeys, setLoadingKeys] = useState(false);
  const [creating, setCreating] = useState(false);
  const [revoking, setRevoking] = useState<Set<string>>(new Set());
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [revealedKeyId, setRevealedKeyId] = useState<string | null>(null);
  const [copiedGithub, setCopiedGithub] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchKeys = useCallback(async () => {
    if (!authenticated) return;
    setLoadingKeys(true);
    setError(null);
    try {
      const token = await getAccessToken();
      const res = await fetch("/api/minidev/keys", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setKeys(data.keys ?? []);
      }
    } catch {
      // non-fatal — keys list stays empty
    } finally {
      setLoadingKeys(false);
    }
  }, [authenticated, getAccessToken]);

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) {
      fetchKeys();
    } else {
      // Dismiss any revealed key when dialog closes
      setRevealedKey(null);
      setRevealedKeyId(null);
      setError(null);
    }
  };

  const handleCreate = async () => {
    if (!authenticated) {
      login();
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const token = await getAccessToken();
      const res = await fetch("/api/minidev/keys", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to create key");
        return;
      }
      setRevealedKey(data.key);
      setRevealedKeyId(data.id);
      // Add the new key to the list as metadata
      setKeys((prev) => [
        {
          id: data.id,
          keyPrefix: data.keyPrefix,
          name: null,
          isActive: true,
          lastUsedAt: null,
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
    } catch {
      setError("Network error — please try again");
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (keyId: string) => {
    setRevoking((prev) => new Set(prev).add(keyId));
    setError(null);
    try {
      const token = await getAccessToken();
      const res = await fetch(`/api/minidev/keys/${keyId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setKeys((prev) => prev.filter((k) => k.id !== keyId));
        if (revealedKeyId === keyId) {
          setRevealedKey(null);
          setRevealedKeyId(null);
        }
      } else {
        const data = await res.json();
        setError(data.error ?? "Failed to revoke key");
      }
    } catch {
      setError("Network error — please try again");
    } finally {
      setRevoking((prev) => {
        const next = new Set(prev);
        next.delete(keyId);
        return next;
      });
    }
  };

  const copyText = async (text: string, setter: (v: boolean) => void) => {
    try {
      await navigator.clipboard.writeText(text);
      setter(true);
      setTimeout(() => setter(false), 2000);
    } catch {}
  };

  const dismissRevealedKey = () => {
    setRevealedKey(null);
    setRevealedKeyId(null);
    setCopiedKey(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <div className="hidden min-[1100px]:flex px-4 md:px-5 py-2 md:py-2.5 min-h-[40px] md:min-h-[44px] rounded-full md:border md:border-border md:hover:border-border-hover transition-all duration-200 md:text-sm font-medium items-center gap-2 cursor-pointer">
          <span>Skill</span>
        </div>
        <div className="flex text-xl min-[1100px]:hidden hover:text-muted-foreground cursor-pointer">
          Skill
        </div>
      </DialogTrigger>

      <DialogContent className="max-w-2xl bg-background p-0 overflow-hidden border border-border rounded-[3rem] shadow-2xl flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="bg-background px-8 py-6 border-b border-border">
          <h2 className="text-xl font-bold text-foreground">Add Skill</h2>
        </div>

        {/* Body */}
        <div className="p-8 overflow-y-auto scrollbar-hide flex-1 bg-background space-y-8">
          <p className="text-foreground leading-relaxed">
            Connect tokens.fun to your AI agent or coding assistant.
          </p>

          {/* Step 1: Add Skill */}
          <div className="space-y-4">
            <span className="text-primary text-xs font-bold uppercase tracking-widest">
              Step 1 — Add Skill
            </span>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Add the tokens.fun skill to your agent.
            </p>
            <div className="relative group p-4 bg-background border border-border rounded-2xl text-sm text-subtle-foreground overflow-hidden">
              <div className="overflow-x-auto custom-scrollbar pr-10">
                <code className="whitespace-nowrap">{GITHUB_LINK}</code>
              </div>
              <button
                onClick={() => copyText(GITHUB_LINK, setCopiedGithub)}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-lg bg-background border border-border hover:border-primary hover:text-primary transition-all duration-200"
                title="Copy link"
              >
                {copiedGithub ? (
                  <FaCheck className="w-3.5 h-3.5 text-primary" />
                ) : (
                  <FaRegCopy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* Step 2: API Key */}
          <div className="space-y-4">
            <span className="text-primary text-xs font-bold uppercase tracking-widest">
              Step 2 — API Key
            </span>

            {/* Revealed key — shown once after creation */}
            {revealedKey && (
              <div className="rounded-2xl border border-primary/40 bg-primary/5 p-4 space-y-3">
                <p className="text-xs font-semibold text-primary uppercase tracking-wide">
                  Copy your key now — it won&apos;t be shown again
                </p>
                <div className="relative">
                  <div className="p-3 bg-background border border-border rounded-xl text-sm font-mono text-foreground overflow-x-auto pr-12">
                    {revealedKey}
                  </div>
                  <button
                    onClick={() => copyText(revealedKey, setCopiedKey)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-lg bg-background border border-border hover:border-primary hover:text-primary transition-all duration-200"
                    title="Copy key"
                  >
                    {copiedKey ? (
                      <FaCheck className="w-3.5 h-3.5 text-primary" />
                    ) : (
                      <FaRegCopy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
                <button
                  onClick={dismissRevealedKey}
                  className="text-xs text-muted-foreground hover:text-foreground underline"
                >
                  I&apos;ve saved it — dismiss
                </button>
              </div>
            )}

            {/* Error */}
            {error && (
              <p className="text-xs text-red-500 bg-red-50 rounded-xl px-4 py-3">
                {error}
              </p>
            )}

            {/* Create button */}
            {!authenticated ? (
              <ConnectWalletButton variant="primary" />
            ) : (
              <button
                onClick={handleCreate}
                disabled={creating}
                className="w-full py-3 bg-primary text-background rounded-full font-medium hover:bg-primary-hover transition-colors flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {creating ? (
                  "Creating..."
                ) : (
                  <>
                    <svg
                      className="w-5 h-5"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M12 4v16m8-8H4"
                      />
                    </svg>
                    Create New API Key
                  </>
                )}
              </button>
            )}

            {/* Existing keys */}
            {authenticated && (
              <div className="space-y-2">
                {loadingKeys ? (
                  <p className="text-xs text-muted-foreground py-2">
                    Loading keys…
                  </p>
                ) : keys.length > 0 ? (
                  <>
                    <p className="text-xs text-muted-foreground font-medium uppercase tracking-wide">
                      Your keys
                    </p>
                    <ul className="space-y-2">
                      {keys.map((k) => (
                        <li
                          key={k.id}
                          className="flex items-center justify-between gap-3 px-4 py-3 bg-background/80 border border-border rounded-2xl"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <code className="text-sm font-mono text-foreground shrink-0">
                              {k.keyPrefix}…
                            </code>
                            {k.name && (
                              <span className="text-xs text-muted-foreground truncate">
                                {k.name}
                              </span>
                            )}
                          </div>
                          <button
                            onClick={() => handleRevoke(k.id)}
                            disabled={revoking.has(k.id)}
                            className="shrink-0 p-2 rounded-lg text-muted-foreground hover:text-red-500 hover:bg-red-50 border border-transparent hover:border-red-200 transition-all duration-200 disabled:opacity-40 disabled:cursor-not-allowed"
                            title="Revoke key"
                          >
                            {revoking.has(k.id) ? (
                              <span className="text-xs">…</span>
                            ) : (
                              <FaTrash className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}
              </div>
            )}

            {/* Usage hint */}
            <div className="bg-gray-50 rounded-xl p-4">
              <p className="text-xs text-subtle-foreground">
                <strong>Usage:</strong> Include your API key in requests as{" "}
                <code className="bg-accent px-1 py-0.5 rounded text-xs">
                  Authorization: Bearer mk_xxx...
                </code>
              </p>
              {/* <a
                href="/api/v1"
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-primary hover:text-primary-hover mt-2 inline-block"
              >
                View API Documentation →
              </a> */}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
