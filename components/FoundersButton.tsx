"use client";

import { useRouter } from "next/navigation";

export default function FoundersButton() {
  const router = useRouter();
  return (
    <div onClick={() => router.push("/founders")}>
      <button className="hidden lg:flex px-4 md:px-5 py-2 md:py-2.5 min-h-[40px] md:min-h-[44px] rounded-full md:border md:border-border md:hover:border-gray-400 transition-all duration-200 md:text-sm font-medium items-center gap-2">
        <span>Founders</span>
      </button>
      <button className="flex text-xl lg:hidden hover:text-text-muted">
        Founders
      </button>
    </div>
  );
}
