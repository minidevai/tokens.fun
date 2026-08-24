import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { eq } from "drizzle-orm";

const MINIDEV_API_URL = process.env.MINIDEV_INTERNAL_API_URL || "https://api.minidev.fun";
const MINIDEV_API_KEY = process.env.MINIDEV_INTERNAL_API_KEY || "";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const contractAddress = searchParams.get("contractAddress");

    if (!contractAddress) {
      return NextResponse.json(
        { error: "contractAddress parameter is required" },
        { status: 400 }
      );
    }

    const tokens = await db
      .select({ minidevIdeaId: deployedTokens.minidevIdeaId })
      .from(deployedTokens)
      .where(eq(deployedTokens.tokenAddress, contractAddress.toLowerCase()))
      .limit(1);

    if (tokens.length === 0 || !tokens[0].minidevIdeaId) {
      return NextResponse.json({ status: "not_started" });
    }

    const ideaId = tokens[0].minidevIdeaId;

    const res = await fetch(`${MINIDEV_API_URL}/api/internal/build-status/${ideaId}`, {
      headers: {
        "x-internal-api-key": MINIDEV_API_KEY,
      },
      cache: "no-store",
    });

    if (!res.ok) {
      const text = await res.text();
      console.error("Minidev build-status error:", text.slice(0, 200));
      return NextResponse.json(
        { error: "Failed to fetch build status from minidev" },
        { status: res.status }
      );
    }

    const raw = await res.json();

    console.log("[build-status] minidev response:", JSON.stringify(raw));

    // Normalise: minidev uses `buildStatus`, expose as `status` for the frontend
    const normalised = {
      ...raw,
      status: raw.status ?? raw.buildStatus ?? "pending",
    };

    // Persist appUrl to DB when build completes so future page loads skip polling
    if (normalised.status === "completed" && normalised.appUrl) {
      try {
        await db.update(deployedTokens)
          .set({ appUrl: normalised.appUrl })
          .where(eq(deployedTokens.tokenAddress, contractAddress.toLowerCase()));
      } catch (dbErr) {
        console.error("Failed to save appUrl to DB:", dbErr);
      }
    }

    return NextResponse.json(normalised);
  } catch (error) {
    console.error("Failed to fetch build status:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to fetch build status" },
      { status: 500 }
    );
  }
}
