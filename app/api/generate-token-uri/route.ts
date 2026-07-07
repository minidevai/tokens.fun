import { NextRequest, NextResponse } from "next/server";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";
import { uploadJsonToIPFS, uploadFileToIPFS, ipfsToHttp } from "@/lib/ipfs/upload";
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
    // Prefer a direct CID. For a plain http(s) URL, pin it to IPFS so the
    // on-chain metadata references a permanent asset (matches the web flow).
    let imageRef: string;
    let displayImageUrl: string | undefined;

    if (imageCID) {
      imageRef = `ipfs://${imageCID}`;
      displayImageUrl = ipfsToHttp(imageRef);
    } else if (imageUrl && imageUrl.startsWith("ipfs://")) {
      imageRef = imageUrl;
      displayImageUrl = ipfsToHttp(imageUrl);
    } else if (imageUrl) {
      try {
        const imgRes = await fetch(imageUrl, { signal: AbortSignal.timeout(20_000) });
        if (!imgRes.ok) throw new Error(`fetch returned ${imgRes.status}`);
        const contentType = imgRes.headers.get("content-type") || "image/png";
        const buffer = Buffer.from(await imgRes.arrayBuffer());
        const pinnedCID = await uploadFileToIPFS(buffer, `${symbol.toUpperCase()}-image`, contentType);
        imageRef = `ipfs://${pinnedCID}`;
        displayImageUrl = ipfsToHttp(imageRef);
      } catch (pinErr) {
        // Non-fatal: reference the URL directly rather than fail the launch.
        console.warn("[generate-token-uri] image pin failed, referencing URL directly:", pinErr);
        imageRef = imageUrl;
        displayImageUrl = imageUrl;
      }
    } else {
      imageRef = "";
    }

    const metadata: Record<string, string> = {
      name,
      symbol: symbol.toUpperCase(),
      image: imageRef,
      ...(description ? { description } : {}),
    };

    console.log(`[generate-token-uri] metadata:`, JSON.stringify(metadata));

    const metadataCID = await uploadJsonToIPFS(metadata, `${symbol.toUpperCase()}-metadata.json`);

    console.log(`[generate-token-uri] tokenUri: ipfs://${metadataCID}`);

    return NextResponse.json({
      tokenUri: `ipfs://${metadataCID}`,
      imageUrl: displayImageUrl,
    });
  } catch (error) {
    console.error("[generate-token-uri] Error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to generate token URI" },
      { status: 500 }
    );
  }
}
