const LAUNCH = "https://earnkit.com/?ref=tokensfun";

export default function Hero() {
  return (
    <header
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        textAlign: "center",
        padding: "112px 24px 112px",
      }}
    >
      <h1
        className="serif"
        style={{
          margin: 0,
          fontSize: "clamp(56px, 9vw, 108px)",
          lineHeight: 0.94,
          letterSpacing: "-0.01em",
          maxWidth: 880,
        }}
      >
        Believe in builders.
      </h1>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14, marginTop: 40 }}>
        <a
          className="btn-primary"
          href={LAUNCH}
          style={{
            height: 48,
            padding: "0 26px",
            borderRadius: 999,
            background: "#FFFFFF",
            color: "#0B0C14",
            fontSize: 16,
            fontWeight: 600,
            display: "inline-flex",
            alignItems: "center",
          }}
        >
          Launch yours
        </a>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 13, color: "#8A92AD" }}>
          via{" "}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/earnkit-word.png"
            alt="EarnKit"
            style={{ height: 12, width: "auto", display: "block", opacity: 0.85 }}
          />
        </span>
      </div>
    </header>
  );
}
