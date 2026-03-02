import { ImageResponse } from "next/og";

export const runtime = "edge";

export async function GET(request: Request) {
  const { origin, searchParams } = new URL(request.url);

  const name = (searchParams.get("name") || "TOKEN").toUpperCase();

  // Load the Funnel Display Bold font from your public/fonts folder
  const boldFont = await fetch(`${origin}/fonts/FunnelDisplay-Bold.ttf`).then(
    (res) => res.arrayBuffer(),
  );

  // Scaling logic to ensure text stays inside the circle graphic
  const nameLength = name.length;
  let fontSize = 80;

  if (nameLength > 12) fontSize = 32;
  else if (nameLength > 10) fontSize = 40;
  else if (nameLength > 8) fontSize = 52;
  else if (nameLength > 5) fontSize = 64;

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
      {/* Background Token Image from your public/images folder */}
      <img
        src={`${origin}/images/token-bg.png`}
        width="512"
        height="512"
        style={{
          position: "absolute",
          inset: 0,
        }}
      />

      {/* Token Name Overlay */}
      <div
        style={{
          fontSize: `${fontSize}px`,
          fontWeight: 700,
          color: "white",
          textAlign: "center",
          padding: "0 60px", // Increased padding slightly to protect the inner ring
          textTransform: "uppercase",
          display: "flex",
          lineHeight: 1,
        }}
      >
        {name}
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
