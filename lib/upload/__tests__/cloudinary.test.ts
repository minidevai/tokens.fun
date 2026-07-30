import { describe, it, expect } from "vitest";
import { uniquePublicId } from "@/lib/upload/cloudinary";

// The bug this guards: a non-unique Cloudinary public_id with overwrite:false makes
// Cloudinary RETURN the pre-existing asset instead of storing the new upload, so two
// tokens sharing a prefix (e.g. both symbol "TEST") silently share one image. A random
// suffix makes every upload land as its own asset.
describe("uniquePublicId", () => {
  it("produces a DIFFERENT id on each call for the same prefix (the fix)", () => {
    const a = uniquePublicId("launch-image");
    const b = uniquePublicId("launch-image");
    expect(a).not.toBe(b);
  });

  it("keeps a readable, sanitized slug prefix + random suffix", () => {
    expect(uniquePublicId("LAUNCH-image")).toMatch(/^launch-image-[0-9A-Za-z_-]{10}$/);
  });

  it("sanitizes spaces and symbols", () => {
    expect(uniquePublicId("My Token! $$")).toMatch(/^my-token-[0-9A-Za-z_-]{10}$/);
  });

  it("falls back to 'token' for empty/garbage prefixes", () => {
    expect(uniquePublicId("")).toMatch(/^token-[0-9A-Za-z_-]{10}$/);
    expect(uniquePublicId("$$$")).toMatch(/^token-[0-9A-Za-z_-]{10}$/);
  });

  it("is collision-free across many calls", () => {
    const ids = new Set(Array.from({ length: 500 }, () => uniquePublicId("test-image")));
    expect(ids.size).toBe(500);
  });
});
