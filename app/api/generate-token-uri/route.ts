import { NextRequest, NextResponse } from "next/server";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";
import { uploadJsonToIPFS } from "@/lib/ipfs/upload";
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
    // Build the image reference — prefer direct CID if available
    const imageRef = imageCID
      ? `ipfs://${imageCID}`
      : imageUrl || "";

    const metadata: Record<string, string> = {
      name,
      symbol: symbol.toUpperCase(),
      image: imageRef,
      ...(description ? { description } : {}),
    };

    console.log(`[generate-token-uri] metadata:`, JSON.stringify(metadata));

    const metadataCID = await uploadJsonToIPFS(metadata, `${symbol.toUpperCase()}-metadata.json`);

    console.log(`[generate-token-uri] tokenUri: ipfs://${metadataCID}`);

    return NextResponse.json({ tokenUri: `ipfs://${metadataCID}` });
  } catch (error) {
    console.error("[generate-token-uri] Error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to generate token URI" },
      { status: 500 }
    );
  }
}
