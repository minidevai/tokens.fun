import Link from "next/link";

const FOUNDERS_WAVE_URL =
  "https://founders.tokens.fun/?utm_source=tokensfun&utm_medium=nav&utm_campaign=august_agent_launch_wave";

export default function FoundersButton() {
  return (
    <Link href={FOUNDERS_WAVE_URL} target="_blank" rel="noopener noreferrer">
      <span className="hidden lg:flex px-4 md:px-5 py-2 md:py-2.5 min-h-[40px] md:min-h-[44px] rounded-full md:border md:border-border md:hover:border-border-hover transition-all duration-200 md:text-sm font-medium items-center gap-2">
        Founders
      </span>
      <span className="flex text-xl lg:hidden hover:text-muted-foreground">
        Founders
      </span>
    </Link>
  );
}
