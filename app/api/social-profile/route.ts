import { NextRequest, NextResponse } from "next/server";

/**
 * Fetch social profile data (avatar, display name) from Farcaster and/or Twitter
 * 
 * Query params:
 * - farcasterUsername: Farcaster username to lookup
 * - twitterHandle: Twitter handle to lookup
 * 
 * Returns profile picture URLs and display names for both platforms if available
 */

interface ProfileData {
  avatarUrl?: string;
  displayName?: string;
  username?: string;
}

interface CombinedProfileData {
  farcaster?: ProfileData;
  twitter?: ProfileData;
  // Primary avatar (Farcaster takes priority)
  avatarUrl?: string;
  displayName?: string;
}

// Cache for profile data (in-memory, resets on server restart)
const profileCache = new Map<string, { data: ProfileData | null; timestamp: number }>();
const CACHE_TTL = 60 * 60 * 1000; // 1 hour cache

async function fetchFarcasterProfile(username: string): Promise<ProfileData | null> {
  const cacheKey = `farcaster:${username.toLowerCase()}`;
  const cached = profileCache.get(cacheKey);
  
  if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
    return cached.data;
  }

  try {
    // Use Warpcast's public API to fetch user data
    const response = await fetch(
      `https://api.warpcast.com/v2/user-by-username?username=${encodeURIComponent(username)}`,
      {
        headers: {
          'Accept': 'application/json',
        },
        next: { revalidate: 3600 } // Cache for 1 hour
      }
    );

    if (!response.ok) {
      console.log(`[social-profile] Farcaster user not found: ${username}`);
      profileCache.set(cacheKey, { data: null, timestamp: Date.now() });
      return null;
    }

    const data = await response.json();
    const user = data.result?.user;

    if (!user) {
      profileCache.set(cacheKey, { data: null, timestamp: Date.now() });
      return null;
    }

    const profile: ProfileData = {
      avatarUrl: user.pfp?.url || undefined,
      displayName: user.displayName || user.username,
      username: user.username,
    };
    
    profileCache.set(cacheKey, { data: profile, timestamp: Date.now() });
    return profile;
  } catch (error) {
    console.error(`[social-profile] Error fetching Farcaster profile for ${username}:`, error);
    return null;
  }
}

async function fetchTwitterProfile(handle: string): Promise<ProfileData | null> {
  const cacheKey = `twitter:${handle.toLowerCase()}`;
  const cached = profileCache.get(cacheKey);
  
  if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
    return cached.data;
  }

  try {
    // Use unavatar.io which aggregates profile pictures from multiple sources
    // It supports Twitter/X and has good reliability
    const avatarUrl = `https://unavatar.io/twitter/${encodeURIComponent(handle)}`;
    
    // Verify the image exists by making a HEAD request
    const response = await fetch(avatarUrl, { 
      method: 'HEAD',
      // Add timeout to prevent hanging
      signal: AbortSignal.timeout(5000),
    });
    
    if (response.ok && response.headers.get('content-type')?.includes('image')) {
      const profile: ProfileData = {
        avatarUrl,
        displayName: handle,
        username: handle,
      };
      profileCache.set(cacheKey, { data: profile, timestamp: Date.now() });
      return profile;
    }
    
    // Fallback: Try using the direct Twitter CDN URL pattern
    // This works for many accounts but not all
    const fallbackUrl = `https://unavatar.io/x/${encodeURIComponent(handle)}`;
    const fallbackResponse = await fetch(fallbackUrl, { 
      method: 'HEAD',
      signal: AbortSignal.timeout(5000),
    });
    
    if (fallbackResponse.ok && fallbackResponse.headers.get('content-type')?.includes('image')) {
      const profile: ProfileData = {
        avatarUrl: fallbackUrl,
        displayName: handle,
        username: handle,
      };
      profileCache.set(cacheKey, { data: profile, timestamp: Date.now() });
      return profile;
    }
    
    profileCache.set(cacheKey, { data: null, timestamp: Date.now() });
    return null;
  } catch (error) {
    console.error(`[social-profile] Error fetching Twitter profile for ${handle}:`, error);
    profileCache.set(cacheKey, { data: null, timestamp: Date.now() });
    return null;
  }
}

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

    // Fetch both profiles in parallel
    const [farcasterProfile, twitterProfile] = await Promise.all([
      farcasterUsername ? fetchFarcasterProfile(farcasterUsername) : Promise.resolve(null),
      twitterHandle ? fetchTwitterProfile(twitterHandle) : Promise.resolve(null),
    ]);

    // If neither profile found, return 404
    if (!farcasterProfile && !twitterProfile) {
      return NextResponse.json(
        { success: false, error: "No profiles found" },
        { status: 404 }
      );
    }

    // Build combined response
    const result: CombinedProfileData = {
      // Primary avatar: Farcaster takes priority
      avatarUrl: farcasterProfile?.avatarUrl || twitterProfile?.avatarUrl,
      displayName: farcasterProfile?.displayName || twitterProfile?.displayName,
    };

    // Include individual profiles if found
    if (farcasterProfile) {
      result.farcaster = farcasterProfile;
    }
    if (twitterProfile) {
      result.twitter = twitterProfile;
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
