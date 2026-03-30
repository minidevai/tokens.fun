import { createHash, timingSafeEqual } from "crypto";

/**
 * Constant-time string comparison to prevent timing side-channel attacks.
 *
 * Both inputs are SHA-256 hashed before comparison so that:
 * 1. The buffers are always the same length (equal-length requirement of timingSafeEqual).
 * 2. The actual secret length is not leaked through the comparison path.
 *
 * Use this everywhere a secret or API key is compared with ===.
 */
export function timingSafeCompare(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}
