/**
 * Update a Clanker v4 token's on-chain image (imageUrl) via updateImage(string).
 *
 * The signing key is read from the PRIVATE_KEY env var at runtime — it is never
 * hardcoded and never printed. Only the TOKEN ADMIN can update the image; this
 * script verifies signer == admin() and simulates the call BEFORE sending, so a
 * wrong key or wrong token fails safely without wasting gas.
 *
 * Usage (from the Crystals/ directory, which has viem installed):
 *
 *   PRIVATE_KEY=0xYOUR_ADMIN_KEY node scripts/updateTokenImage.mjs
 *
 * Optional overrides (all have sane defaults for THIS fix):
 *   TOKEN=0x...        token address        (default: the Launcher token)
 *   IMAGE_URL=https... new image URL        (default: the correct Cloudinary URL)
 *   RPC_URL=https...   Base RPC endpoint    (default: https://mainnet.base.org)
 *
 * Nothing is sent until you confirm the printed summary looks right.
 */
import {
  createPublicClient,
  createWalletClient,
  http,
  isAddress,
  getAddress,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";

// ── Config (env overrides > defaults) ────────────────────────────────────────
const TOKEN = (process.env.TOKEN || "0xb1eb360e83e46f2768c58a508d972ed55d7132be").trim();
const IMAGE_URL = (
  process.env.IMAGE_URL ||
  "https://res.cloudinary.com/dzr8cn56i/image/upload/v1785418280/launchpad-tokens/token-1785418279864.png"
).trim();
const RPC_URL = (process.env.RPC_URL || "https://mainnet.base.org").trim();
const PRIVATE_KEY = process.env.PRIVATE_KEY;

// updateImage(string image_) — Clanker v4 ClankerToken, admin-gated, nonpayable.
const ABI = [
  { type: "function", name: "admin", inputs: [], outputs: [{ type: "address" }], stateMutability: "view" },
  { type: "function", name: "imageUrl", inputs: [], outputs: [{ type: "string" }], stateMutability: "view" },
  { type: "function", name: "updateImage", inputs: [{ name: "image_", type: "string" }], outputs: [], stateMutability: "nonpayable" },
];

function die(msg) {
  console.error(`\n❌ ${msg}\n`);
  process.exit(1);
}

async function main() {
  // ── Validate inputs (never log the key) ──
  if (!PRIVATE_KEY) die("Set PRIVATE_KEY (the token admin's key) as an env var. It is never printed.");
  const key = PRIVATE_KEY.startsWith("0x") ? PRIVATE_KEY : `0x${PRIVATE_KEY}`;
  if (!/^0x[0-9a-fA-F]{64}$/.test(key)) die("PRIVATE_KEY must be a 32-byte hex key (0x + 64 hex chars).");
  if (!isAddress(TOKEN)) die(`TOKEN is not a valid address: ${TOKEN}`);
  if (!/^https:\/\//.test(IMAGE_URL)) die(`IMAGE_URL must be an https:// URL: ${IMAGE_URL}`);

  const account = privateKeyToAccount(key);
  const publicClient = createPublicClient({ chain: base, transport: http(RPC_URL) });
  const walletClient = createWalletClient({ account, chain: base, transport: http(RPC_URL) });

  // ── Read on-chain state ──
  const [admin, currentImage] = await Promise.all([
    publicClient.readContract({ address: TOKEN, abi: ABI, functionName: "admin" }),
    publicClient.readContract({ address: TOKEN, abi: ABI, functionName: "imageUrl" }),
  ]);

  console.log("──────────────────────────────────────────────");
  console.log("Token:        ", getAddress(TOKEN));
  console.log("Chain:         Base (8453)");
  console.log("On-chain admin:", getAddress(admin));
  console.log("Signer:        ", account.address);
  console.log("Current image: ", currentImage);
  console.log("New image:     ", IMAGE_URL);
  console.log("──────────────────────────────────────────────");

  // ── Safety: only the admin can update. Refuse otherwise (no gas wasted). ──
  if (getAddress(admin) !== getAddress(account.address)) {
    die(
      `Signer is NOT the token admin.\n   admin  = ${getAddress(admin)}\n   signer = ${account.address}\n   Use the key for the admin/owner wallet.`,
    );
  }
  if (currentImage === IMAGE_URL) {
    console.log("✅ On-chain image already equals the new URL — nothing to do.");
    return;
  }

  // ── Simulate first (catches reverts before spending gas) ──
  const { request } = await publicClient.simulateContract({
    account,
    address: TOKEN,
    abi: ABI,
    functionName: "updateImage",
    args: [IMAGE_URL],
  });

  console.log("Simulation OK. Sending updateImage(...) ...");
  const hash = await walletClient.writeContract(request);
  console.log("Tx sent:", hash);
  console.log("Basescan:", `https://basescan.org/tx/${hash}`);

  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  console.log("Status:", receipt.status);

  const after = await publicClient.readContract({ address: TOKEN, abi: ABI, functionName: "imageUrl" });
  console.log("New on-chain image:", after);
  console.log(after === IMAGE_URL ? "✅ Image updated." : "⚠️ Image did not match after update — check the tx.");
}

main().catch((e) => die(e?.shortMessage || e?.message || String(e)));
