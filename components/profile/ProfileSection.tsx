"use client";

import { useEffect, useState } from "react";
import { SiFarcaster } from "react-icons/si";
import { FaXTwitter } from "react-icons/fa6";
import { IoMdClose } from "react-icons/io";
import { usePrivy } from "@privy-io/react-auth";
import TokenCard, { TokenCardData } from "./TokenCard";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface SocialProfile {
  avatarUrl?: string;
  displayName?: string;
  username?: string;
  farcaster?: { avatarUrl?: string; displayName?: string; username?: string };
  twitter?: { avatarUrl?: string; displayName?: string; username?: string };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
async function fetchSocialProfile(
  farcasterUsername?: string | null,
  twitterHandle?: string | null,
): Promise<SocialProfile | null> {
  if (!farcasterUsername && !twitterHandle) return null;
  try {
    const params = new URLSearchParams();
    if (farcasterUsername) params.set("farcasterUsername", farcasterUsername);
    if (twitterHandle) params.set("twitterHandle", twitterHandle);
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000"}/api/social-profile?${params.toString()}`,
      { next: { revalidate: 3600 } },
    );
    if (!res.ok) return null;
    const json = await res.json();
    return json.success ? json.data : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Inline Socials Modal
// ---------------------------------------------------------------------------
function SocialsModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { user, linkFarcaster, linkTwitter, unlinkFarcaster, unlinkTwitter } =
    usePrivy();

  if (!open) return null;

  const farcasterAccount = user?.linkedAccounts?.find(
    (account: any) => account.type === "farcaster",
  ) as any;
  const twitterAccount = user?.linkedAccounts?.find(
    (account: any) => account.type === "twitter_oauth",
  ) as any;

  return (
    <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-background rounded-[3rem] p-0 w-full max-w-lg border border-border flex flex-col overflow-hidden">
        <div className="bg-background px-8 py-6 border-b border-border flex items-center justify-between">
          <h2 className="text-xl font-bold text-foreground">Socials</h2>
          <IoMdClose
            className="h-5 w-5 cursor-pointer text-muted-foreground hover:text-foreground transition-colors"
            onClick={onClose}
          />
        </div>

        <div className="p-8 overflow-y-auto space-y-3">
          {/* Farcaster */}
          <div className="flex items-center justify-between p-4 bg-background rounded-3xl border border-border">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full flex items-center justify-center">
                <img
                  src={"/images/farcaster.svg"}
                  className="rounded-full w-8 h-8"
                  alt="Farcaster"
                />
              </div>
              <div>
                <p className="text-sm font-medium text-foreground">Farcaster</p>
                <p className="text-xs text-muted-foreground">
                  {farcasterAccount
                    ? `@${farcasterAccount.username || farcasterAccount.displayName}`
                    : "Not connected"}
                </p>
              </div>
            </div>
            {farcasterAccount ? (
              <button
                onClick={() => unlinkFarcaster(farcasterAccount.fid!)}
                className="px-4 py-2 text-negative bg-error-50 text-xs font-bold rounded-full hover:bg-error-100 transition-colors"
              >
                Disconnect
              </button>
            ) : (
              <button
                onClick={() => linkFarcaster()}
                className="px-4 py-2 text-purple-600 bg-purple-50 text-xs font-bold rounded-full hover:bg-purple-100 transition-colors"
              >
                Connect
              </button>
            )}
          </div>

          {/* X (Twitter) */}
          <div className="flex items-center justify-between p-4 bg-background rounded-3xl border border-border">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full flex items-center justify-center text-foreground">
                <svg
                  className="w-4 h-4"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                >
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
              </div>
              <div>
                <p className="text-sm font-medium text-foreground">X</p>
                <p className="text-xs text-muted-foreground">
                  {twitterAccount
                    ? `@${twitterAccount.username}`
                    : "Not connected"}
                </p>
              </div>
            </div>
            {twitterAccount ? (
              <button
                onClick={() =>
                  twitterAccount.subject &&
                  unlinkTwitter(twitterAccount.subject)
                }
                className="px-4 py-2 text-negative bg-error-50 text-xs font-bold rounded-full hover:bg-error-100 transition-colors"
              >
                Disconnect
              </button>
            ) : (
              <button
                onClick={() => linkTwitter()}
                className="px-4 py-2 text-foreground bg-gray-100 text-xs font-bold rounded-full hover:bg-border transition-colors"
              >
                Connect
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Profile Header
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Profile Header
// ---------------------------------------------------------------------------
function ProfileHeader({ profile }: { profile: SocialProfile | null }) {
  const { user } = usePrivy();
  const [modalOpen, setModalOpen] = useState(false);

  const farcasterAccount = user?.linkedAccounts?.find(
    (a: any) => a.type === "farcaster",
  ) as any;
  const twitterAccount = user?.linkedAccounts?.find(
    (a: any) => a.type === "twitter_oauth" || a.type === "twitter",
  ) as any;

  const hasSocials = !!farcasterAccount || !!twitterAccount;
  const walletAddress = user?.wallet?.address;
  const shortAddress = walletAddress
    ? `${walletAddress.slice(0, 6)}...${walletAddress.slice(-4)}`
    : "anonymous";

  const displayName = hasSocials
    ? (profile?.displayName ??
      farcasterAccount?.displayName ??
      twitterAccount?.name ??
      "Anonymous User")
    : shortAddress;

  const handle = hasSocials
    ? (profile?.farcaster?.username ??
      profile?.twitter?.username ??
      farcasterAccount?.username ??
      twitterAccount?.username ??
      "anonymous")
    : shortAddress;

  // Waterfall logic + Twitter High-Res Fix
  let avatarUrl =
    profile?.farcaster?.avatarUrl ||
    profile?.twitter?.avatarUrl ||
    profile?.avatarUrl ||
    twitterAccount?.profile_picture_url ||
    twitterAccount?.profilePictureUrl ||
    farcasterAccount?.pfp;

  if (avatarUrl?.includes("twimg.com")) {
    avatarUrl = avatarUrl.replace("_normal.", "_400x400.");
  }

  // Fallback Logic: Green gradient + First Letter
  const firstLetter = (displayName || handle || "A").charAt(0).toUpperCase();

  return (
    <>
      <div className="relative w-full">
        {/* Banner */}
        <div className="relative h-44 w-full overflow-hidden bg-secondary border-b border-border"></div>

        {/* Identity Row */}
        <div className="relative px-6 md:px-10 pb-6">
          <div className="flex flex-row items-end justify-between gap-4">
            <div className="flex items-end gap-5">
              {/* Avatar Container */}
              <div className="relative -mt-14 shrink-0">
                <div className="w-24 h-24 md:w-28 md:h-28 rounded-[2.5rem] border-4 border-bg overflow-hidden bg-gray-100 flex items-center justify-center relative">
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt={displayName}
                      className="w-full h-full object-cover relative z-10"
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        (e.target as HTMLImageElement).style.display = "none";
                      }}
                    />
                  ) : null}

                  {/* The Green Gradient Fallback (Visible if no avatarUrl or if img fails) */}
                  <div className="absolute inset-0 bg-gradient-to-br from-green-400 to-green-600 flex items-center justify-center text-white text-3xl md:text-4xl font-bold">
                    {firstLetter}
                  </div>
                </div>

                {/* Social badge */}
                {hasSocials && (
                  <div
                    className={`absolute bottom-0.5 right-0.5 w-7 h-7 rounded-full border-2 border-bg flex items-center justify-center z-20 ${!!farcasterAccount ? "bg-white" : "bg-black"}`}
                  >
                    {!!farcasterAccount ? (
                      <SiFarcaster className="w-3.5 h-3.5 text-purple-700" />
                    ) : (
                      <FaXTwitter className="w-3 h-3 text-white" />
                    )}
                  </div>
                )}
              </div>

              {/* Name + Handle */}
              <div className="pb-1">
                <div className="flex items-center gap-3 flex-wrap">
                  <h1 className="text-foreground text-2xl md:text-3xl font-bold leading-none">
                    {displayName}
                  </h1>
                </div>
                <p className="text-subtle-foreground text-sm mt-1">
                  {hasSocials ? `@${handle}` : "Wallet Address"}
                </p>
              </div>
            </div>

            {/* Socials Button */}
            {hasSocials ? (
              <div className="pb-1">
                <button
                  onClick={() => setModalOpen(true)}
                  className="bg-foreground text-background px-5 py-2.5 rounded-full font-bold text-sm hover:bg-text-muted transition-colors cursor-pointer"
                >
                  Disconnect
                </button>
              </div>
            ) : (
              <div className="pb-1">
                <button
                  onClick={() => setModalOpen(true)}
                  className="bg-foreground text-background px-5 py-2.5 rounded-full font-bold text-sm hover:bg-text-muted transition-colors cursor-pointer"
                >
                  Connect
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <SocialsModal open={modalOpen} onClose={() => setModalOpen(false)} />
    </>
  );
}

// ---------------------------------------------------------------------------
// Empty State
// ---------------------------------------------------------------------------
function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-6 text-center">
      <div className="p-14 rounded-[3rem] border border-border bg-secondary w-full max-w-2xl">
        <h2 className="text-foreground text-xl font-bold mb-3">
          Launch your onchain app now
        </h2>
        <p className="text-muted-foreground text-sm max-w-md mx-auto mb-8 leading-relaxed">
          Bring an idea. We generate a working app — frontend, backend, and
          smart contracts — and create a token alongside it.
        </p>
        <a
          href="/create"
          className="inline-flex items-center gap-2 bg-primary hover:bg-primary/90 text-white font-bold px-8 py-3.5 rounded-full text-sm transition-colors"
        >
          Launch
        </a>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Unauthenticated State
// ---------------------------------------------------------------------------
function UnauthenticatedState() {
  const { login } = usePrivy();

  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] py-12 px-6 text-center">
      <div className="p-14 rounded-[3rem] border border-border bg-background w-full max-w-lg">
        <h2 className="text-foreground text-2xl font-bold mb-3">
          Connect your Wallet
        </h2>
        <p className="text-muted-foreground text-sm mb-8 leading-relaxed">
          Please connect your wallet to view your profile, manage your deployed
          agents, and get started.
        </p>
        <button
          onClick={login}
          className="inline-flex items-center gap-2 bg-primary hover:bg-primary/90 transition-colors text-white font-bold px-8 py-4 rounded-full text-sm"
        >
          Connect Wallet
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// ProfileSection
// ---------------------------------------------------------------------------
interface ProfileSectionProps {
  farcasterUsername?: string | null;
  twitterHandle?: string | null;
  tokens?: TokenCardData[];
}

export default function ProfileSection({
  tokens = [],
}: {
  tokens?: TokenCardData[];
}) {
  const { ready, authenticated, user } = usePrivy();
  const [profile, setProfile] = useState<SocialProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // 1. Extract handles directly from Privy state
    const farcaster = user?.linkedAccounts?.find(
      (a: any) => a.type === "farcaster",
    ) as any;
    const twitter = user?.linkedAccounts?.find(
      (a: any) => a.type === "twitter_oauth",
    ) as any;

    const fHandle = farcaster?.username;
    const tHandle = twitter?.username;

    // 2. Only fetch if we actually have handles to search for
    if (fHandle || tHandle) {
      setLoading(true);
      fetchSocialProfile(fHandle, tHandle).then((p) => {
        setProfile(p);
        setLoading(false);
      });
    } else {
      setLoading(false);
    }
  }, [user]); // Re-run whenever user links/unlinks an account

  if (!ready)
    return (
      <div className="min-h-screen flex items-center justify-center">
        Loading...
      </div>
    );
  if (!authenticated) return <UnauthenticatedState />;

  return (
    <section className="min-h-screen bg-bg">
      <ProfileHeader profile={profile} />

      <div className="px-4 md:px-10 mt-4 pb-20">
        {loading ? (
          <div className="animate-pulse">Loading Tokens...</div>
        ) : tokens.length === 0 ? (
          <EmptyState />
        ) : (
          <div className="space-y-6 py-6">
            {tokens.map((token) => (
              <TokenCard key={token.tokenAddress} data={token} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
