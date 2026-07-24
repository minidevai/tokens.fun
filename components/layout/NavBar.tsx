"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { HiOutlineBars2 } from "react-icons/hi2";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import CreateButton from "../navbar/CreateButton";
import AboutButton from "../navbar/AboutButton";
// Founders flow disabled — founders.tokens.fun links removed from the nav.
// import FoundersButton from "../navbar/FoundersButton";
import BotButton from "../navbar/BotButton";
import ChainToggle from "../ChainToggle";
import { ReferButton } from "../navbar/ReferButton";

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
const BalanceChip = dynamic(() => import("../credits/BalanceChip"), {
  ssr: false,
});

type NavbarProps = {
  authMode?: "context" | "isolated";
};

export default function Navbar({ authMode = "isolated" }: NavbarProps) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  const toggleMenu = () => setIsMenuOpen((open) => !open);
  const closeMenu = () => setIsMenuOpen(false);

  return (
    <nav className="sticky top-0 z-40 border-b border-border bg-background">
      <div className="mx-auto w-full px-2 sm:px-4 lg:px-4">
        <div className="flex h-16 items-center justify-between gap-3 lg:h-[12vh]">
          <div className="flex min-w-0 items-center gap-2 lg:gap-3">
            <div className="relative flex-shrink-0 select-none lg:mb-1.5">
              <Link href="/">
                <div className="hidden cursor-pointer items-center gap-2 px-2 md:flex">
                  <Image
                    src="/images/token_logo.png"
                    width={140}
                    height={32}
                    alt="Tokens.fun logo"
                    priority
                    className="h-6 w-auto lg:h-8"
                  />
                </div>
                <div className="flex cursor-pointer items-center gap-2 px-1 md:hidden">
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

            <div className="hidden items-center gap-2 lg:flex lg:gap-2.5">
              {/* Founders flow disabled — founders.tokens.fun link removed. */}
              {/* <FoundersButton /> */}
              <ReferButton />
              <AboutButton />
              <SearchBar />
            </div>
          </div>

          <div className="hidden flex-1 items-center justify-end gap-2 lg:flex lg:gap-2.5">
            <ChainToggle />
            <BotButton />
            <NavAuthControls authMode={authMode} />
            <BalanceChip />
            <CreateButton />
            <NavConnectWalletButton authMode={authMode} />
          </div>

          {/* Mobile bar: keep it to the toggle + primary actions so it never
              overflows on small phones (iPhone SE ~375px). Credits/Balance is
              informational and lives in the drawer below. */}
          <div className="flex items-center gap-2 lg:hidden">
            <ChainToggle />
            <CreateButton />
            <NavConnectWalletButton authMode={authMode} />
            <button
              onClick={toggleMenu}
              className="rounded-lg p-1 text-foreground transition-colors hover:bg-accent"
              aria-label="Toggle menu"
            >
              <HiOutlineBars2 size={28} />
            </button>
          </div>
        </div>
      </div>

      <div
        className={`fixed inset-0 z-50 bg-black/40 backdrop-blur-sm transition-opacity duration-300 lg:hidden ${
          isMenuOpen ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        onClick={toggleMenu}
      />

      <div
        className={`fixed right-0 top-0 z-50 h-full w-[100%] transform border-l bg-background shadow-2xl transition-transform duration-300 ease-in-out lg:hidden ${
          isMenuOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="flex h-full flex-col p-4">
          <div className="mb-6 flex justify-end">
            <button
              onClick={toggleMenu}
              className="rounded-full p-2 transition-colors hover:bg-accent"
            >
              <X size={24} />
            </button>
          </div>

          <div className="flex flex-col items-center gap-5">
            <div className="mb-10 w-full items-center border-b pb-4">
              <SearchBar />
            </div>
          </div>

          <div className="flex w-full flex-col items-center gap-3">
            <Link
              href="/"
              onClick={closeMenu}
              className="flex justify-center text-xl hover:text-muted-foreground"
            >
              Tokens
            </Link>
            {/* Founders flow disabled — founders.tokens.fun link removed.
            <div onClick={closeMenu} className="flex justify-center">
              <FoundersButton />
            </div>
            */}
            <div onClick={closeMenu} className="flex justify-center">
              <ReferButton />
            </div>
            <div onClick={closeMenu} className="flex justify-center">
              <AboutButton />
            </div>
            <div onClick={closeMenu} className="flex justify-center">
              <BotButton />
            </div>
            <div className="flex justify-center">
              <BalanceChip />
            </div>
            <NavAuthControls authMode={authMode} mobile />
          </div>
        </div>
      </div>
    </nav>
  );
}
