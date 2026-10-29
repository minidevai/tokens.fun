export default function Nav() {
  return (
    <nav
      style={{
        maxWidth: 1088,
        margin: "0 auto",
        height: 72,
        padding: "0 24px",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
      }}
    >
      <a href="/" aria-label="tokens.fun home" style={{ display: "inline-flex" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/brand/tokens-white.png"
          alt="tokens.fun"
          style={{ height: 26, width: "auto", display: "block" }}
        />
      </a>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <a
          className="icon-btn"
          href="https://x.com/EarnKitAI"
          aria-label="EarnKit on X"
          style={{
            width: 36,
            height: 36,
            borderRadius: 999,
            border: "1px solid rgba(255,255,255,0.14)",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="#FFFFFF">
            <path d="M18.9 2H22l-7.6 8.7L23.3 22h-7l-5.5-7.2L4.6 22H1.5l8.1-9.3L1 2h7.2l5 6.6L18.9 2Zm-1.2 18h1.9L7.3 3.9H5.3L17.7 20Z" />
          </svg>
        </a>
        <a
          className="btn-primary"
          href="https://earnkit.com/?ref=tokensfun"
          style={{
            height: 36,
            padding: "0 16px",
            borderRadius: 999,
            background: "#FFFFFF",
            color: "#0B0C14",
            fontSize: 14,
            fontWeight: 600,
            display: "inline-flex",
            alignItems: "center",
          }}
        >
          Launch
        </a>
      </div>
    </nav>
  );
}
