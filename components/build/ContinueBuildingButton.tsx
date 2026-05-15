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
 *
 * When `keysMissing` is true (the app is in preview-mode, running on
 * platform keys), a small amber notification dot is added to the button
 * — same signal that used to live in the dedicated "Preview mode — using
 * platform keys" banner on the token page, repositioned to the place
 * where the user is most likely to click through to fix it. The actual
 * keys editor opens via the banner ABOVE THE CHAT INPUT inside the
 * build experience (we deliberately do NOT open a modal on this click;
 * the user has to choose to open the editor from inside the chat).
 */

export default function ContinueBuildingButton({
  appId,
  creatorWallet,
  enabled,
  keysMissing = false,
}: {
  appId: string;
  creatorWallet: string | null;
  enabled: boolean;
  keysMissing?: boolean;
}) {
  const { ready, authenticated, user } = usePrivy();
  const connectedWallet = user?.wallet?.address?.toLowerCase() ?? null;

  if (!enabled || !creatorWallet) return null;
  if (!ready || !authenticated || !connectedWallet) return null;
  if (connectedWallet !== creatorWallet.toLowerCase()) return null;

  return (
    <Link href={`/app/${appId}/build`}>
      <button
        className="relative font-normal text-foreground bg-background border border-border rounded-full w-fit px-3 md:px-4 h-[6vh] inline-flex items-center justify-center gap-1.5 leading-none mr-2 hover:border-border-hover cursor-pointer"
        title={keysMissing ? "API keys not set — your app is running on platform keys. Click to add yours." : undefined}
      >
        Continue building <FiArrowUpRight />
        {keysMissing ? (
          // Notification dot — amber rather than red, since this is a
          // "task not finished" signal, not an error. The outer ring
          // creates a soft pulse so it's noticeable in peripheral vision
          // without being loud. `aria-label` is what screen readers
          // announce; sighted users get the `title` tooltip on hover.
          <span
            aria-label="API keys not set"
            className="absolute -top-1 -right-1 flex h-3 w-3"
          >
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-60" />
            <span className="relative inline-flex rounded-full h-3 w-3 bg-amber-500 border-2 border-background" />
          </span>
        ) : null}
      </button>
    </Link>
  );
}
