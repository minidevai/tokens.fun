export default function Footer() {
  return (
    <footer
      style={{
        display: "flex",
        justifyContent: "center",
        gap: 20,
        padding: "28px 0 8px",
        fontSize: 13,
      }}
    >
      <a className="link-dim" href="/terms" style={{ color: "#8A92AD" }}>
        Terms
      </a>
      <a className="link-dim" href="/risk-disclosure" style={{ color: "#8A92AD" }}>
        Risk
      </a>
    </footer>
  );
}
