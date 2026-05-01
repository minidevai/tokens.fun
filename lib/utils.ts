export function resolveHighResAvatar(url?: string | null): string | undefined {
  if (!url) return undefined;
  if (url.includes("twimg.com")) {
    return url.replace("_normal.", "_400x400.");
  }
  return url;
}