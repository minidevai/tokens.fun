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
// Live DPs must stay fresh — creators expect their current X/Farcaster picture,
// not a stale one. Keep only a short in-memory window so a single page render
// (and rapid reloads) don't hammer Privy, while a changed DP still shows within
// a minute. The per-render socialCache in the leaderboard already dedupes within
// one render, so this is purely the cross-render freshness knob.
const CACHE_TTL = 60 * 1000;
// Failed lookups are cached briefly so a Privy outage / missing account does not
// hammer the API on every leaderboard render.
const NEG_TTL = 60 * 1000;

function cacheTtlFor(data: ProfileData | null): number {
  return data ? CACHE_TTL : NEG_TTL;
}

// Twitter serves avatars at 48px (`_normal`); request the 400px variant so the
// leaderboard renders a crisp image.
function upscaleTwitterAvatar(url?: string | null): string | undefined {
  if (!url) return undefined;
  return url.replace(/_normal(\.[a-zA-Z]+)(\?.*)?$/, "_400x400$1$2");
}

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
        next: { revalidate: 60 },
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

/**
 * Resolve a Twitter profile by the immutable Twitter user id (the OAuth
 * `subject`) straight from the Twitter API v2. We deliberately do NOT use
 * Privy here: Privy snapshots `profilePictureUrl` at link time and never
 * refreshes it, so it serves a stale DP. The X API returns the user's *current*
 * `profile_image_url`, upscaled from the 48px `_normal` variant to `_400x400`.
 */
async function fetchTwitterBySubject(
  subject: string,
): Promise<ProfileData | null> {
  const cacheKey = `twitter-sub:${subject}`;
  const cached = profileCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < cacheTtlFor(cached.data)) {
    return cached.data;
  }

  const bearer = process.env.TWITTER_BEARER_TOKEN;
  if (!bearer) return null;

  try {
    const res = await fetch(
      `https://api.twitter.com/2/users/${subject}?user.fields=profile_image_url,name,username`,
      {
        headers: { Authorization: `Bearer ${bearer}` },
        signal: AbortSignal.timeout(8000),
        cache: "no-store",
      },
    );

    if (!res.ok) {
      profileCache.set(cacheKey, { data: null, timestamp: Date.now() });
      return null;
    }

    const json = await res.json();
    const u = json.data;
    if (!u?.username) {
      profileCache.set(cacheKey, { data: null, timestamp: Date.now() });
      return null;
    }

    const profile: ProfileData = {
      avatarUrl: upscaleTwitterAvatar(u.profile_image_url),
      displayName: u.name || u.username,
      username: u.username,
    };
    profileCache.set(cacheKey, { data: profile, timestamp: Date.now() });
    return profile;
  } catch (err) {
    console.error("[social-profile] X API twitter lookup failed:", err);
    profileCache.set(cacheKey, { data: null, timestamp: Date.now() });
    return null;
  }
}

/**
 * Resolve a Farcaster profile by the immutable FID straight from the Warpcast
 * API. Same rationale as fetchTwitterBySubject: Privy's stored `pfp` is a stale
 * link-time snapshot, whereas Warpcast returns the user's *current* pfp. Keyed
 * on the stable FID so a rename never breaks it.
 */
async function fetchFarcasterByFid(fid: number): Promise<ProfileData | null> {
  const cacheKey = `farcaster-fid:${fid}`;
  const cached = profileCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < cacheTtlFor(cached.data)) {
    return cached.data;
  }

  try {
    const res = await fetch(
      `https://api.warpcast.com/v2/user?fid=${fid}`,
      {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(8000),
        cache: "no-store",
      },
    );

    if (!res.ok) {
      profileCache.set(cacheKey, { data: null, timestamp: Date.now() });
      return null;
    }

    const json = await res.json();
    const user = json.result?.user;
    if (!user?.username) {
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
  } catch (err) {
    console.error("[social-profile] Warpcast farcaster lookup failed:", err);
    profileCache.set(cacheKey, { data: null, timestamp: Date.now() });
    return null;
  }
}

/**
 * Preferred resolver for leaderboard/creator avatars. Resolves from Privy by the
 * immutable Twitter subject / Farcaster FID so a renamed handle never goes stale
 * and avatars load reliably. Falls back to handle-based lookup (warpcast /
 * unavatar) only when a stable id is missing or Privy returns no data.
 */
export async function getSocialProfileByIds(opts: {
  twitterSubject?: string | null;
  farcasterFid?: number | null;
  twitterHandle?: string | null;
  farcasterUsername?: string | null;
}): Promise<CombinedProfileData | null> {
  const { twitterSubject, farcasterFid, twitterHandle, farcasterUsername } =
    opts;

  const [farcasterProfile, twitterProfile] = await Promise.all([
    (async () => {
      if (farcasterFid != null) {
        const p = await fetchFarcasterByFid(farcasterFid);
        if (p) return p;
      }
      return farcasterUsername ? fetchFarcasterProfile(farcasterUsername) : null;
    })(),
    (async () => {
      if (twitterSubject) {
        const p = await fetchTwitterBySubject(twitterSubject);
        if (p) return p;
      }
      return twitterHandle ? fetchTwitterProfile(twitterHandle) : null;
    })(),
  ]);

  if (!farcasterProfile && !twitterProfile) return null;

  return {
    avatarUrl: farcasterProfile?.avatarUrl || twitterProfile?.avatarUrl,
    displayName: farcasterProfile?.displayName || twitterProfile?.displayName,
    farcaster: farcasterProfile || undefined,
    twitter: twitterProfile || undefined,
  };
}

/**
 * THE single source of truth for a creator's avatar everywhere it renders
 * (leaderboard, featured cards, coin page, agent page, builder profile page).
 *
 * We show the creator's LIVE X / Farcaster profile picture and nothing else.
 * `social` comes from getSocialProfileByIds, which resolves the current DP
 * straight from Privy by the immutable Farcaster FID / X subject. The stored
 * `users.avatar_url` is only a last-resort fallback (itself a previously
 * captured live DP) for creators we can't resolve live right now. X avatars are
 * upscaled from the 48px `_normal` variant to `_400x400` so they render crisp.
 *
 * Do NOT hand-roll avatar waterfalls anywhere else — call this so every surface
 * shows the exact same live DP for a given creator.
 */
export function pickCreatorAvatar(
  userAvatarUrl?: string | null,
  social?: CombinedProfileData | null,
): string | undefined {
  // A deliberately-set custom avatar (e.g. an uploaded/Cloudinary URL) wins over
  // the live social resolution. The backfill stores unavatar.io proxy URLs as
  // users.avatar_url, and unavatar rate-limits (429) at render/browser time — so
  // only a NON-proxy stored avatar is treated as "explicitly chosen" and preferred;
  // a stored unavatar URL still defers to live social (unchanged behavior).
  const isProxyAvatar = (u?: string | null) => !!u && /unavatar\.io/i.test(u);
  const customAvatar =
    userAvatarUrl && !isProxyAvatar(userAvatarUrl) ? userAvatarUrl : undefined;
  let avatar =
    customAvatar ||
    social?.farcaster?.avatarUrl ||
    social?.twitter?.avatarUrl ||
    social?.avatarUrl ||
    userAvatarUrl ||
    undefined;
  if (avatar?.includes("twimg.com")) {
    avatar = avatar.replace("_normal.", "_400x400.");
  }
  return avatar ?? undefined;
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
