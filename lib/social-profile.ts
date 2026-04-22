interface ProfileData {
  avatarUrl?: string;
  displayName?: string;
  username?: string;
}

export interface CombinedProfileData {
  farcaster?: ProfileData;
  twitter?: ProfileData;
  avatarUrl?: string;
  displayName?: string;
}

const profileCache = new Map<
  string,
  { data: ProfileData | null; timestamp: number }
>();
const CACHE_TTL = 60 * 60 * 1000;

async function fetchFarcasterProfile(
  username: string,
): Promise<ProfileData | null> {
  const cacheKey = `farcaster:${username.toLowerCase()}`;
  const cached = profileCache.get(cacheKey);

  if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
    return cached.data;
  }

  try {
    const response = await fetch(
      `https://api.warpcast.com/v2/user-by-username?username=${encodeURIComponent(username)}`,
      {
        headers: {
          Accept: "application/json",
        },
        next: { revalidate: 3600 },
      },
    );

    if (!response.ok) {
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
  } catch {
    return null;
  }
}

async function fetchTwitterProfile(
  handle: string,
): Promise<ProfileData | null> {
  const cacheKey = `twitter:${handle.toLowerCase()}`;
  const cached = profileCache.get(cacheKey);

  if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
    return cached.data;
  }

  try {
    const cleanHandle = handle.startsWith("@") ? handle.slice(1) : handle;
    const avatarUrl = `https://unavatar.io/x/${encodeURIComponent(cleanHandle)}`;

    const response = await fetch(avatarUrl, {
      method: "HEAD",
      signal: AbortSignal.timeout(5000),
    });

    if (response.ok && response.headers.get("content-type")?.includes("image")) {
      const profile: ProfileData = {
        avatarUrl,
        displayName: handle,
        username: handle,
      };
      profileCache.set(cacheKey, { data: profile, timestamp: Date.now() });
      return profile;
    }

    profileCache.set(cacheKey, { data: null, timestamp: Date.now() });
    return null;
  } catch {
    profileCache.set(cacheKey, { data: null, timestamp: Date.now() });
    return null;
  }
}

export async function getSocialProfile(
  farcasterUsername?: string | null,
  twitterHandle?: string | null,
): Promise<CombinedProfileData | null> {
  if (!farcasterUsername && !twitterHandle) return null;

  const [farcasterProfile, twitterProfile] = await Promise.all([
    farcasterUsername
      ? fetchFarcasterProfile(farcasterUsername)
      : Promise.resolve(null),
    twitterHandle ? fetchTwitterProfile(twitterHandle) : Promise.resolve(null),
  ]);

  if (!farcasterProfile && !twitterProfile) {
    return null;
  }

  return {
    avatarUrl: farcasterProfile?.avatarUrl || twitterProfile?.avatarUrl,
    displayName: farcasterProfile?.displayName || twitterProfile?.displayName,
    farcaster: farcasterProfile || undefined,
    twitter: twitterProfile || undefined,
  };
}
