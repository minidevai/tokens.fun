"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { HiOutlineBars2 } from "react-icons/hi2";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";

// These are visible on first paint — keep as eager imports
import CreateButton from "./CreateButton";
import ConnectWalletButton from "./ConnectWallet";

// These are desktop-only or inside the mobile drawer — lazy load them
// Default exports: short form works fine
const SearchBar      = dynamic(() => import("./SearchBar"),      { ssr: false });
const FoundersButton = dynamic(() => import("./FoundersButton"), { ssr: false });
const AboutButton    = dynamic(() => import("./AboutButton"),    { ssr: false });
const BotButton      = dynamic(() => import("./BotButton"),      { ssr: false });

// Named exports: must re-export as default so next/dynamic can resolve them
const HowItWorksButton = dynamic(
  () => import("./HowItWorksButton").then((m) => ({ default: m.HowItWorksButton })),
  { ssr: false }
);
const ReferButton = dynamic(
  () => import("./ReferButton").then((m) => ({ default: m.ReferButton })),
  { ssr: false }
);
const SkillButton = dynamic(
  () => import("./SkillButton").then((m) => ({ default: m.SkillButton })),
  { ssr: false }
);
const SocialsButton = dynamic(
  () => import("./SocialsButton").then((m) => ({ default: m.SocialsButton })),
  { ssr: false }
);

export default function Navbar() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  const toggleMenu = () => setIsMenuOpen(!isMenuOpen);

  return (
    <nav className="sticky bg-bg border-b top-0 z-40">
      <div className="w-full mx-auto px-2 sm:px-4 lg:px-4">
        <div className="flex items-center h-16 lg:h-[12vh] justify-between">
          {/* Logo Section */}
          <div className="relative lg:mb-1.5 flex-shrink-0">
            <Link href={"/"}>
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

          {/* LEFT SIDE: DESKTOP (lg and up) - Unchanged */}
          <div className="hidden pl-2 lg:flex items-center gap-2 lg:gap-2.5">
            <AboutButton />
            <FoundersButton />
            <SearchBar />
          </div>

          {/* Updated RIGHT SIDE: DESKTOP */}
          <div className="hidden lg:flex items-center justify-end flex-1 gap-2 lg:gap-3">
            <div className="flex items-center gap-2 lg:gap-2.5 mr-2">
              {/* <BotButton /> */}
              <ReferButton />
              <SkillButton />
              <HowItWorksButton />
              <CreateButton />
              <ConnectWalletButton />
            </div>
          </div>

          {/* RIGHT SIDE: MOBILE/SM - Updated Layout */}
          <div className="flex lg:hidden items-center gap-2">
            <CreateButton />
            <ConnectWalletButton />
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

      {/* MOBILE MENU OVERLAY & DRAWER */}
      {/* Background Dimmer */}
      <div
        className={`fixed inset-0 bg-black/40 backdrop-blur-sm z-50 transition-opacity duration-300 lg:hidden ${
          isMenuOpen ? "opacity-100" : "opacity-0 pointer-events-none"
        }`}
        onClick={toggleMenu}
      />

      {/* Slide-out Panel (65% Width) */}
      <div
        className={`fixed top-0 right-0 h-full w-[100%] bg-bg border-l z-50 transform transition-transform duration-300 ease-in-out lg:hidden shadow-2xl ${
          isMenuOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="flex flex-col h-full p-4">
          {/* Close Button Area */}
          <div className="flex justify-end mb-6">
            <button
              onClick={toggleMenu}
              className="p-2 hover:bg-accent rounded-full transition-colors"
            >
              <X size={24} />
            </button>
          </div>

          {/* Menu Items */}
          <div className="flex flex-col items-center gap-5">
            <div className="w-full pb-4 mb-10 items-center border-b">
              <SearchBar />
            </div>
          </div>
          {/* Apply w-full to the wrapper to normalize the flex children */}
          <div className="flex flex-col items-center gap-3 w-full">
            <div className="flex justify-center">
              <AboutButton />
            </div>
            <div className="flex justify-center">
              <FoundersButton />
            </div>
            {/* <div className="flex justify-center">
              <BotButton />
            </div> */}
            <div className="flex justify-center">
              <ReferButton />
            </div>
            <div className="flex justify-center">
              <SkillButton />
            </div>
            <div className="flex justify-center">
              <HowItWorksButton />
            </div>
            <SocialsButton />
          </div>
        </div>
      </div>
    </nav>
  );
}
