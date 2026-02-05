"use client";

import CreateButton from "./CreateButton";
import ConnectWalletButton from "./ConnectWallet";
import Link from "next/link";
// import TickerBar from "./TickerBar";

export default function Navbar() {
  return (
    <nav className="sticky bg-bg border-b top-0 z-40">
      {/* <TickerBar /> */}
      <div className="w-full mx-auto px-2 sm:px-2 lg:px-4">
        <div className="flex items-center justify-between h-16 lg:h-[12vh]">
          {/* Logo */}
          <div className="relative">
            <Link href={"/"}>
              <div className="flex cursor-pointer gap-2 px-2 items-center">
                <img src={"/images/token_logo.png"} className="h-6 md:h-8" />
              </div>
            </Link>
          </div>

          {/* Right side */}
          <div className="flex items-center gap-3">
            <CreateButton />
            <ConnectWalletButton />
          </div>
        </div>
      </div>
    </nav>
  );
}
