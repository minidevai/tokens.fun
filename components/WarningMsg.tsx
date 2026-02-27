export default function WarningMsg() {
  return (
    <div
      className="
        text-center py-2 text-xs md:text-sm font-medium
        bg-gradient-to-r
        from-[#1A1208] via-[#3A2608] to-[#1A1208]
        text-[#FFD84D]
        border-b border-[#5A3A0A] px-2
        tracking-wide
      "
    >
      There is no tokens.fun token.{" "}
      <a
        href="https://clanker.world/clanker/0x534b7aAD1Cdb6F02eC48CAbe428f0D9131E40B07"
        className="underline font-semibold underline-offset-4"
        target="_blank"
      >
        MINI
      </a>{" "}
      is the only official token. Any token claiming to be the official
      tokens.fun token is a scam.
    </div>
  );
}
