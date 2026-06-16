/**
 * Resolve the current (live) X/Twitter handle for a stable Twitter user ID.
 *
 * Privy captures the username at the moment the account is OAuth-linked and does
 * NOT keep it in sync — when a user renames their X handle, Privy keeps returning
 * the old username. The `subject` (Twitter user ID) is the only field that survives
 * a rename, so we look the current handle up by ID via the X API.
 *
 * Falls back to the provided value when the API is unavailable (no bearer token,
 * rate limited, network error) so linking never hard-fails on a missing handle.
 */
export async function resolveLiveTwitterHandle(
  twitterUserId: string,
  fallback: string,
): Promise<string> {
  const bearer = process.env.TWITTER_BEARER_TOKEN;
  if (!bearer || !twitterUserId) return fallback;

  try {
    const res = await fetch(
      `https://api.twitter.com/2/users/${twitterUserId}?user.fields=username`,
      {
        headers: { Authorization: `Bearer ${bearer}` },
        signal: AbortSignal.timeout(10_000),
      },
    );

    if (!res.ok) {
      console.warn(`[twitter] users lookup responded ${res.status}, using cached handle`);
      return fallback;
    }

    const data = await res.json();
    const username = data?.data?.username;
    return typeof username === "string" && username.length > 0 ? username : fallback;
  } catch (e) {
    console.warn(`[twitter] live handle lookup failed, using cached handle: ${(e as Error).message}`);
    return fallback;
  }
}
