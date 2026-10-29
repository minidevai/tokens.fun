import { afterEach, describe, expect, it, vi } from "vitest";
import { deployCaller } from "../deployKey";

describe("deployCaller (EarnKit only)", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("accepts EarnKit's key and nothing else, the retired main key included", () => {
    vi.stubEnv("DEPLOY_API_KEY", "main-key-123");
    vi.stubEnv("EARNKIT_DEPLOY_API_KEY", "earnkit-key-456");
    expect(deployCaller("Bearer earnkit-key-456")).toBe("earnkit");
    expect(deployCaller("Bearer main-key-123")).toBeNull();
    expect(deployCaller("Bearer nope")).toBeNull();
    expect(deployCaller(null)).toBeNull();
    expect(deployCaller("earnkit-key-456")).toBeNull();
  });

  it("an unset EarnKit key never matches, not even an empty bearer", () => {
    vi.stubEnv("EARNKIT_DEPLOY_API_KEY", "");
    expect(deployCaller("Bearer ")).toBeNull();
    expect(deployCaller("Bearer x")).toBeNull();
  });
});
