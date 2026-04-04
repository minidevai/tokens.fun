import { NextRequest, NextResponse } from "next/server";
import { timingSafeCompare } from "@/lib/auth/timingSafeCompare";
import { uploadJsonToIPFS } from "@/lib/ipfs/upload";

const DEPLOY_API_KEY = process.env.DEPLOY_API_KEY || "";
const APP_URL = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL || "";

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

  // Use the origin from the request as fallback so it always resolves correctly
  const baseUrl = APP_URL || new URL(request.url).origin;
  const imageUrl = `${baseUrl}/api/token-image?ticker=${encodeURIComponent(ticker)}`;

  try {
    const metadata: Record<string, string> = {
      name,
      symbol: ticker,
      image: imageUrl,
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
