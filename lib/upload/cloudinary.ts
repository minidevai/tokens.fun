/**
 * Token image + metadata upload via Cloudinary (https), replacing the Pinata/IPFS
 * path that kept hitting plan-usage limits. Clanker stores the tokenURI as a plain
 * string and does not require ipfs:// — an https metadata URL renders correctly in
 * the coin page, GeckoTerminal, and wallets (this was the setup before the Doppler
 * era forced IPFS). Configured from CLOUDINARY_CLOUD_NAME / _API_KEY / _API_SECRET.
 */
import { v2 as cloudinary, type UploadApiResponse } from "cloudinary";
import { nanoid } from "nanoid";

/**
 * Collision-proof Cloudinary public_id from a human prefix + random suffix.
 *
 * ROOT-CAUSE FIX: a NON-unique public_id combined with `overwrite: false` makes
 * Cloudinary RETURN the pre-existing asset (200 OK, its URL) instead of storing
 * the new upload. So two tokens sharing a prefix — e.g. both symbol "TEST", or an
 * agent path that hardcoded "token-image" — would silently share ONE image: the
 * first one uploaded. Every later token inherited that placeholder. The random
 * suffix guarantees each upload lands as its own asset, so no upload can ever be
 * shadowed by an earlier one. (`unique_filename` does NOT help: it is ignored once
 * an explicit `public_id` is set.)
 */
export function uniquePublicId(prefix: string): string {
  const slug =
    (prefix || "token")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "token";
  return `${slug}-${nanoid(10)}`;
}

let configured = false;
function ensureConfig() {
  if (configured) return;
  const cloud_name = process.env.CLOUDINARY_CLOUD_NAME;
  const api_key = process.env.CLOUDINARY_API_KEY;
  const api_secret = process.env.CLOUDINARY_API_SECRET;
  if (!cloud_name || !api_key || !api_secret) {
    throw new Error("Cloudinary is not configured (CLOUDINARY_CLOUD_NAME/_API_KEY/_API_SECRET)");
  }
  cloudinary.config({ cloud_name, api_key, api_secret, secure: true });
  configured = true;
}

function uploadBuffer(buffer: Buffer, options: Record<string, unknown>): Promise<UploadApiResponse> {
  ensureConfig();
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(options, (err, result) => {
      if (err || !result) return reject(err instanceof Error ? err : new Error("Cloudinary upload failed"));
      resolve(result);
    });
    stream.end(buffer);
  });
}

/** Upload a token image; returns its https secure URL. */
export async function uploadImageToCloudinary(
  buffer: Buffer,
  publicId: string,
): Promise<string> {
  // `publicId` is treated as a PREFIX — a random suffix is appended so this upload
  // can never be shadowed by an earlier asset with the same name (see uniquePublicId).
  const res = await uploadBuffer(buffer, {
    folder: "tokens",
    public_id: uniquePublicId(publicId),
    resource_type: "image",
    overwrite: false,
  });
  return res.secure_url;
}

/** Upload the token metadata JSON as a raw file; returns its https secure URL (the tokenURI). */
export async function uploadJsonToCloudinary(
  json: unknown,
  publicId: string,
): Promise<string> {
  const buffer = Buffer.from(JSON.stringify(json), "utf-8");
  const res = await uploadBuffer(buffer, {
    folder: "tokens/metadata",
    // Unique prefix (see uniquePublicId) so two tokens' metadata JSON can't collide
    // and return each other's tokenURI; .json so the URL reads as JSON for indexers.
    public_id: `${uniquePublicId(publicId)}.json`,
    resource_type: "raw",
    overwrite: false,
  });
  return res.secure_url;
}

export interface TokenMetadataUpload {
  tokenURI: string; // https metadata JSON URL
  imageUrl: string; // https image URL
}

/** Upload image + metadata JSON and return the https tokenURI + image URL. */
export async function uploadTokenMetadataToCloudinary(opts: {
  imageBuffer: Buffer;
  name: string;
  symbol: string;
  description?: string;
}): Promise<TokenMetadataUpload> {
  const base = (opts.symbol || "token").toLowerCase().replace(/[^a-z0-9-]/g, "") || "token";
  const imageUrl = await uploadImageToCloudinary(opts.imageBuffer, `${base}-image`);
  const metadata: Record<string, string> = {
    name: opts.name,
    symbol: opts.symbol,
    description: opts.description ?? "",
    image: imageUrl,
  };
  const tokenURI = await uploadJsonToCloudinary(metadata, `${base}-metadata`);
  return { tokenURI, imageUrl };
}
