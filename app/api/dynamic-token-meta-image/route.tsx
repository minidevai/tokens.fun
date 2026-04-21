import { ImageResponse } from "next/og";

export const runtime = "edge";

// Pre-fetch assets
const fontPromise = fetch(
  new URL("../../../public/fonts/FunnelDisplay-Bold.ttf", import.meta.url),
).then((res) => res.arrayBuffer());

const bgImagePromise = fetch(
  new URL(
    "../../../public/Dynamic_Token_Background_image.webp",
    import.meta.url,
  ),
)
  .then((res) => res.arrayBuffer())
  .then(
    (buf) => `data:image/webp;base64,${Buffer.from(buf).toString("base64")}`,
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
  const imageUrl = getParam("image");

  const [boldFont, bgDataUrl] = await Promise.all([
    fontPromise,
    bgImagePromise,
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
    },
  );
}
