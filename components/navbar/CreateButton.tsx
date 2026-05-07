"use client";
import Link from "next/link";
import { MdRocketLaunch } from "react-icons/md";

export default function CreateButton() {
  return (
    <div className="relative inline-block">
      <Link
        href="/create"
        className="flex items-center justify-center px-3 md:px-4 py-2 md:py-2.5 min-h-[40px] md:min-h-[44px] border border-foreground bg-foreground text-background rounded-full text-sm md:text-base cursor-pointer select-none transition-transform"
      >
        <span className="block sm:hidden mx-0.5">
          <MdRocketLaunch />
        </span>
        <span className="hidden sm:block">Launch</span>
      </Link>
    </div>
  );
}
