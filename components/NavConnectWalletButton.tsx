"use client";

import ConnectWalletButton from "./ConnectWallet";

interface NavConnectWalletButtonProps {
  authMode?: "context" | "isolated";
}

export default function NavConnectWalletButton({
  authMode = "isolated",
}: NavConnectWalletButtonProps) {
  return <ConnectWalletButton />;
}
