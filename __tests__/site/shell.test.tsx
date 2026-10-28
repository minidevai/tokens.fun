import { describe, it, expect } from "vitest";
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
