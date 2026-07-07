import { PrivyClient } from "@privy-io/server-auth";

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

// Single reusable Privy server client. Guarded so environments without Privy
// secrets fall back to handle-based resolution instead of throwing at import.
const privy =
  process.env.NEXT_PUBLIC_PRIVY_APP_ID && process.env.PRIVY_APP_SECRET
    ? new PrivyClient(
        process.env.NEXT_PUBLIC_PRIVY_APP_ID,
        process.env.PRIVY_APP_SECRET,
      )
    : null;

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
 * Resolve a Twitter profile from Privy using the immutable Twitter user id (the
 * OAuth `subject`). Because this keys on the stable id — not the mutable
 * @handle — it always reflects the user's *current* username and avatar, even
 * after they rename on X. Avatars come straight from X via Privy, so they load
 * reliably (unlike scraping unavatar.io/x, which X now blocks).
 */
async function fetchTwitterBySubject(
  subject: string,
): Promise<ProfileData | null> {
  const cacheKey = `twitter-sub:${subject}`;
  const cached = profileCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < cacheTtlFor(cached.data)) {
    return cached.data;
  }
  if (!privy) return null;

  try {
    const user = await privy.getUserByTwitterSubject(subject);
    const acct = user?.linkedAccounts?.find(
      (a: { type: string }) => a.type === "twitter_oauth",
    ) as { username?: string | null; name?: string | null; profilePictureUrl?: string | null } | undefined;

    if (!acct?.username) {
      profileCache.set(cacheKey, { data: null, timestamp: Date.now() });
      return null;
    }

    const profile: ProfileData = {
      avatarUrl: upscaleTwitterAvatar(acct.profilePictureUrl),
      displayName: acct.name || acct.username,
      username: acct.username,
    };
    profileCache.set(cacheKey, { data: profile, timestamp: Date.now() });
    return profile;
  } catch (err) {
    console.error("[social-profile] Privy twitter lookup failed:", err);
    profileCache.set(cacheKey, { data: null, timestamp: Date.now() });
    return null;
  }
}

/**
 * Resolve a Farcaster profile from Privy using the immutable FID. Same rationale
 * as fetchTwitterBySubject: stable id -> always-current username + avatar.
 */
async function fetchFarcasterByFid(fid: number): Promise<ProfileData | null> {
  const cacheKey = `farcaster-fid:${fid}`;
  const cached = profileCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < cacheTtlFor(cached.data)) {
    return cached.data;
  }
  if (!privy) return null;

  try {
    const user = await privy.getUserByFarcasterId(fid);
    const acct = user?.linkedAccounts?.find(
      (a: { type: string }) => a.type === "farcaster",
    ) as { username?: string | null; displayName?: string | null; pfp?: string | null } | undefined;

    if (!acct?.username) {
      profileCache.set(cacheKey, { data: null, timestamp: Date.now() });
      return null;
    }

    const profile: ProfileData = {
      avatarUrl: acct.pfp || undefined,
      displayName: acct.displayName || acct.username,
      username: acct.username,
    };
    profileCache.set(cacheKey, { data: profile, timestamp: Date.now() });
    return profile;
  } catch (err) {
    console.error("[social-profile] Privy farcaster lookup failed:", err);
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
  let avatar =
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
