/** The X handle in an x.com / twitter.com profile URL, for attribution on the builder's page. */
export function handleFromTwitterUrl(url: unknown): string | null {
  if (typeof url !== "string") return null;
  try {
    const u = new URL(url);
    if (!/^(www\.)?(x|twitter)\.com$/i.test(u.hostname)) return null;
    const handle = u.pathname.split("/").filter(Boolean)[0] ?? "";
    return /^[A-Za-z0-9_]{1,15}$/.test(handle) ? handle : null;
  } catch {
    return null;
  }
}
