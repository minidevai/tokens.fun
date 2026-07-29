import { describe, it, expect } from "vitest";
import { creatorAttribution, shortenCreatorAddress } from "../creatorAttribution";

describe("creatorAttribution", () => {
  it("prefers a verified handle: 'Created by @handle'", () => {
    expect(creatorAttribution({ handle: "tokensdotfun" })).toBe(
      "Created by @tokensdotfun",
    );
  });

  it("strips a leading @ (and does not double it)", () => {
    expect(creatorAttribution({ handle: "@tokensdotfun" })).toBe(
      "Created by @tokensdotfun",
    );
  });

  it("falls back to a shortened address when the handle is blank/whitespace", () => {
    expect(
      creatorAttribution({
        handle: "   ",
        address: "0x8d884c89b0bb427beee6acad15a8580e2ff63641",
      }),
    ).toBe("Created by 0x8d88...3641");
  });

  it("uses the address when no handle is provided", () => {
    expect(
      creatorAttribution({
        address: "0x8d884c89b0bb427beee6acad15a8580e2ff63641",
      }),
    ).toBe("Created by 0x8d88...3641");
  });

  it("returns 'Created by anon' when neither handle nor address is present", () => {
    expect(creatorAttribution({})).toBe("Created by anon");
  });
});

describe("shortenCreatorAddress", () => {
  it("keeps the 0x prefix + last 4", () => {
    expect(
      shortenCreatorAddress("0x8d884c89b0bb427beee6acad15a8580e2ff63641"),
    ).toBe("0x8d88...3641");
  });
});
