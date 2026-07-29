import type { AgentActivityData } from "@/components/coin/AgentActivityPanel";
import { activityLabel, type BuilderEventLabel } from "@/lib/builder/activityLabel";
import TimeAgo from "./TimeAgo";

interface FeedItem {
  id: string;
  label: BuilderEventLabel;
  text: string;
  at: string;
  txHash?: string | null;
}

function explorerTxUrl(chainId: number, hash: string): string | null {
  if (chainId === 8453) return `https://basescan.org/tx/${hash}`;
  return null; // omit the link on chains we can't build a safe URL for
}

/** Public-log kill switch (moderation): hide agent-authored posts when off. */
const PUBLIC_LOG_ON =
  process.env.NEXT_PUBLIC_AGENT_PUBLIC_LOG !== "off";

/**
 * Overview section 3 — one merged operational feed. Combines the derived
 * build/ship activity with the agent's public posts, mapped to the allowed
 * labels (activityLabel, e.g. dividend → OPERATOR DISTRIBUTION, never
 * "Dividend"). Agent prose is rendered as text only (React-escaped; no
 * dangerouslySetInnerHTML) — no chain-of-thought/prompts are ever exposed.
 */
export default function LiveFromBuilder({
  agentActivity,
  chainId,
}: {
  agentActivity?: AgentActivityData;
  chainId: number;
}) {
  const items: FeedItem[] = [];

  for (const e of agentActivity?.activity ?? []) {
    items.push({
      id: `act-${e.id}`,
      label: activityLabel(e.kind),
      text: e.title,
      at: e.at,
    });
  }
  if (PUBLIC_LOG_ON) {
    for (const p of agentActivity?.publicLog ?? []) {
      items.push({
        id: `log-${p.id}`,
        label: activityLabel(p.kind),
        text: p.body,
        at: p.at,
        txHash: p.refTxHash,
      });
    }
  }

  items.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());

  return (
    <section aria-labelledby="live-heading">
      <h2
        id="live-heading"
        className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3"
      >
        Live from Builder
      </h2>

      {items.length === 0 ? (
        <div className="rounded-2xl border border-border bg-background p-5 text-sm text-muted-foreground">
          No activity from Builder yet.
        </div>
      ) : (
        <ul className="space-y-2.5">
          {items.map((it) => {
            const txUrl = it.txHash ? explorerTxUrl(chainId, it.txHash) : null;
            return (
              <li
                key={it.id}
                className="rounded-2xl border border-border bg-background p-4"
              >
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-primary">
                    {it.label}
                  </span>
                  <span className="text-[11px] text-muted-foreground/70">
                    <TimeAgo iso={it.at} prefix="· " />
                  </span>
                </div>
                <p className="text-sm text-foreground break-words">{it.text}</p>
                {txUrl && (
                  <a
                    href={txUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-block text-xs text-primary hover:underline"
                  >
                    View transaction
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
