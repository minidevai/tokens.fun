import type { CSSProperties } from "react";
import type { Row } from "@/lib/home/leaderboard";

const MUTED = "#A8B0CC";
const GREEN = "#4ADE80";
const RED = "#FCA5A5";
const DASH = "–";

export function money(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return DASH;
  if (Math.round(n) < 1e3) return `$${Math.round(n)}`;
  const k = Math.round(n / 1e3);
  if (n >= 1e6 || k >= 1000) return `$${(n / 1e6).toFixed(2)}M`;
  return `$${k}K`;
}

export function percent(n: number | null): { text: string; color: string } {
  if (n === null || !Number.isFinite(n)) return { text: DASH, color: MUTED };
  const abs = Math.abs(n).toFixed(1);
  // Anything that rounds to 0.0 reads as flat-positive, never "-0.0%".
  if (n < 0 && abs !== "0.0") return { text: `-${abs}%`, color: RED };
  return { text: `+${abs}%`, color: GREEN };
}

/** The design's avatar fallback tints. */
const TINTS = ["#2D6BE0", "#142159", "#7A3517", "#2A2F45"] as const;

/** A stable tint per token address (case-insensitive), so a row keeps its colour when the order changes. */
export function avatarTint(address: string): string {
  // FNV-1a, then fold the high bits down so the low bits depend on every character.
  let h = 0x811c9dc5;
  for (const c of address.toLowerCase()) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  h ^= h >>> 16;
  return TINTS[(h >>> 0) % TINTS.length];
}

export function band(score: number | null): string {
  if (score === null) return MUTED;
  return score >= 70 ? GREEN : score >= 40 ? "#FDBA74" : RED;
}

const stat: CSSProperties = {
  flexShrink: 0,
  display: "flex",
  flexDirection: "column",
  alignItems: "flex-end",
  gap: 4,
};
const value: CSSProperties = { fontSize: 15, fontWeight: 600 };
const caption: CSSProperties = { fontSize: 12, color: MUTED };
const clip: CSSProperties = { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };

const XIcon = () => (
  <svg aria-hidden="true" width="11" height="11" viewBox="0 0 24 24" fill={MUTED} style={{ flexShrink: 0 }}>
    <path d="M18.9 2H22l-7.6 8.7L23.3 22h-7l-5.5-7.2L4.6 22H1.5l8.1-9.3L1 2h7.2l5 6.6L18.9 2Zm-1.2 18h1.9L7.3 3.9H5.3L17.7 20Z" />
  </svg>
);

export const rowStyle: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 16,
  padding: "14px 18px",
  borderRadius: 24,
};

export default function LeaderboardRow({ row, rank }: { row: Row; rank: number }) {
  const handle = row.handle.replace(/^@+/, "");
  const ticker = row.symbol.replace(/^\$+/, "");
  const initial = (row.name || handle || ticker || "?").trim().charAt(0).toUpperCase() || "?";
  const change = percent(row.change24h);
  return (
    <li>
      <div className="lrow" style={rowStyle}>
        <span className="num" style={{ width: 36, flexShrink: 0, fontSize: 15, fontWeight: 600, color: MUTED }}>
          #{rank}
        </span>
        <a href={row.page} style={{ display: "flex", alignItems: "center", gap: 14, flexGrow: 1, minWidth: 0 }}>
          {row.photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={row.photo}
              alt=""
              width={40}
              height={40}
              loading="lazy"
              referrerPolicy="no-referrer"
              style={{ width: 40, height: 40, borderRadius: 999, objectFit: "cover", display: "block", flexShrink: 0, background: "#1F2336" }}
            />
          ) : (
            <span
              aria-hidden="true"
              style={{
                width: 40,
                height: 40,
                borderRadius: 999,
                background: avatarTint(row.address),
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 16,
                fontWeight: 600,
                flexShrink: 0,
              }}
            >
              {initial}
            </span>
          )}
          <span style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
            <span style={{ fontSize: 16, fontWeight: 600, ...clip }}>{row.name || handle}</span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 13, color: MUTED, minWidth: 0 }}>
              <XIcon />
              <span style={clip}>{`@${handle} · $${ticker}`}</span>
            </span>
          </span>
        </a>
        <span style={{ ...stat, width: 84 }}>
          <span className="num" style={{ ...value, color: change.color }}>{change.text}</span>
          <span style={caption}>24h</span>
        </span>
        <span style={{ ...stat, width: 92 }}>
          <span className="num" style={value}>{money(row.volume24h)}</span>
          <span style={caption}>Volume</span>
        </span>
        <span style={{ ...stat, width: 92 }}>
          <span className="num" style={value}>{money(row.mcap)}</span>
          <span style={caption}>Mcap</span>
        </span>
        <span style={{ ...stat, width: 72 }}>
          <span className="serif num" style={{ fontSize: 30, lineHeight: 1, color: band(row.shipping) }}>
            {row.shipping === null ? DASH : Math.round(row.shipping)}
          </span>
          <span style={caption}>Shipping</span>
        </span>
        <a
          className="quiet"
          href={row.tradeUrl}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            flexShrink: 0,
            height: 40,
            padding: "0 18px",
            borderRadius: 999,
            background: "#1F2336",
            fontSize: 14,
            fontWeight: 600,
            display: "inline-flex",
            alignItems: "center",
          }}
        >
          Trade
        </a>
      </div>
    </li>
  );
}
