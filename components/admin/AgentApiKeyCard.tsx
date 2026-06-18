"use client";

import { useState } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { FiCopy } from "react-icons/fi";
import { IoCheckmarkOutline } from "react-icons/io5";

/**
 * Create a fresh skill API key bound to THIS agent's coin — the recovery path
 * when the original key (from the Capabilities step) is lost or never saved.
 * The key is scoped server-side so apps built with it stay tracked to the agent
 * and route x402 to its split. Shown once.
 */
export default function AgentApiKeyCard({
  tokenAddress,
}: {
  tokenAddress: string;
}) {
  const { getAccessToken } = usePrivy();
  const [creating, setCreating] = useState(false);
  const [key, setKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const createKey = async () => {
    setCreating(true);
    setError(null);
    try {
      const token = await getAccessToken();
      const res = await fetch(`/api/coin/${tokenAddress}/agent-key`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (!res.ok || !data.key) {
        setError(data.error || "Failed to create key");
        return;
      }
      setKey(data.key);
    } catch {
      setError("Network error — please try again");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="rounded-3xl border border-border bg-background p-6">
      <h2 className="text-lg font-bold text-foreground">Agent API key</h2>
      <p className="text-sm text-muted-foreground mt-1">
        Lost or never saved your key? Create a new one — it&apos;s bound to this
        agent, so apps it builds stay tracked here and route revenue to the
        split.
      </p>

      {key ? (
        <div className="mt-4 rounded-2xl border border-primary/40 bg-primary/5 p-4 space-y-2">
          <p className="text-xs font-semibold text-primary uppercase tracking-wide">
            Copy it now — it won&apos;t be shown again
          </p>
          <div className="flex items-center gap-2 p-3 bg-background border border-border rounded-xl">
            <code className="text-xs font-mono text-foreground truncate flex-1">
              {key}
            </code>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(key).catch(() => {});
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="text-muted-foreground hover:text-foreground"
              aria-label="Copy key"
            >
              {copied ? (
                <IoCheckmarkOutline className="w-4 h-4 text-primary" />
              ) : (
                <FiCopy className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={createKey}
          disabled={creating}
          className="mt-4 w-full py-3 bg-primary text-primary-foreground rounded-full font-semibold disabled:opacity-50 hover:bg-primary-hover transition-colors cursor-pointer"
        >
          {creating ? "Creating…" : "Create agent key"}
        </button>
      )}
      {error && <p className="text-xs text-red-500 mt-2">{error}</p>}
    </div>
  );
}
