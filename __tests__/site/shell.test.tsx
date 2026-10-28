import { describe, it, expect, vi } from "vitest";

vi.mock("next/font/local", () => ({ default: () => ({ variable: "v" }) }));
vi.mock("next/script", () => ({ default: () => null }));
import { renderToStaticMarkup } from "react-dom/server";
import Nav from "@/components/site/Nav";
import Footer from "@/components/site/Footer";

describe("app shell", () => {
  it("Nav renders logo, X link and Launch link", () => {
    const html = renderToStaticMarkup(<Nav />);
    expect(html).toContain('alt="tokens.fun"');
    expect(html).toContain("/brand/tokens-white.png");
    expect(html).toMatch(/<a[^>]*href="https:\/\/x\.com\/EarnKitAI"[^>]*aria-label="[^"]+"|<a[^>]*aria-label="[^"]+"[^>]*href="https:\/\/x\.com\/EarnKitAI"/);
    expect(html).toMatch(/href="https:\/\/earnkit\.com\/\?ref=tokensfun"[^>]*>Launch</);
  });
  it("Footer renders Terms and Risk links", () => {
    const html = renderToStaticMarkup(<Footer />);
    expect(html).toMatch(/href="\/terms"[^>]*>Terms</);
    expect(html).toMatch(/href="\/risk-disclosure"[^>]*>Risk</);
  });
  it("never says coin or Buy", () => {
    const html = renderToStaticMarkup(<><Nav /><Footer /></>);
    expect(html).not.toMatch(/coin/i);
    expect(html).not.toMatch(/\bBuy\b/);
  });
});

import { readFileSync } from "fs";
import { metadata } from "@/app/layout";

describe("layout keeps base app id and analytics", () => {
  it("has base:app_id meta", () => {
    expect((metadata.other as Record<string, string>)["base:app_id"]).toBe("6a79acadd198f685bc61e2e7");
  });
  it("includes the gtag id", () => {
    const src = readFileSync("app/layout.tsx", "utf8");
    expect(src).toContain("G-82B1MX4KS6");
  });
});

describe("legal pages share the site OG image", () => {
  it("terms, privacy, risk disclosure and creator agreement use /og.png; the old image is gone", async () => {
    const { existsSync } = await import("fs");
    const { resolve } = await import("path");
    const pages = await Promise.all([
      import("@/app/terms/page"),
      import("@/app/privacy/page"),
      import("@/app/risk-disclosure/page"),
      import("@/app/token-creator-agreement/page"),
    ]);
    for (const { metadata } of pages) {
      expect(metadata.openGraph?.images).toEqual(["/og.png"]);
      expect(metadata.twitter?.images).toEqual(["/og.png"]);
    }
    expect(existsSync(resolve(__dirname, "../../public/og-image.png"))).toBe(false);
  });
});
