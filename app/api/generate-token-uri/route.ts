import { NextRequest, NextResponse } from "next/server";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";
import { uploadJsonToCloudinary } from "@/lib/upload/cloudinary";
import { timingSafeCompare } from "@/lib/auth/timingSafeCompare";

const DEPLOY_API_KEY = process.env.DEPLOY_API_KEY || "";

export async function POST(request: NextRequest) {
  // Dual auth: server-to-server callers (e.g. tokens-fun-xbot) send the
  // shared DEPLOY_API_KEY; browser callers send a Privy JWT.
  const authHeader = request.headers.get("authorization");
  const bearer = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : "";
  const isApiKeyAuth =
    !!bearer && !!DEPLOY_API_KEY && timingSafeCompare(bearer, DEPLOY_API_KEY);

  if (!isApiKeyAuth) {
    const verifiedUser = await verifyPrivyToken(authHeader);
    if (!verifiedUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  let body: {
    name?: string;
    symbol?: string;
    description?: string;
    imageCID?: string; // IPFS CID of already-uploaded image
    imageUrl?: string; // Fallback: download from URL and reference
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { name, symbol, description, imageCID, imageUrl } = body;

  if (!name || !symbol) {
    return NextResponse.json({ error: "name and symbol are required" }, { status: 400 });
  }

  if (!imageCID && !imageUrl) {
    return NextResponse.json({ error: "imageCID or imageUrl is required" }, { status: 400 });
  }

  try {
    // Reference the image directly by URL — an https (Cloudinary) URL is preferred;
    // a legacy ipfs:// CID is still honored. No re-pinning: the metadata JSON is
    // hosted on Cloudinary and the tokenURI is its https URL.
    const imageRef = imageUrl || (imageCID ? `ipfs://${imageCID}` : "");

    const metadata: Record<string, string> = {
      name,
      symbol: symbol.toUpperCase(),
      image: imageRef,
      ...(description ? { description } : {}),
    };

    const base = symbol.toLowerCase().replace(/[^a-z0-9-]/g, "") || "token";
    const tokenUri = await uploadJsonToCloudinary(metadata, `${base}-metadata`);

    console.log(`[generate-token-uri] tokenUri: ${tokenUri}`);

    return NextResponse.json({
      tokenUri,
      imageUrl: imageRef,
    });
  } catch (error) {
    console.error("[generate-token-uri] Error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to generate token URI" },
      { status: 500 }
    );
  }
}
