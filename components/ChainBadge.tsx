/**
 * ChainBadge — renders a chain's logo + (optional) label from the registry.
 *
 * One place that decides how a chain is shown, replacing scattered hardcoded Base
 * logos/labels. Minimal branding: logo + name, no accent repaint. If the logo asset
 * is missing (e.g. robinhood.png not dropped yet) the image hides and the label
 * still reads, so nothing looks broken.
 */
import { getChain, isSupportedChain } from "@/lib/chains/registry";

interface Props {
  chainId: number;
  withLabel?: boolean;
  size?: number;
  className?: string;
}

export default function ChainBadge({
  chainId,
  withLabel = false,
  size = 16,
  className = "",
}: Props) {
  if (!isSupportedChain(chainId)) return null;
  const c = getChain(chainId);
  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={c.logo}
        alt={c.label}
        width={size}
        height={size}
        className="rounded-full object-contain"
        onError={(e) => {
          (e.currentTarget as HTMLImageElement).style.display = "none";
        }}
      />
      {withLabel && <span className="font-medium text-foreground">{c.label}</span>}
    </span>
  );
}
