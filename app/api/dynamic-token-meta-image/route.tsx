import { ImageResponse } from "next/og";

export const runtime = "edge";

// Pre-fetch assets
const fontPromise = fetch(
  new URL("../../../public/fonts/FunnelDisplay-Bold.ttf", import.meta.url),
).then((res) => res.arrayBuffer());

// Use the PNG, not the WebP: Satori/resvg (bundled with next/og) fails to
// decode embedded WebP and throws "u2 is not iterable" → "failed to pipe
// response" (500), which surfaces as a blank card on every share/crawl.
const bgImagePromise = fetch(
  new URL(
    "../../../public/Dynamic_Token_Background_image.png",
    import.meta.url,
  ),
)
  .then((res) => res.arrayBuffer())
  .then(
    (buf) => `data:image/png;base64,${Buffer.from(buf).toString("base64")}`,
  );

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);

  // Safe extractor that catches the HTML entity bug without breaking the URL object
  const getParam = (key: string) => {
    const val = searchParams.get(key) || searchParams.get(`amp;${key}`);
    return val ? val : null;
  };

  const name = getParam("name") || "Unknown Token";
  const symbol = (getParam("symbol") || "TOKEN").toUpperCase();
  const mcap = getParam("mcap") || "$0";
  const volume = getParam("volume") || "$0";
  const change = getParam("change") || "0%";

  // This stays null if we don't pass it, triggering the conditional render below
  const revenue = getParam("revenue");
  const rawImageUrl = getParam("image");

  // Pre-fetch + validate the user-supplied image. Satori's image decoder returns
  // undefined for unreachable URLs or non-image content (Pinata gateway slow/down,
  // HTML error pages, unsupported formats), which then throws "b is not iterable"
  // inside the streaming response and surfaces as "failed to pipe response".
  // Converting to a same-origin data URL keeps satori out of the network entirely.
  //
  // SSRF hardening: only allow https on an explicit image-host allowlist (Pinata,
  // Cloudinary, common IPFS gateways). This endpoint is reachable to anyone and
  // the `image` param flows here from links/crawlers, so unrestricted fetch would
  // let an attacker probe Railway-internal services or cloud metadata endpoints.
  const ALLOWED_IMAGE_HOSTS = /^([a-z0-9-]+\.)?(pinata\.cloud|mypinata\.cloud|cloudinary\.com|ipfs\.io|nftstorage\.link|w3s\.link|dweb\.link)$/i;
  const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
  async function safeImageDataUrl(url: string | null): Promise<string | null> {
    if (!url) return null;
    try {
      // Normalize ipfs:// URIs (persisted by the external deploy/bot path) to an
      // https gateway URL so they survive the protocol + allowlist checks below.
      const normalized = url.startsWith("ipfs://")
        ? `https://gateway.pinata.cloud/ipfs/${url.slice("ipfs://".length)}`
        : url;
      const parsed = new URL(normalized);
      if (parsed.protocol !== "https:") return null;
      if (!ALLOWED_IMAGE_HOSTS.test(parsed.hostname)) return null;
      const res = await fetch(parsed.toString(), {
        signal: AbortSignal.timeout(3000),
        redirect: "error", // upstream allowlisted hosts shouldn't redirect off-host
      });
      if (!res.ok || !res.body) return null;
      const ct = (res.headers.get("content-type") || "").toLowerCase();
      if (!/^image\/(png|jpe?g|webp|gif)/.test(ct)) return null;
      const declaredLen = Number(res.headers.get("content-length"));
      if (Number.isFinite(declaredLen) && declaredLen > MAX_IMAGE_BYTES) return null;
      // Stream-read with a hard cap so a missing/lying content-length cannot
      // exhaust memory before the post-read size check.
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (!value) continue;
        total += value.byteLength;
        if (total > MAX_IMAGE_BYTES) {
          await reader.cancel();
          return null;
        }
        chunks.push(value);
      }
      if (total === 0) return null;
      const buf = Buffer.concat(chunks.map((c) => Buffer.from(c)), total);
      return `data:${ct.split(";")[0]};base64,${buf.toString("base64")}`;
    } catch {
      return null;
    }
  }

  const [boldFont, bgDataUrl, imageUrl] = await Promise.all([
    fontPromise,
    bgImagePromise,
    safeImageDataUrl(rawImageUrl),
  ]);

  const isNegative = change.includes("-");

  return new ImageResponse(
    <div
      style={{
        height: "630px",
        width: "1200px",
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-start",
        justifyContent: "flex-end",
        position: "relative",
        backgroundColor: "#000",
        fontFamily: "FunnelDisplay",
        color: "white",
      }}
    >
      {/* Background Layer */}
      <img
        src={bgDataUrl}
        style={{
          position: "absolute",
          inset: 0,
          width: "1200px",
          height: "630px",
          objectFit: "cover",
        }}
      />

      {/* Content Container */}
      <div
        style={{
          display: "flex",
          flexDirection: "row",
          alignItems: "center",
          padding: "0 60px 60px 60px",
          width: "100%",
        }}
      >
        {/* Token Profile Image Circle */}
        {imageUrl && (
          <div
            style={{
              width: "180px",
              height: "180px",
              borderRadius: "60px",
              border: "4px solid #000000",
              backgroundColor: "#000000",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              overflow: "hidden",
              marginRight: "30px",
            }}
          >
            <img
              src={imageUrl}
              style={{ width: "180px", height: "180px", objectFit: "cover" }}
            />
          </div>
        )}

        {/* Info Column */}
        <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
          <div
            style={{
              display: "flex",
              fontSize: "64px",
              fontWeight: "bold",
              marginBottom: "10px",
            }}
          >
            {name} ({symbol})
          </div>

          {/* Stats Row */}
          <div style={{ display: "flex", flexDirection: "row", gap: "40px" }}>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span
                style={{
                  display: "flex",
                  color: "#9ca3af",
                  fontSize: "22px",
                  textTransform: "uppercase",
                }}
              >
                Market Cap
              </span>
              <span
                style={{
                  display: "flex",
                  fontSize: "32px",
                  fontWeight: "bold",
                }}
              >
                {mcap}
              </span>
            </div>

            <div style={{ display: "flex", flexDirection: "column" }}>
              <span
                style={{
                  display: "flex",
                  color: "#9ca3af",
                  fontSize: "22px",
                  textTransform: "uppercase",
                }}
              >
                Volume
              </span>
              <span
                style={{
                  display: "flex",
                  fontSize: "32px",
                  fontWeight: "bold",
                }}
              >
                {volume}
              </span>
            </div>

            <div style={{ display: "flex", flexDirection: "column" }}>
              <span
                style={{
                  display: "flex",
                  color: "#9ca3af",
                  fontSize: "22px",
                  textTransform: "uppercase",
                }}
              >
                24h Change
              </span>
              <span
                style={{
                  display: "flex",
                  fontSize: "32px",
                  fontWeight: "bold",
                  color: isNegative ? "#ef4444" : "#22c55e",
                }}
              >
                {change}
              </span>
            </div>

            {/* Conditionally Render Revenue if it is NOT null */}
            {revenue && (
              <div style={{ display: "flex", flexDirection: "column" }}>
                <span
                  style={{
                    display: "flex",
                    color: "#9ca3af",
                    fontSize: "22px",
                    textTransform: "uppercase",
                  }}
                >
                  Revenue
                </span>
                <span
                  style={{
                    display: "flex",
                    fontSize: "32px",
                    fontWeight: "bold",
                    color: "#22c55e",
                  }}
                >
                  {revenue}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    {
      width: 1200,
      height: 630,
      fonts: [{ name: "FunnelDisplay", data: boldFont, weight: 700 }],
      headers: {
        // Let social crawlers (X/Twitter, Facebook) and any CDN cache the
        // generated PNG instead of regenerating — plus doing a live IPFS fetch —
        // on every crawl. Without this, a cold edge start + slow Pinata gateway
        // can exceed the crawler's fetch budget and produce a blank card.
        // Market numbers may lag up to the shared TTL, which is fine (X caches
        // previews aggressively regardless).
        "Cache-Control":
          "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
      },
    },
  );
}
