"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { HiOutlineBars2 } from "react-icons/hi2";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import CreateButton from "../navbar/CreateButton";
import AboutButton from "../navbar/AboutButton";
import FoundersButton from "../navbar/FoundersButton";
import BotButton from "../navbar/BotButton";

const SearchBar = dynamic(() => import("../navbar/SearchBar"), { ssr: false });
const NavConnectWalletButton = dynamic(
  () => import("../NavConnectWalletButton"),
  {
    ssr: false,
  },
);
const NavAuthControls = dynamic(() => import("../NavAuthControls"), {
  ssr: false,
});
// EarnKit credits chip — uses Privy + EarnKit SDK, both browser-only.
const BalanceChip = dynamic(() => import("../credits/BalanceChip"), {
  ssr: false,
});
const HowItWorksButton = dynamic(
  () =>
    import("../navbar/HowItWorksButton").then((m) => ({
      default: m.HowItWorksButton,
    })),
  { ssr: false },
);

type NavbarProps = {
  authMode?: "context" | "isolated";
};

export default function Navbar({ authMode = "isolated" }: NavbarProps) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  const toggleMenu = () => setIsMenuOpen((open) => !open);

  return (
    <nav className="sticky bg-background border-b border-border top-0 z-40">
      <div className="w-full mx-auto px-2 sm:px-4 lg:px-4">
        <div className="flex items-center h-16 lg:h-[12vh] justify-between">
          <div className="relative lg:mb-1.5 flex-shrink-0 select-none">
            <Link href="/">
              <div className="hidden md:flex cursor-pointer gap-2 px-2 items-center">
                <Image
                  src="/images/token_logo.png"
                  width={140}
                  height={32}
                  alt="Tokens.fun logo"
                  priority
                  className="h-6 lg:h-8 w-auto"
                />
              </div>
              <div className="flex md:hidden cursor-pointer gap-2 px-1 items-center">
                <Image
                  src="/images/token_mobile_logo.png"
                  width={80}
                  height={28}
                  alt="Tokens.fun logo"
                  priority
                  className="h-7 w-auto"
                />
              </div>
            </Link>
          </div>

          <div className="hidden pl-2 lg:flex items-center gap-2 lg:gap-2.5">
            <AboutButton />
            <FoundersButton />
            <SearchBar />
          </div>

          <div className="hidden lg:flex items-center justify-end flex-1 gap-2 lg:gap-3">
            <div className="flex items-center gap-2 lg:gap-2.5 mr-2">
              <BotButton />
              <NavAuthControls authMode={authMode} />
              <HowItWorksButton />
              <CreateButton />
              <BalanceChip />
              <NavConnectWalletButton authMode={authMode} />
            </div>
          </div>

          <div className="flex lg:hidden items-center gap-2">
            <CreateButton />
            <BalanceChip />
            <NavConnectWalletButton authMode={authMode} />
            <button
              onClick={toggleMenu}
              className="p-1 text-foreground hover:bg-accent rounded-lg transition-colors"
              aria-label="Toggle menu"
            >
              <HiOutlineBars2 size={28} />
            </button>
          </div>
        </div>
      </div>

      <div
        className={`fixed inset-0 bg-black/40 backdrop-blur-sm z-50 transition-opacity duration-300 lg:hidden ${
          isMenuOpen ? "opacity-100" : "opacity-0 pointer-events-none"
        }`}
        onClick={toggleMenu}
      />

      <div
        className={`fixed top-0 right-0 h-full w-[100%] bg-background border-l z-50 transform transition-transform duration-300 ease-in-out lg:hidden shadow-2xl ${
          isMenuOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="flex flex-col h-full p-4">
          <div className="flex justify-end mb-6">
            <button
              onClick={toggleMenu}
              className="p-2 hover:bg-accent rounded-full transition-colors"
            >
              <X size={24} />
            </button>
          </div>

          <div className="flex flex-col items-center gap-5">
            <div className="w-full pb-4 mb-10 items-center border-b">
              <SearchBar />
            </div>
          </div>

          <div className="flex flex-col items-center gap-3 w-full">
            <div className="flex justify-center">
              <AboutButton />
            </div>
            <div className="flex justify-center">
              <FoundersButton />
            </div>
            <div className="flex justify-center">
              <BotButton />
            </div>
            <NavAuthControls authMode={authMode} mobile />
            <div className="flex justify-center">
              <HowItWorksButton />
            </div>
          </div>
        </div>
      </div>
    </nav>
  );
}
