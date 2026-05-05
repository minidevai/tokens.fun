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
