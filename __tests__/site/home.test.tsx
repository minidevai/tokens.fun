import { describe, it, expect, vi } from "vitest";

vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
import { renderToStaticMarkup } from "react-dom/server";
import Hero from "@/components/home/Hero";
import Leaderboard from "@/components/home/Leaderboard";
import LeaderboardRow, { avatarTint, money, percent } from "@/components/home/LeaderboardRow";
import type { Row } from "@/lib/home/leaderboard";

const LAUNCH = "https://earnkit.com/?ref=tokensfun";

const row = (over: Partial<Row> = {}): Row => ({
  address: "0x" + "a".repeat(40),
  symbol: "MEAL",
  name: "MealMate",
  handle: "maya",
  photo: "https://pbs.twimg.com/maya.jpg",
  page: "https://earnkit.com/maya",
  shipping: 82,
  change24h: 12.4,
  volume24h: 48200,
  mcap: 410000,
  tradeUrl: "https://app.uniswap.org/swap?chain=base&outputCurrency=0x" + "a".repeat(40),
  ...over,
});

const text = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'").replace(/&amp;/g, "&");

describe("home page", () => {
  it("(a) hero: the line, Launch yours, via EarnKit", () => {
    const html = renderToStaticMarkup(<Hero />);
    expect(html).toContain("Believe in builders.");
    expect(html).toMatch(/href="https:\/\/earnkit\.com\/\?ref=tokensfun"[^>]*>Launch yours</);
    expect(html).toContain('alt="EarnKit"');
    expect(html).toContain("/brand/earnkit-word.png");
    expect(text(html)).not.toMatch(/token/i);
  });

  it("(b) zero rows: one invite row, no table header", () => {
    const html = renderToStaticMarkup(<Leaderboard rows={[]} />);
    expect(html).toContain("Leaderboard");
    expect(html).toContain("Your token could be here.");
    expect(html).toMatch(/<h2[^>]*id="leaderboard-title"/);
    expect(html).toMatch(/<section[^>]*aria-labelledby="leaderboard-title"/);
    expect(html).not.toMatch(/<section[^>]*aria-label=/);
    expect(html).toMatch(new RegExp(`href="${LAUNCH.replace(/[?.]/g, "\\$&")}"[^>]*>Launch yours<`));
    expect(html).not.toContain('role="tablist"');
    expect(html).not.toContain("Trade");
    expect((html.match(/<li/g) || []).length).toBe(1);
  });

  it("(c) a row: rank, photo, name, handle and ticker, values, score, Trade", () => {
    const html = renderToStaticMarkup(<LeaderboardRow row={row()} rank={1} />);
    const t = text(html);
    expect(t).toContain("#1");
    expect(html).toContain('src="https://pbs.twimg.com/maya.jpg"');
    expect(html).toMatch(/href="https:\/\/earnkit\.com\/maya"/);
    expect(t).toContain("MealMate");
    expect(t).toContain("@maya · $MEAL");
    expect(html).toMatch(/color:#4ADE80[^>]*>\+12\.4%</);
    expect(t).toContain("$48K");
    expect(t).toContain("$410K");
    expect(html).toMatch(/>82<\/span><span[^>]*>Shipping</);
    expect(html).toMatch(/<a[^>]*href="https:\/\/app\.uniswap\.org\/swap\?chain=base&amp;outputCurrency=0xa{40}"[^>]*target="_blank"[^>]*rel="noopener noreferrer"[^>]*>Trade</);
    expect(t).not.toMatch(/coin|\bBuy\b|\bbet\b/i);
  });

  it("(c2) missing photo shows the initial on its address's tint", () => {
    const html = renderToStaticMarkup(<LeaderboardRow row={row({ photo: null })} rank={2} />);
    expect(html).not.toContain("<img");
    expect(html).toMatch(new RegExp(`background:${avatarTint(row().address)}[^>]*>M<`));
  });

  it("(c3) the fallback tint varies per row, stable per address, from the design's four", () => {
    const TINTS = ["#2D6BE0", "#142159", "#7A3517", "#2A2F45"];
    const addrs = Array.from({ length: 16 }, (_, i) => "0x" + i.toString(16).repeat(40));
    const seen = new Set(addrs.map(avatarTint));
    expect([...seen].sort()).toEqual([...TINTS].sort());
    const a = "0x" + "aB".repeat(20);
    expect(avatarTint(a)).toBe(avatarTint(a.toLowerCase()));
    const tints = [1, 2, 3, 4].map((n) => {
      const address = "0x" + String(n).repeat(40);
      const html = renderToStaticMarkup(<LeaderboardRow row={row({ photo: null, address })} rank={n} />);
      return html.match(/background:(#[0-9A-F]{6})[^>]*>M</)![1];
    });
    expect(new Set(tints).size).toBeGreaterThan(1);
  });

  it("(d) Mcap reorders; tabs are buttons with aria-selected", () => {
    const rows = [
      row({ symbol: "MEAL", name: "MealMate", volume24h: 48200, mcap: 410000 }),
      row({ symbol: "SHIP", name: "Shipyard", volume24h: 31900, mcap: 1180000, address: "0x" + "b".repeat(40) }),
    ];
    const byVolume = renderToStaticMarkup(<Leaderboard rows={rows} />);
    expect(byVolume.indexOf("MealMate")).toBeLessThan(byVolume.indexOf("Shipyard"));
    expect(byVolume).toMatch(/<button[^>]*role="tab"[^>]*aria-selected="true"[^>]*>Volume</);
    expect(byVolume).toMatch(/<button[^>]*role="tab"[^>]*aria-selected="false"[^>]*>Mcap</);
    const byMcap = renderToStaticMarkup(<Leaderboard rows={rows} initialSort="mcap" />);
    expect(byMcap.indexOf("Shipyard")).toBeLessThan(byMcap.indexOf("MealMate"));
    expect(byMcap).toMatch(/aria-selected="true"[^>]*>Mcap</);
    expect(byMcap).toMatch(/>#1<[\s\S]*Shipyard/);
  });

  it("(e) money and percent formatting", () => {
    expect(money(48200)).toBe("$48K");
    expect(money(410000)).toBe("$410K");
    expect(money(1180000)).toBe("$1.18M");
    expect(money(900)).toBe("$900");
    expect(money(999700)).toBe("$1.00M");
    expect(money(null)).toBe("–");
    expect(money(999.4)).toBe("$999");
    expect(money(999.5)).toBe("$1K");
    expect(money(999.99)).toBe("$1K");
    expect(percent(0)).toEqual({ text: "+0.0%", color: "#4ADE80" });
    expect(percent(-0.04)).toEqual({ text: "+0.0%", color: "#4ADE80" });
    expect(percent(-0)).toEqual({ text: "+0.0%", color: "#4ADE80" });
    expect(percent(-0.05)).toEqual({ text: "-0.1%", color: "#FCA5A5" });
    expect(percent(12.4)).toEqual({ text: "+12.4%", color: "#4ADE80" });
    expect(percent(-3.1)).toEqual({ text: "-3.1%", color: "#FCA5A5" });
    expect(percent(null)).toEqual({ text: "–", color: "#A8B0CC" });
  });

  it("(e2) score bands; null score is muted", () => {
    const s = (shipping: number | null) => renderToStaticMarkup(<LeaderboardRow row={row({ shipping })} rank={1} />);
    expect(s(70)).toMatch(/color:#4ADE80[^>]*>70</);
    expect(s(40)).toMatch(/color:#FDBA74[^>]*>40</);
    expect(s(39)).toMatch(/color:#FCA5A5[^>]*>39</);
    expect(s(null)).toMatch(/color:#A8B0CC[^>]*>–</);
  });
});
