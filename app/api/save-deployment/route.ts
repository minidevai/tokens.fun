import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { deployedTokens, users } from "@/db/schema";
import { nanoid } from "nanoid";
import { eq } from "drizzle-orm";

interface SaveDeploymentRequest {
  tokenAddress: string;
  txHash: string;
  name: string;
  symbol: string;
  deployerAddress: string;
  userWalletAddress: string;
  imageUrl?: string | null;
  description?: string | null;
  socialMediaUrls?: string[] | null;
  contextPlatform?: string | null;
  contextMessageId?: string | null;
  contextUserId?: string | null;
  devBuyEthAmount?: string | null;
  vaultPercentage?: string | null;
  vaultLockupDays?: string | null;
  privyUser?: {
    id: string;
    walletAddress?: string;
    email?: string;
    privyDid?: string;
  };
}

/**
 * Save deployment results to database
 * This endpoint is called after a user successfully deploys a token
 * using their own wallet (client-side deployment)
 */
export async function POST(request: NextRequest) {
  try {
    const body: SaveDeploymentRequest = await request.json();

    // Validate required fields
    if (!body.tokenAddress || !body.txHash || !body.name || !body.symbol || !body.userWalletAddress) {
      return NextResponse.json(
        { error: "Missing required fields" },
        { status: 400 }
      );
    }

    // Get or create user
    let userId: string;

    if (body.privyUser?.id) {
      // Check if user exists by Privy ID
      const existingUser = await db
        .select()
        .from(users)
        .where(eq(users.id, body.privyUser.id))
        .limit(1);

      if (existingUser.length > 0) {
        userId = existingUser[0].id;
        // Update last login
        await db
          .update(users)
          .set({ lastLoginAt: new Date() })
          .where(eq(users.id, userId));
      } else {
        // Check if wallet address already exists (user might have deployed anonymously before)
        const existingByWallet = await db
          .select()
          .from(users)
          .where(eq(users.walletAddress, body.privyUser.walletAddress || body.userWalletAddress))
          .limit(1);

        if (existingByWallet.length > 0) {
          // Update existing user with Privy info
          userId = existingByWallet[0].id;
          await db
            .update(users)
            .set({
              privyDid: body.privyUser.privyDid || body.privyUser.id,
              email: body.privyUser.email || existingByWallet[0].email,
              lastLoginAt: new Date(),
            })
            .where(eq(users.id, userId));
          console.log("Updated existing user with Privy info:", userId);
        } else {
          // Create new user
          const newUser = await db
            .insert(users)
            .values({
              id: body.privyUser.id,
              walletAddress: body.privyUser.walletAddress || body.userWalletAddress,
              email: body.privyUser.email || null,
              privyDid: body.privyUser.privyDid || body.privyUser.id,
              lastLoginAt: new Date(),
            })
            .returning();
          userId = newUser[0].id;
          console.log("New user created:", userId);
        }
      }
    } else {
      // Fallback: check if wallet already exists, otherwise create anonymous user
      const existingByWallet = await db
        .select()
        .from(users)
        .where(eq(users.walletAddress, body.userWalletAddress))
        .limit(1);

      if (existingByWallet.length > 0) {
        userId = existingByWallet[0].id;
        await db
          .update(users)
          .set({ lastLoginAt: new Date() })
          .where(eq(users.id, userId));
        console.log("Using existing user:", userId);
      } else {
        const anonymousId = `anon_${nanoid()}`;
        const newUser = await db
          .insert(users)
          .values({
            id: anonymousId,
            walletAddress: body.userWalletAddress,
            lastLoginAt: new Date(),
          })
          .returning();
        userId = newUser[0].id;
        console.log("Anonymous user created:", userId);
      }
    }

    // Save deployed token
    await db.insert(deployedTokens).values({
      id: nanoid(),
      userId,
      tokenAddress: body.tokenAddress,
      name: body.name,
      symbol: body.symbol,
      txHash: body.txHash,
      deployerAddress: body.deployerAddress,
      userWalletAddress: body.userWalletAddress,
      imageUrl: body.imageUrl || null,
      description: body.description || null,
      socialMediaUrls: body.socialMediaUrls || null,
      devBuyEthAmount: body.devBuyEthAmount || null,
      vaultPercentage: body.vaultPercentage || null,
      vaultLockupDays: body.vaultLockupDays || null,
      contextPlatform: body.contextPlatform || null,
      contextMessageId: body.contextMessageId || null,
      contextUserId: body.contextUserId || null,
    });

    console.log("Token saved to database:", body.tokenAddress);

    return NextResponse.json({
      success: true,
      message: "Deployment saved successfully",
    });
  } catch (error) {
    console.error("Failed to save deployment:", error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Failed to save deployment",
      },
      { status: 500 }
    );
  }
}
