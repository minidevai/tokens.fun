import { NextRequest, NextResponse } from "next/server";
import { getSocialProfile } from "@/lib/social-profile";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const farcasterUsername = searchParams.get("farcasterUsername");
    const twitterHandle = searchParams.get("twitterHandle");

    if (!farcasterUsername && !twitterHandle) {
      return NextResponse.json(
        { error: "Either farcasterUsername or twitterHandle is required" },
        { status: 400 }
      );
    }

    const result = await getSocialProfile(farcasterUsername, twitterHandle);

    if (!result) {
      return NextResponse.json(
        { success: false, error: "No profiles found" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      data: result,
    });
  } catch (error) {
    console.error("[social-profile] Error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to fetch profile" },
      { status: 500 }
    );
  }
}
