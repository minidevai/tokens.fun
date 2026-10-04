import { afterEach, describe, expect, it, vi } from "vitest";
import { deployCaller } from "../deployKey";

describe("deployCaller", () => {
  afterEach(() => vi.unstubAllEnvs());
  const load = async () => deployCaller;

  it("tells the main key and the EarnKit key apart", async () => {
    vi.stubEnv("DEPLOY_API_KEY", "main-key-123");
    vi.stubEnv("EARNKIT_DEPLOY_API_KEY", "earnkit-key-456");
    const deployCaller = await load();
    expect(deployCaller("Bearer main-key-123")).toBe("main");
    expect(deployCaller("Bearer earnkit-key-456")).toBe("earnkit");
    expect(deployCaller("Bearer nope")).toBeNull();
    expect(deployCaller(null)).toBeNull();
    expect(deployCaller("main-key-123")).toBeNull(); // no Bearer prefix
  });

  it("an unset EarnKit key never matches (not even an empty bearer)", async () => {
    vi.stubEnv("DEPLOY_API_KEY", "main-key-123");
    vi.stubEnv("EARNKIT_DEPLOY_API_KEY", "");
    const deployCaller = await load();
    expect(deployCaller("Bearer ")).toBeNull();
    expect(deployCaller("Bearer main-key-123")).toBe("main");
  });
});
