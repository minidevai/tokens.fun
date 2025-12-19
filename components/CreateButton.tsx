"use client";

import { useRouter } from "next/navigation";
import { useDropdown } from "@/hooks/useDropdown";
import { useModal } from "@/app/providers/ModalProvider";

export default function CreateButton() {
  const router = useRouter();
  const { ref, open, toggle, setOpen } = useDropdown<HTMLDivElement>();
  const { openClankerToken } = useModal();

  const goToCreate = () => {
    setOpen(false);
    router.push("/create");
  };

  const handleCreateToken = () => {
    setOpen(false);
    openClankerToken();
  };

  return (
    <div ref={ref} className="relative">
      {/* Button */}
      <div
        onClick={toggle}
        className="
          flex items-center justify-center
          px-4 md:px-5
          py-2 md:py-2.5
          min-h-[40px] md:min-h-[44px]
          border border-text
          bg-text text-bg
          rounded-full
          text-sm md:text-base
          hover:border-black/80 hover:bg-black/80
          cursor-pointer select-none
        "
      >
        <span className="hidden md:block">+ Create</span>
        <span className="block md:hidden">Create</span>
      </div>

      {/* Dropdown */}
      {open && (
        <div className="absolute right-0 mt-3 w-64 rounded-xl border bg-white shadow-lg p-2 z-50">
          <button
            onClick={handleCreateToken}
            className="w-full text-left px-4 py-2 rounded-lg hover:bg-gray-100 transition"
          >
            <span className="font-medium">Create Clanker Token</span>
            <p className="text-xs text-gray-500 mt-0.5">Deploy a new token on Base</p>
          </button>

          <button
            onClick={goToCreate}
            className="w-full text-left px-4 py-2 rounded-lg hover:bg-gray-100 transition"
          >
            <span className="font-medium">Create new miniapp</span>
            <p className="text-xs text-gray-500 mt-0.5">Build a new application</p>
          </button>

          <button
            onClick={goToCreate}
            className="w-full text-left px-4 py-2 rounded-lg hover:bg-gray-100 transition"
          >
            <span className="font-medium">Already have a miniapp</span>
            <p className="text-xs text-gray-500 mt-0.5">Import existing project</p>
          </button>
        </div>
      )}
    </div>
  );
}
