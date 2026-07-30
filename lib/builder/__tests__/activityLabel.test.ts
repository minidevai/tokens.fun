import { describe, it, expect } from "vitest";
import { activityLabel } from "../activityLabel";

describe("activityLabel", () => {
  it("maps shipped/built work to SHIPPED", () => {
    expect(activityLabel("ship")).toBe("SHIPPED");
    expect(activityLabel("shipped")).toBe("SHIPPED");
    expect(activityLabel("built")).toBe("SHIPPED");
  });

  it("maps a dividend post to OPERATOR DISTRIBUTION and NEVER 'DIVIDEND'", () => {
    expect(activityLabel("dividend")).toBe("OPERATOR DISTRIBUTION");
    expect(activityLabel("dividend")).not.toBe("DIVIDEND");
  });

  it("maps alerts to FAILED and generic updates to MILESTONE", () => {
    expect(activityLabel("alert")).toBe("FAILED");
    expect(activityLabel("update")).toBe("MILESTONE");
  });

  it("maps launched/earned/spent/hired to their labels", () => {
    expect(activityLabel("launched")).toBe("LAUNCHED");
    expect(activityLabel("earned")).toBe("EARNED");
    expect(activityLabel("spent")).toBe("SPENT");
    expect(activityLabel("hired")).toBe("HIRED");
  });

  it("falls back to MILESTONE for unknown kinds (never a raw/invented label)", () => {
    expect(activityLabel("something-weird")).toBe("MILESTONE");
    expect(activityLabel("")).toBe("MILESTONE");
  });
});
