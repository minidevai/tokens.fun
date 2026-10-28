import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "fs";
import { join, relative, resolve } from "path";

const apiDir = resolve(__dirname, "../../app/api");
const routes = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return f === "__tests__" ? [] : routes(p);
    return /^route\.tsx?$/.test(f) ? [relative(apiDir, dir)] : [];
  });

describe("API surface (v3)", () => {
  it("exposes only the routes EarnKit and the claim cron need", () => {
    // Adding a route is a deliberate change: put it here with the reason it exists.
    expect(routes(apiDir).sort()).toEqual(["check-ticker", "cron/collect-clanker-fees", "v1/deploy"]);
  });

  it("the claim cron fails closed without CRON_SECRET", () => {
    const src = readFileSync(join(apiDir, "cron/collect-clanker-fees/route.ts"), "utf8");
    expect(src).toMatch(/if \(!CRON_SECRET\)[\s\S]{0,120}status: 503/);
    expect(src).toMatch(/timingSafeEqual\(auth, `Bearer \$\{CRON_SECRET\}`\)/);
  });

  it("check-ticker needs EarnKit's key", () => {
    const src = readFileSync(join(apiDir, "check-ticker/route.ts"), "utf8");
    expect(src).toMatch(/if \(!deployCaller\(request\.headers\.get\("authorization"\)\)\)/);
  });
});
