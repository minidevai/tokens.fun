import Link from "next/link";

export default function FoundersButton() {
  return (
    <Link href="https://founders.tokens.fun/" target="_blank">
      <span className="hidden min-[1100px]:flex px-4 md:px-5 py-2 md:py-2.5 min-h-[40px] md:min-h-[44px] rounded-full md:border md:border-border md:hover:border-border-hover transition-all duration-200 md:text-sm font-medium items-center gap-2">
        Founders
      </span>
      <span className="flex text-xl min-[1100px]:hidden hover:text-muted-foreground">
        Founders
      </span>
    </Link>
  );
}
