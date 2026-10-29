// Renders public/og.png (1200x630) once. Run: npx tsx scripts/og.tsx
// Satori reads TTF/OTF/WOFF, not WOFF2, so Kaftan is read from app/fonts/kaftan-serif.ttf
// (converted once from the shipped woff2) when present.
import { ImageResponse } from "next/og";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "..");
const fontPath = ["app/fonts/kaftan-serif.ttf", "app/fonts/kaftan-serif.woff2"]
  .map((p) => path.join(root, p))
  .find((p) => {
    try {
      readFileSync(p);
      return true;
    } catch {
      return false;
    }
  })!;
const font = readFileSync(fontPath);
const logo = "data:image/png;base64," + readFileSync(path.join(root, "public/brand/tokens-white.png")).toString("base64");

async function main() {
  const res = new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 56,
          backgroundColor: "#06070E",
          backgroundImage: "radial-gradient(70% 55% at 50% -6%, rgba(45,107,224,0.5), rgba(45,107,224,0) 72%)",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logo} width={400} height={74} alt="" />
        <div style={{ fontFamily: "Kaftan", fontSize: 92, color: "#fff", lineHeight: 1 }}>Believe in builders.</div>
      </div>
    ),
    { width: 1200, height: 630, fonts: [{ name: "Kaftan", data: font, style: "normal", weight: 400 }] },
  );
  writeFileSync(path.join(root, "public/og.png"), Buffer.from(await res.arrayBuffer()));
  console.log("wrote public/og.png from", path.basename(fontPath));
}
main();
