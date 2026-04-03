import { NextRequest, NextResponse } from "next/server";
import { timingSafeCompare } from "@/lib/auth/timingSafeCompare";
import { uploadFileToIPFS, uploadJsonToIPFS } from "@/lib/ipfs/upload";

const DEPLOY_API_KEY = process.env.DEPLOY_API_KEY || "";

export async function POST(request: NextRequest) {
  const authHeader = request.headers.get("authorization");
  const apiKey = authHeader?.replace("Bearer ", "");

  if (!apiKey || !DEPLOY_API_KEY || !timingSafeCompare(apiKey, DEPLOY_API_KEY)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { name?: string; symbol?: string; description?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { name, symbol, description } = body;

  if (!name || !symbol) {
    return NextResponse.json({ error: "name and symbol are required" }, { status: 400 });
  }

  const ticker = symbol.toUpperCase();

  try {
    // 1. Fetch the generated token image from the existing /api/token-image endpoint
    const baseUrl = new URL(request.url).origin;
    const imageUrl = `${baseUrl}/api/token-image?ticker=${encodeURIComponent(ticker)}`;
    const imageRes = await fetch(imageUrl, { signal: AbortSignal.timeout(10_000) });

    if (!imageRes.ok) {
      throw new Error(`Failed to fetch token image: ${imageRes.status}`);
    }

    const imageBuffer = Buffer.from(await imageRes.arrayBuffer());

    // 2. Upload image to IPFS
    const imageCID = await uploadFileToIPFS(imageBuffer, `${ticker}-image.png`, "image/png");

    // 3. Build and upload metadata JSON
    const metadata: Record<string, string> = {
      name,
      symbol: ticker,
      image: `ipfs://${imageCID}`,
      ...(description ? { description } : {}),
    };

    const metadataCID = await uploadJsonToIPFS(metadata, `${ticker}-metadata.json`);

    return NextResponse.json({ tokenUri: `ipfs://${metadataCID}` });
  } catch (error) {
    console.error("[generate-token-uri] Error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to generate token URI" },
      { status: 500 }
    );
  }
}
