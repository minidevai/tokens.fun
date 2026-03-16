"use client";

import CreateButton from "./CreateButton";
import ConnectWalletButton from "./ConnectWallet";
import Link from "next/link";
import SearchBar from "./SearchBar";
import { HowItWorksButton } from "./HowItWorksButton";
import { SkillButton } from "./SkillButton";
import { ReferButton } from "./ReferButton";
// import TickerBar from "./TickerBar";

export default function Navbar() {
  return (
    <nav className="sticky bg-bg border-b top-0 z-40">
      {/* <TickerBar /> */}
      <div className="w-full mx-auto px-2 sm:px-2 lg:px-4">
        <div className="flex items-center h-16 lg:h-[12vh]">
          {/* Logo */}
          <div className="relative">
            <Link href={"/"}>
              <div className="hidden md:flex cursor-pointer gap-2 px-2 items-center">
                <img src={"/images/token_logo.png"} className="h-6 md:h-8" />
              </div>
              <div className="flex md:hidden cursor-pointer gap-2 px-1 items-center">
                <img src={"/images/token_mobile_logo.png"} className="h-7" />
              </div>
            </Link>
          </div>
          <div className="flex-1 hidden md:block">
            <SearchBar />
          </div>
          <div className="flex-1  md:hidden" />
          {/* Right side - mobile */}
          <div className="flex md:hidden items-center gap-2 md:gap-2.5">
            <SearchBar />
            <ReferButton />
            <SkillButton />
            <HowItWorksButton />
            <CreateButton />
            <ConnectWalletButton />
          </div>
          {/* Right side - desktop */}
          <div className="md:flex hidden items-center gap-2 md:gap-2.5">
            <ReferButton />
            <SkillButton />
            <HowItWorksButton />
            <CreateButton />
            <ConnectWalletButton />
          </div>
        </div>
      </div>
    </nav>
  );
}
