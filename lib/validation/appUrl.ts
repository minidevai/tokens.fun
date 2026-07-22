// Domains that are never valid app URLs — social media, media CDNs, etc.
const BLOCKED_APP_URL_DOMAINS = new Set([
  "twitter.com", "x.com", "t.co", "twimg.com",
  "pbs.twimg.com", "video.twimg.com",
  "instagram.com", "threads.net",
  "tiktok.com", "vm.tiktok.com",
  "facebook.com", "fb.com", "fb.watch",
  "youtube.com", "youtu.be",
  "linkedin.com",
  "reddit.com", "redd.it",
  "discord.com", "discord.gg",
  "t.me", "telegram.me",
  "warpcast.com",
]);

export function isBlockedAppUrl(url: string): boolean {
  try {
    const hostname = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
    return (
      BLOCKED_APP_URL_DOMAINS.has(hostname) ||
      [...BLOCKED_APP_URL_DOMAINS].some((d) => hostname.endsWith(`.${d}`))
    );
  } catch {
    return true; // unparseable URL → treat as invalid
  }
}

/**
 * Scheme allow-list: only http/https URLs are safe to store + render as links.
 * Blocks javascript:/data:/vbscript:/file: (stored-XSS vectors) and unparseable
 * input. Use for any user-supplied URL that ends up in an href.
 */
export function isSafeHttpUrl(url: unknown): boolean {
  if (typeof url !== "string" || !url.trim()) return false;
  try {
    const scheme = new URL(url).protocol.toLowerCase();
    return scheme === "http:" || scheme === "https:";
  } catch {
    return false;
  }
}

/** Keep only http(s) social links, capped, trimmed. Drops anything unsafe. */
export function sanitizeSocialUrls(
  urls: { platform: string; url: string }[] | null | undefined,
): { platform: string; url: string }[] | null {
  if (!urls?.length) return null;
  const safe = urls
    .filter((s) => s && isSafeHttpUrl(s.url))
    .slice(0, 10)
    .map((s) => ({ platform: String(s.platform || "website").slice(0, 32), url: s.url.trim() }));
  return safe.length ? safe : null;
}
