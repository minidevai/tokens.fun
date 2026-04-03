"use client";

import { useRouter } from "next/navigation";

export default function BotButton() {
  const router = useRouter();
  return (
    <div onClick={() => router.push("/bot")}>
      <button className="hidden lg:flex px-4 md:px-5 py-2 md:py-2.5 min-h-[40px] md:min-h-[44px] rounded-full md:border md:border-border md:hover:border-gray-400 transition-all duration-200 md:text-sm font-medium items-center gap-2">
        <svg
          className="w-4 h-4 text-text"
          viewBox="0 0 24 24"
          fill="currentColor"
        >
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
        <span>Bot</span>
      </button>
      <button className="flex gap-2 text-xl lg:hidden items-center hover:text-text-muted">
        <svg
          className="w-4 h-4 text-text"
          viewBox="0 0 24 24"
          fill="currentColor"
        >
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
        <span>Bot</span>
      </button>
    </div>
  );
}
