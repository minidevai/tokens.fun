"use client";

import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { sortRows, type Row } from "@/lib/home/leaderboard";
import LeaderboardRow, { rowStyle } from "./LeaderboardRow";

export type SortKey = "volume" | "mcap" | "shipping";

const LAUNCH = "https://earnkit.com/?ref=tokensfun";
const TABS: { id: SortKey; label: string }[] = [
  { id: "volume", label: "Volume" },
  { id: "mcap", label: "Mcap" },
  { id: "shipping", label: "Shipping" },
];

function Invite() {
  return (
    <li>
      <div className="lrow" style={{ ...rowStyle, justifyContent: "space-between", flexWrap: "wrap" }}>
        <span style={{ fontSize: 16, fontWeight: 600 }}>Your token could be here.</span>
        <a
          className="btn-primary"
          href={LAUNCH}
          style={{
            flexShrink: 0,
            height: 40,
            padding: "0 18px",
            borderRadius: 999,
            background: "#FFFFFF",
            color: "#0B0C14",
            fontSize: 14,
            fontWeight: 600,
            display: "inline-flex",
            alignItems: "center",
          }}
        >
          Launch yours
        </a>
      </div>
    </li>
  );
}

export default function Leaderboard({ rows, initialSort = "volume" }: { rows: Row[]; initialSort?: SortKey }) {
  const [sort, setSort] = useState<SortKey>(initialSort);
  const sorted = useMemo(() => sortRows(rows, sort), [rows, sort]);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const empty = rows.length === 0;

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = TABS.findIndex((t) => t.id === sort);
    let next = -1;
    if (e.key === "ArrowRight") next = (i + 1) % TABS.length;
    else if (e.key === "ArrowLeft") next = (i - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = TABS.length - 1;
    if (next < 0) return;
    e.preventDefault();
    setSort(TABS[next].id);
    tabRefs.current[next]?.focus();
  };

  return (
    <>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
          gap: 16,
          flexWrap: "wrap",
          padding: "0 8px",
        }}
      >
        <h2 id="leaderboard-title" className="serif" style={{ margin: 0, fontSize: "clamp(40px, 5vw, 56px)", lineHeight: 1 }}>
          Leaderboard
        </h2>
        {!empty && (
          <div
            role="tablist"
            aria-label="Sort by"
            onKeyDown={onKey}
            style={{ display: "inline-flex", gap: 4, padding: 4, borderRadius: 999, background: "#161927" }}
          >
            {TABS.map((t, i) => {
              const on = t.id === sort;
              return (
                <button
                  key={t.id}
                  ref={(el) => {
                    tabRefs.current[i] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={on ? "true" : "false"}
                  aria-controls="leaderboard-rows"
                  tabIndex={on ? 0 : -1}
                  onClick={() => setSort(t.id)}
                  style={{
                    height: 36,
                    padding: "0 16px",
                    border: 0,
                    borderRadius: 999,
                    font: "inherit",
                    fontSize: 14,
                    fontWeight: 600,
                    cursor: "pointer",
                    background: on ? "#FFFFFF" : "transparent",
                    color: on ? "#0B0C14" : "#A8B0CC",
                  }}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <section
        id="leaderboard-rows"
        aria-labelledby="leaderboard-title"
        style={{ borderRadius: 36, background: "#161927", padding: 12, overflowX: "auto" }}
      >
        <ol
          style={{
            listStyle: "none",
            margin: 0,
            padding: 0,
            minWidth: empty ? 0 : 760,
            display: "flex",
            flexDirection: "column",
            gap: 2,
          }}
        >
          {empty ? <Invite /> : sorted.map((r, i) => <LeaderboardRow key={r.address} row={r} rank={i + 1} />)}
        </ol>
      </section>
    </>
  );
}
