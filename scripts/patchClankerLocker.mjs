#!/usr/bin/env node
/**
 * Rewrite Robinhood's LP locker inside clanker-sdk.
 *
 * WHY THIS EXISTS
 * ---------------
 * Clanker migrated Robinhood's LP locker on-chain at block 31083629 on the
 * factory 0xD3f2cC1731b7Fd17f28798835C2E02f0a1839A94:
 *
 *   locker 0x290F73…B5Bc99 + both hooks -> enabled = false   (the SDK's value)
 *   locker 0xE4910b…34A09  + both hooks -> enabled = true    (the live value)
 *
 * clanker-sdk@4.2.18 — the latest published release — still ships the disabled
 * address, so EVERY Robinhood deploy reverts with LockerNotEnabled(). The address
 * is a private module constant, duplicated across the root and /v4 bundles, and
 * `clanker-sdk/v4` exports only `Clanker` and `encodeFeeConfig` — there is no
 * override API. Patching at install time is the only way to unblock Robinhood
 * without forking the package.
 *
 * This is a TEMPORARY fork of a dependency on a money path. Delete it the moment
 * Clanker publishes a release containing the new address — the script tells you
 * when that happens by reporting every file as already patched.
 *
 * Safety: lib/launch/lockerGuard.ts verifies against the chain at deploy time, so
 * if Clanker migrates again this fails with a real diagnosis instead of the SDK's
 * generic "Something went wrong".
 */
import { readdirSync, readFileSync, writeFileSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";

export const OLD_ROBINHOOD_LOCKER = "0x290F735F63824BB5836cDe24a35F5103A5B5Bc99";
export const NEW_ROBINHOOD_LOCKER = "0xE4910b09709423aFafD995dD76D8A81CF9134A09";

/**
 * Patch one file's contents.
 *
 * `alreadyPatched` distinguishes "nothing to do, we're correct" from "this file
 * mentions neither address" — the second means the SDK changed shape and the
 * patch may no longer apply, which must not be mistaken for success.
 */
export function patchContents(contents) {
  const old = new RegExp(OLD_ROBINHOOD_LOCKER, "gi");
  const matches = contents.match(old);
  if (matches?.length) {
    return {
      contents: contents.replace(old, NEW_ROBINHOOD_LOCKER),
      replaced: matches.length,
      alreadyPatched: false,
    };
  }
  return {
    contents,
    replaced: 0,
    alreadyPatched: contents.toLowerCase().includes(NEW_ROBINHOOD_LOCKER.toLowerCase()),
  };
}

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(js|mjs|cjs)$/.test(entry)) out.push(p);
  }
  return out;
}

function main() {
  const root = join(process.cwd(), "node_modules", "clanker-sdk", "dist");
  if (!existsSync(root)) {
    console.log("[patch-clanker] clanker-sdk not installed, nothing to do");
    return;
  }
  let files = 0;
  let replaced = 0;
  let satisfied = 0;
  for (const file of walk(root)) {
    const before = readFileSync(file, "utf-8");
    const r = patchContents(before);
    if (r.replaced) {
      writeFileSync(file, r.contents);
      files += 1;
      replaced += r.replaced;
    } else if (r.alreadyPatched) {
      satisfied += 1;
    }
  }

  if (replaced) {
    console.log(
      `[patch-clanker] Robinhood locker -> ${NEW_ROBINHOOD_LOCKER} ` +
        `(${replaced} occurrence(s) in ${files} file(s))`,
    );
  } else if (satisfied) {
    console.log(
      "[patch-clanker] already correct — if clanker-sdk now ships the enabled " +
        "locker upstream, delete scripts/patchClankerLocker.mjs and its postinstall hook",
    );
  } else {
    // Loud, but not fatal: a failed install blocks deploys on every chain, and
    // Base/Arbitrum are unaffected by this. The deploy-time guard catches it.
    console.warn(
      "[patch-clanker] WARNING: neither the old nor the new Robinhood locker was " +
        "found in clanker-sdk. The SDK layout changed — Robinhood deploys may " +
        "revert with LockerNotEnabled(). Re-check scripts/patchClankerLocker.mjs.",
    );
  }
}

// Only run when executed directly, so importing it in tests is side-effect free.
if (process.argv[1] && process.argv[1].endsWith("patchClankerLocker.mjs")) main();
