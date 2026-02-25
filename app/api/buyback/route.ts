import { NextRequest, NextResponse } from "next/server";
import { BUYBACK_CONFIG, validateBuybackConfig } from "@/lib/config/buybackConfig";
import { checkAndExecuteBuyback } from "@/lib/services/buybackService";

/**
 * MINI Token Buyback and Burn API
 * 
 * This endpoint is called by Vercel Cron to execute the daily buyback.
 * Schedule: Daily at 9 AM EST (14:00 UTC)
 * 
 * The buyback only executes if:
 * 1. WETH balance in buyback wallet >= $100 USD (configurable)
 * 2. Valid CRON_SECRET is provided (for security)
 * 
 * Flow:
 * 1. Check WETH balance in buyback wallet
 * 2. Fetch ETH/USD price from Coingecko
 * 3. If value >= threshold, swap WETH for MINI
 * 4. Transfer all MINI to burn address (0x...dEaD)
 */

export async function GET(request: NextRequest) {
  console.log("[Buyback API] Received buyback request");

  // Verify cron authentication
  // Vercel Cron sends CRON_SECRET in Authorization header
  const authHeader = request.headers.get("authorization");
  const cronSecret = authHeader?.replace("Bearer ", "");

  // Also check for x-vercel-cron-signature header (Vercel's built-in cron auth)
  const vercelCronHeader = request.headers.get("x-vercel-cron-signature");

  if (!cronSecret && !vercelCronHeader) {
    console.log("[Buyback API] Missing authentication");
    return NextResponse.json(
      { error: "Unauthorized", message: "Missing authentication" },
      { status: 401 }
    );
  }

  // Validate CRON_SECRET if provided
  if (cronSecret && cronSecret !== BUYBACK_CONFIG.cronSecret) {
    console.log("[Buyback API] Invalid CRON_SECRET");
    return NextResponse.json(
      { error: "Unauthorized", message: "Invalid CRON_SECRET" },
      { status: 401 }
    );
  }

  // Validate configuration before proceeding
  const configValidation = validateBuybackConfig();
  if (!configValidation.valid) {
    console.error("[Buyback API] Configuration errors:", configValidation.errors);
    return NextResponse.json(
      {
        error: "Configuration error",
        message: "Buyback is not properly configured",
        details: configValidation.errors,
      },
      { status: 503 }
    );
  }

  try {
    // Execute buyback
    const result = await checkAndExecuteBuyback();

    if (result.success) {
      if (result.skipped) {
        console.log("[Buyback API] Buyback skipped:", result.reason);
        return NextResponse.json({
          success: true,
          skipped: true,
          reason: result.reason,
          wethBalance: result.wethBalance,
          wethValueUsd: result.wethValueUsd,
          threshold: BUYBACK_CONFIG.minValueUsd,
        });
      }

      console.log("[Buyback API] Buyback completed successfully");
      return NextResponse.json({
        success: true,
        message: "Buyback and burn completed successfully",
        wethBalance: result.wethBalance,
        wethValueUsd: result.wethValueUsd,
        miniReceived: result.miniReceived,
        miniBurned: result.miniBurned,
        transactions: {
          swap: result.swapTxHash
            ? `https://basescan.org/tx/${result.swapTxHash}`
            : null,
          burn: result.burnTxHash
            ? `https://basescan.org/tx/${result.burnTxHash}`
            : null,
        },
      });
    } else {
      console.error("[Buyback API] Buyback failed:", result.error);
      return NextResponse.json(
        {
          success: false,
          error: result.error,
          wethBalance: result.wethBalance,
          wethValueUsd: result.wethValueUsd,
        },
        { status: 500 }
      );
    }
  } catch (error) {
    console.error("[Buyback API] Unexpected error:", error);
    return NextResponse.json(
      {
        error: "Internal server error",
        message: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}

// POST endpoint for manual triggering (same logic as GET)
export async function POST(request: NextRequest) {
  return GET(request);
}
