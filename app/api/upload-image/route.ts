import { NextRequest, NextResponse } from "next/server";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";
import { uploadFileToIPFS, uploadJsonToIPFS, ipfsToHttp } from "@/lib/ipfs/upload";

// Simple rate limiting (in-memory, resets on server restart)
const uploadRateLimit = new Map<string, { count: number; resetAt: number }>();
const MAX_UPLOADS_PER_HOUR = 10;

function getClientIp(request: NextRequest): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    || request.headers.get("x-real-ip")
    || "unknown";
}

export async function POST(request: NextRequest) {
  try {
    // Authentication
    const verifiedUser = await verifyPrivyToken(request.headers.get("authorization"));
    if (!verifiedUser) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    // Rate limiting
    const clientIp = getClientIp(request);
    const now = Date.now();
    const rateData = uploadRateLimit.get(clientIp);

    if (rateData) {
      if (now < rateData.resetAt) {
        if (rateData.count >= MAX_UPLOADS_PER_HOUR) {
          return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
        }
        rateData.count++;
      } else {
        uploadRateLimit.set(clientIp, { count: 1, resetAt: now + 3600000 });
      }
    } else {
      uploadRateLimit.set(clientIp, { count: 1, resetAt: now + 3600000 });
    }

    const formData = await request.formData();
    const file = formData.get("file") as File;

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    // Validate file type
    const allowedTypes = ["image/jpeg", "image/png", "image/gif", "image/webp"];
    if (!allowedTypes.includes(file.type)) {
      return NextResponse.json({ error: "File must be an image (JPEG, PNG, GIF, or WebP)" }, { status: 400 });
    }

    // Validate file size (max 5MB)
    if (file.size > 5 * 1024 * 1024) {
      return NextResponse.json({ error: "File size must be less than 5MB" }, { status: 400 });
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    // Get token name/symbol from form data for metadata JSON
    const tokenName = formData.get("name") as string || "";
    const tokenSymbol = formData.get("symbol") as string || "";

    // Upload image to IPFS
    const imageCID = await uploadFileToIPFS(buffer, `${tokenSymbol || "token"}-image`, file.type);

    // Build metadata JSON with IPFS image reference
    const metadata: Record<string, string> = {
      name: tokenName,
      symbol: tokenSymbol,
      image: `ipfs://${imageCID}`,
    };
    const metadataCID = await uploadJsonToIPFS(metadata, `${tokenSymbol || "token"}-metadata.json`);
    const tokenURI = `ipfs://${metadataCID}`;

    // Display URL via Pinata gateway
    const displayUrl = ipfsToHttp(`ipfs://${imageCID}`);

    return NextResponse.json({
      success: true,
      url: displayUrl, // for UI display
      tokenURI, // for on-chain DERC20 tokenURI
      imageCID,
      metadataCID,
    });
  } catch (error) {
    console.error("Image upload error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Upload failed" },
      { status: 500 }
    );
  }
}
