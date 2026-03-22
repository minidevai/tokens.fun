import { ImageResponse } from "next/og";

export const runtime = "edge";

// Load font at build time so it works on Vercel edge
const fontPromise = fetch(
  new URL("../../../public/fonts/FunnelDisplay-Bold.ttf", import.meta.url)
).then((res) => res.arrayBuffer());

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);

  const ticker = (
    searchParams.get("ticker") || searchParams.get("name") || "TOKEN"
  ).toUpperCase();

  const boldFont = await fontPromise;

  // Scaling logic to ensure text stays inside the circle graphic
  const nameLength = ticker.length;
  let fontSize = 80;

  if (nameLength > 12) fontSize = 32;
  else if (nameLength > 10) fontSize = 40;
  else if (nameLength > 8) fontSize = 52;
  else if (nameLength > 5) fontSize = 64;

  // Build absolute URL for background image
  const origin = new URL(request.url).origin;

  return new ImageResponse(
    <div
      style={{
        width: "512px",
        height: "512px",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        position: "relative",
        fontFamily: "FunnelDisplay",
      }}
    >
      {/* Background Token Image */}
      <img
        src={`${origin}/images/token-bg.png`}
        width="512"
        height="512"
        style={{
          position: "absolute",
          inset: 0,
        }}
      />

      {/* Token Ticker Overlay */}
      <div
        style={{
          fontSize: `${fontSize}px`,
          fontWeight: 700,
          color: "white",
          textAlign: "center",
          padding: "0 60px",
          textTransform: "uppercase",
          display: "flex",
          lineHeight: 1,
        }}
      >
        {"$"}{ticker}
      </div>
    </div>,
    {
      width: 512,
      height: 512,
      fonts: [
        {
          name: "FunnelDisplay",
          data: boldFont,
          weight: 700,
        },
      ],
    },
  );
}
