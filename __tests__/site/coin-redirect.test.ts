import { describe, it, expect, vi, afterEach } from "vitest";

vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
import { GET } from "@/app/coin/[id]/route";

const ADDR = "0x" + "aB".repeat(20);
const call = (id: string) =>
  GET(new Request(`https://tokens.fun/coin/${id}`), { params: Promise.resolve({ id }) });
const earnkit = (body: unknown, status = 200) =>
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status })));
const toHome = (res: Response) => {
  expect(res.status).toBe(307);
  expect(new URL(res.headers.get("location")!).pathname).toBe("/");
};

describe("old /coin/<address> links", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("(a) a builder token goes to its EarnKit page, case-insensitive", async () => {
    earnkit([{ coin: ADDR.toLowerCase(), symbol: "MEAL", page: "https://earnkit.com/maya" }]);
    const res = await call(ADDR);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("https://earnkit.com/maya");
  });

  it("(a) unknown and malformed addresses go to /", async () => {
    earnkit([{ coin: "0x" + "1".repeat(40), page: "https://earnkit.com/x" }]);
    toHome(await call(ADDR));
    toHome(await call("nope"));
    toHome(await call("0x123"));
  });

  it("(a) EarnKit down (error status or network failure) goes to /, never 500", async () => {
    earnkit({}, 500);
    toHome(await call(ADDR));
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down"); }));
    toHome(await call(ADDR));
  });

  it("goes to the public home even when the request arrives on the internal host", async () => {
    earnkit([]);
    const res = await GET(new Request(`https://localhost:8080/coin/${ADDR}`), { params: Promise.resolve({ id: ADDR }) });
    expect(res.headers.get("location")).toBe("https://tokens.fun/");
  });
});
