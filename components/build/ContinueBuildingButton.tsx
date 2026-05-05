"use client";

import Link from "next/link";
import { usePrivy } from "@privy-io/react-auth";
import { FiArrowUpRight } from "react-icons/fi";

/**
 * Show a "Continue Building" link to the per-app build experience, but ONLY
 * to the wallet that launched the app. Legacy form-only apps never see this
 * button (the parent decides whether to render based on
 * tokenApps.buildExperienceEnabled — pass `enabled` accordingly).
 *
 * The gate is UX only — the build page itself re-verifies via
 * requireAppCreator on every API call. A non-creator who knows the URL
 * still 404s.
 */

export default function ContinueBuildingButton({
  appId,
  creatorWallet,
  enabled,
}: {
  appId: string;
  creatorWallet: string | null;
  enabled: boolean;
}) {
  const { ready, authenticated, user } = usePrivy();
  const connectedWallet = user?.wallet?.address?.toLowerCase() ?? null;

  if (!enabled || !creatorWallet) return null;
  if (!ready || !authenticated || !connectedWallet) return null;
  if (connectedWallet !== creatorWallet.toLowerCase()) return null;

  return (
    <Link href={`/app/${appId}/build`}>
      <button className="font-normal text-foreground bg-background border border-border rounded-full w-fit px-3 md:px-4 h-[6vh] inline-flex items-center justify-center gap-1.5 leading-none mr-2 hover:border-border-hover cursor-pointer">
        Continue building <FiArrowUpRight />
      </button>
    </Link>
  );
}
