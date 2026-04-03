"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { HiOutlineBars2 } from "react-icons/hi2";
import CreateButton from "./CreateButton";
import ConnectWalletButton from "./ConnectWallet";
import Link from "next/link";
import SearchBar from "./SearchBar";
import { HowItWorksButton } from "./HowItWorksButton";
import { ReferButton } from "./ReferButton";
import FoundersButton from "./FoundersButton";
import AboutButton from "./AboutButton";
import { SocialsButton } from "./SocialsButton";
import { SkillButton } from "./SkillButton";
import BotButton from "./BotButton";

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
                <img
                  src={"/images/token_logo.png"}
                  className="h-6 lg:h-8"
                  alt="Logo"
                />
              </div>
              <div className="flex md:hidden cursor-pointer gap-2 px-1 items-center">
                <img
                  src={"/images/token_mobile_logo.png"}
                  className="h-7"
                  alt="Logo"
                />
              </div>
            </Link>
          </div>

          {/* LEFT SIDE: DESKTOP (lg and up) - Unchanged */}
          <div className="hidden pl-2 lg:flex items-center gap-2 lg:gap-2.5">
            <AboutButton />
            <FoundersButton />
          </div>

          {/* Desktop Search Bar (Hidden on Mobile/SM) */}
          <div className="flex-1 hidden lg:block">
            <SearchBar />
          </div>

          {/* RIGHT SIDE: DESKTOP (lg and up) - Unchanged */}
          <div className="hidden lg:flex items-center gap-2 lg:gap-2.5">
            <BotButton />
            <ReferButton />
            <SkillButton />
            <HowItWorksButton />
            <CreateButton />
            <ConnectWalletButton />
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
            <div className="flex justify-center">
              <BotButton />
            </div>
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
