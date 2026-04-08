/**
 * IPFS Upload via Pinata
 *
 * Handles uploading token images and metadata to IPFS for Doppler's DERC20 tokenURI.
 * Doppler requires tokenURI to point to an IPFS-hosted JSON with an `image` field
 * that also points to a valid IPFS CID.
 *
 * Flow:
 *   1. Upload image file → get IPFS CID for image
 *   2. Build metadata JSON (name, description, image CID, socials)
 *   3. Upload metadata JSON → get IPFS CID for metadata
 *   4. Use metadata CID as tokenURI in deployment
 */

const PINATA_JWT = process.env.PINATA_JWT;
const PINATA_GATEWAY = process.env.PINATA_GATEWAY || "https://amber-effective-salamander-525.mypinata.cloud";

if (!PINATA_JWT) {
  console.warn("Warning: PINATA_JWT not set. IPFS uploads will not function.");
}

interface TokenMetadataJson {
  name: string;
  symbol: string;
  description?: string;
  image: string; // ipfs://QmXXX...
  external_url?: string;
  attributes?: Array<{ trait_type: string; value: string }>;
  // Doppler-compatible social fields
  x?: string;
  telegram?: string;
  farcaster?: string;
  discord?: string;
}

/**
 * Upload a file buffer to IPFS via Pinata.
 * Returns the IPFS CID.
 */
export async function uploadFileToIPFS(
  fileBuffer: Buffer,
  fileName: string,
  mimeType: string = "image/png"
): Promise<string> {
  if (!PINATA_JWT) {
    throw new Error("PINATA_JWT not configured");
  }

  const formData = new FormData();
  const blob = new Blob([new Uint8Array(fileBuffer)], { type: mimeType });
  formData.append("file", blob, fileName);

  const response = await fetch("https://api.pinata.cloud/pinning/pinFileToIPFS", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${PINATA_JWT}`,
    },
    body: formData,
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Pinata upload failed: ${response.status} ${error}`);
  }

  const result = await response.json();
  return result.IpfsHash as string;
}

/**
 * Upload a JSON object to IPFS via Pinata.
 * Returns the IPFS CID.
 */
export async function uploadJsonToIPFS(
  json: object,
  name: string = "metadata.json"
): Promise<string> {
  if (!PINATA_JWT) {
    throw new Error("PINATA_JWT not configured");
  }

  const response = await fetch("https://api.pinata.cloud/pinning/pinJSONToIPFS", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${PINATA_JWT}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      pinataContent: json,
      pinataMetadata: { name },
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Pinata JSON upload failed: ${response.status} ${error}`);
  }

  const result = await response.json();
  return result.IpfsHash as string;
}

/**
 * Build and upload complete token metadata to IPFS.
 *
 * 1. Upload the image buffer → get image CID
 * 2. Build metadata JSON with ipfs:// image reference
 * 3. Upload metadata JSON → get metadata CID
 * 4. Return ipfs://{metadataCID} as the tokenURI
 */
export async function uploadTokenMetadata(options: {
  name: string;
  symbol: string;
  imageBuffer: Buffer;
  imageFileName: string;
  imageMimeType?: string;
  description?: string;
  website?: string;
  twitter?: string;
  telegram?: string;
  farcaster?: string;
  discord?: string;
}): Promise<{ tokenURI: string; imageCID: string; metadataCID: string }> {
  // Step 1: Upload image
  const imageCID = await uploadFileToIPFS(
    options.imageBuffer,
    options.imageFileName,
    options.imageMimeType || "image/png"
  );

  // Step 2: Build metadata
  const metadata: TokenMetadataJson = {
    name: options.name,
    symbol: options.symbol,
    image: `ipfs://${imageCID}`,
  };

  if (options.description) metadata.description = options.description;
  if (options.website) metadata.external_url = options.website;
  if (options.twitter) metadata.x = options.twitter;
  if (options.telegram) metadata.telegram = options.telegram;
  if (options.farcaster) metadata.farcaster = options.farcaster;
  if (options.discord) metadata.discord = options.discord;

  // Step 3: Upload metadata JSON
  const metadataCID = await uploadJsonToIPFS(metadata, `${options.symbol}-metadata.json`);

  return {
    tokenURI: `ipfs://${metadataCID}`,
    imageCID,
    metadataCID,
  };
}

/**
 * Convert an IPFS CID to a gateway URL for display.
 */
export function ipfsToHttp(ipfsUri: string): string {
  if (!ipfsUri) return "";
  if (ipfsUri.startsWith("ipfs://")) {
    const cid = ipfsUri.replace("ipfs://", "");
    // Use public gateway for display URLs — dedicated gateways may require auth
    return `https://gateway.pinata.cloud/ipfs/${cid}`;
  }
  return ipfsUri;
}
