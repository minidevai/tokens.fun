import Link from "next/link";
import { CircleHelp } from "lucide-react";

export default function AboutButton() {
  return (
    <Link href="/about">
      <span className="hidden min-[1100px]:flex items-center justify-center w-10 h-10 md:w-11 md:h-11 rounded-full border border-border hover:border-border-hover transition-all duration-200">
        <CircleHelp className="w-5 h-5" />
      </span>
      <span className="flex items-center gap-2 text-xl min-[1100px]:hidden hover:text-muted-foreground">
        {/* <CircleHelp className="w-5 h-5" /> */}
        About
      </span>
    </Link>
  );
}
