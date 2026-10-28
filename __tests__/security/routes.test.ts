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
  it("exposes only the routes EarnKit needs", () => {
    // Adding a route is a deliberate change: put it here with the reason it exists.
    expect(routes(apiDir).sort()).toEqual(["check-ticker", "v1/deploy"]);
  });

  it("/coin/[id] exists outside app/api and exports only GET", () => {
    const src = readFileSync(resolve(__dirname, "../../app/coin/[id]/route.ts"), "utf8");
    const exported = [...src.matchAll(/export\s+(?:async\s+)?(?:function|const|let)\s+(\w+)/g)].map((m) => m[1]);
    expect(exported).toEqual(["GET"]);
    expect(src).not.toMatch(/export\s*\{/);
  });

  it("check-ticker needs EarnKit's key", () => {
    const src = readFileSync(join(apiDir, "check-ticker/route.ts"), "utf8");
    expect(src).toMatch(/if \(!deployCaller\(request\.headers\.get\("authorization"\)\)\)/);
  });
});
