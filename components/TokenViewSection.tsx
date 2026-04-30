"use client";

import dynamic from "next/dynamic";
import { useState, useEffect, useMemo } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { Safari } from "@/components/ui/safari";
import { ChevronDown } from "lucide-react";
import type { TokenAppSummary } from "@/components/TokenAppsGallery";
import AnnouncementFeed from "@/components/AnnouncementFeed";

const panelLoadingClass =
  "h-[70vh] flex items-center justify-center rounded-[2.25rem] border border-border bg-bg text-sm text-muted-foreground ";

const GeckoTerminal = dynamic(() => import("@/components/GeckoTerminal"), {
  ssr: false,
  loading: () => <div className={panelLoadingClass}>Loading chart...</div>,
});

const AppPreview = dynamic(() => import("@/components/AppPreview"), {
  ssr: false,
  loading: () => <div className={panelLoadingClass}>Loading preview...</div>,
});

const VOLUME_REFRESH_MS = 2 * 60 * 1000;

interface TokenViewSectionProps {
  poolAddress: string | null;
  chainId: number;
  contractAddress: string;
  appUrl?: string;
  minidevIdeaId?: string;
  minidevBuildStatus?: string;
  minidevPreviewUrl?: string;
  tokenSource?: string | null;
  tokenAdmin?: string | null;
  deployerAddress?: string | null;
  volume24h: number;
  // When 2+ apps are attached to this token, pass them here. The component
  // renders a chip bar above the preview iframe; clicking a chip swaps the
  // iframe source. Omit or pass [] for single-app tokens — behaviour is
  // then identical to the pre-multi-app era.
  apps?: TokenAppSummary[];
  // Optional go-live URL override for the "Preview mode" banner. On
  // /app/[appId] this is `/app/[appId]/go-live` so the creator lands on
  // the per-app go-live flow instead of the token-primary one. Falls back
  // to /coin/[contractAddress]/go-live.
  goLiveHref?: string;
}

export default function TokenViewSection({
  poolAddress,
  chainId,
  contractAddress,
  appUrl,
  minidevIdeaId,
  minidevBuildStatus,
  minidevPreviewUrl,
  tokenSource,
  tokenAdmin,
  deployerAddress,
  volume24h: initialVolume24h,
  apps,
  goLiveHref,
}: TokenViewSectionProps) {
  const hasMultipleApps = (apps?.length ?? 0) >= 2;
  // The chip bar drives which app's iframe is shown. Default to primary
  // (apps are server-sorted with isPrimary first) so the hero matches the
  // pre-multi-app experience for this token.
  const [selectedAppId, setSelectedAppId] = useState<string | null>(
    apps && apps.length > 0 ? apps[0].id : null,
  );
  const selectedApp = useMemo(
    () => apps?.find((a) => a.id === selectedAppId) ?? apps?.[0] ?? null,
    [apps, selectedAppId],
  );
  const { user, authenticated, getAccessToken } = usePrivy();
  const connectedWallet = user?.wallet?.address?.toLowerCase();

  // Track the app URL locally so the CTA disappears immediately after submission
  const [localAppUrl, setLocalAppUrl] = useState(appUrl ?? null);
  const [urlInput, setUrlInput] = useState("");
  const [submitState, setSubmitState] = useState<"idle" | "loading" | "error">(
    "idle",
  );
  const [errorMsg, setErrorMsg] = useState("");

  const isExternal = tokenSource === "external";

  // Poll for build status updates (so "building" → "preview_ready" updates in real-time)
  const [buildStatus, setBuildStatus] = useState(minidevBuildStatus);
  useEffect(() => {
    if (
      !minidevIdeaId ||
      buildStatus === "completed" ||
      buildStatus === "live" ||
      buildStatus === "preview_ready" ||
      buildStatus === "failed"
    )
      return;

    const pollStatus = async () => {
      try {
        const res = await fetch(
          `/api/our-token?contractAddress=${contractAddress}`,
          { cache: "no-store" },
        );
        if (!res.ok) return;
        const json = await res.json();
        if (json.success && json.data?.minidevBuildStatus) {
          setBuildStatus(json.data.minidevBuildStatus);
        }
      } catch {
        /* silent */
      }
    };

    const interval = setInterval(pollStatus, 10000);
    return () => clearInterval(interval);
  }, [contractAddress, minidevIdeaId, buildStatus]);

  // True only when connected wallet is the token creator
  const isOwner =
    authenticated &&
    !!connectedWallet &&
    !!tokenAdmin &&
    connectedWallet === tokenAdmin.toLowerCase();

  // Show the "add URL" form only to owner when no URL is set yet
  const showAddUrlForm = isExternal && !localAppUrl && isOwner;
  // Show the "no preview" message to everyone else for external tokens without a URL
  const showNoPreview = isExternal && !localAppUrl && !isOwner;

  async function handleSubmitUrl(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    try {
      new URL(trimmed);
    } catch {
      setErrorMsg("Please enter a valid URL (e.g. https://myapp.com)");
      return;
    }

    setSubmitState("loading");
    setErrorMsg("");
    try {
      const authToken = await getAccessToken();
      const res = await fetch(`/api/v1/coin/${contractAddress}/app-url`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ appUrl: trimmed }),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        setErrorMsg(json.message || "Failed to save URL. Please try again.");
        setSubmitState("error");
        return;
      }
      setLocalAppUrl(trimmed);
      setUrlInput("");
      setSubmitState("idle");
    } catch {
      setErrorMsg("Network error. Please try again.");
      setSubmitState("error");
    }
  }

  // App Preview tab is shown for minidev builds, tokens with a URL, OR external tokens
  // (external tokens always get the tab so owners/visitors see the right state)
  const hasAppPreview = !!(
    localAppUrl ||
    minidevIdeaId ||
    tokenSource === "minidev" ||
    tokenSource === "external"
  );

  const [activeTab, setActiveTab] = useState<"gecko" | "preview">("preview");
  const [volume24h, setVolume24h] = useState(initialVolume24h);
  const [isSelectOpen, setIsSelectOpen] = useState(false);

  useEffect(() => {
    const fetchVolume = async () => {
      try {
        const res = await fetch(
          `/api/market-data?tokenAddress=${contractAddress}&live=true`,
        );
        if (!res.ok) return;
        const json = await res.json();
        if (json.success && json.data?.volume?.h24 !== undefined) {
          setVolume24h(json.data.volume.h24);
        }
      } catch {
        /* silent */
      }
    };

    const interval = setInterval(fetchVolume, VOLUME_REFRESH_MS);
    return () => clearInterval(interval);
  }, [contractAddress]);

  const tabs = [
    { id: "preview", label: "App Preview" },
    { id: "gecko", label: "GeckoTerminal" },
  ] as const;

  return (
    <section className="flex flex-col">
      {/* Preview mode banner — above everything */}
      {isOwner && buildStatus === "preview_ready" && minidevIdeaId && (
        <div className="flex items-center justify-between px-5 py-3 mb-3 rounded-2xl border border-primary/20 bg-primary/5">
          <span className="text-sm font-medium text-foreground">
            Preview mode{" "}
            <span className="text-muted-foreground font-normal">
              — using platform keys
            </span>
          </span>
          <a
            href={goLiveHref ?? `/coin/${contractAddress}/go-live`}
            className="px-5 py-2 bg-text text-bg text-sm font-semibold rounded-full hover:opacity-90 transition-opacity"
          >
            Go Live
          </a>
        </div>
      )}
      {buildStatus === "building" && (
        <div className="flex items-center gap-2.5 px-5 py-3 mb-3 rounded-2xl border border-yellow-200 bg-yellow-50">
          <div className="w-2 h-2 rounded-full bg-yellow-400 animate-pulse" />
          <span className="text-sm font-medium text-yellow-700">
            Building your app...
          </span>
        </div>
      )}

      {/* Tabs / Select Container — also hosts the multi-app chip bar on the
          left side so the two pill rows share one visual line instead of
          stacking. */}
      <div className="flex items-center justify-between gap-3 pl-4 md:pl-12 pr-4 md:pr-12 -mb-[21px] z-20">
        {/* Multi-app chips — left side. Renders only when 2+ apps exist AND
            the App Preview tab is active; they're irrelevant when showing the
            GeckoTerminal chart. */}
        {hasMultipleApps && apps && activeTab === "preview" ? (
          <div
            role="tablist"
            aria-label="Apps attached to this token"
            className="flex gap-2 overflow-x-auto scrollbar-hide min-w-0"
          >
            {apps.map((app) => {
              const active = selectedApp?.id === app.id;
              return (
                <button
                  key={app.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedAppId(app.id)}
                  className={[
                    "shrink-0 inline-flex items-center gap-2 pl-1 pr-4 py-1 rounded-full border transition-all duration-150 shadow-sm",
                    active
                      ? "bg-text text-bg border-text"
                      : "bg-bg text-foreground border-border hover:border-border-hover",
                  ].join(" ")}
                >
                  <span className="relative w-7 h-7 rounded-full overflow-hidden bg-white shrink-0">
                    {app.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={app.imageUrl}
                        alt=""
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="block w-full h-full bg-gradient-to-br from-gray-200 to-gray-300" />
                    )}
                  </span>
                  <span className="text-sm font-medium whitespace-nowrap">
                    {app.name}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <span />
        )}

        {/* MOBILE: Custom Select (Visible below 'md') */}
        <div className="relative md:hidden w-48">
          <button
            onClick={() => setIsSelectOpen(!isSelectOpen)}
            className="flex items-center text-nowrap justify-between w-full px-5 py-2.5 bg-bg border border-border rounded-full text-sm font-medium text-foreground"
          >
            {tabs.find((t) => t.id === activeTab)?.label}
            <ChevronDown
              className={`w-4 h-4 transition-transform ${isSelectOpen ? "rotate-180" : ""}`}
            />
          </button>

          {isSelectOpen && (
            <div className="absolute top-full mt-2 w-full bg-background border border-border rounded-2xl shadow-xl overflow-hidden animate-in fade-in zoom-in duration-200">
              {tabs
                .filter((tab) => tab.id === "gecko" || hasAppPreview)
                .map((tab) => (
                  <button
                    key={tab.id}
                    className={`w-full text-left px-5 py-3 text-sm transition-colors hover:bg-accent ${
                      activeTab === tab.id
                        ? "text-foreground font-bold"
                        : "text-muted-subtle"
                    }`}
                    onClick={() => {
                      setActiveTab(tab.id);
                      setIsSelectOpen(false);
                    }}
                  >
                    {tab.label}
                  </button>
                ))}
            </div>
          )}
        </div>

        {/* DESKTOP: Tabs (Visible 'md' and up) */}
        <div className="hidden md:flex gap-2">
          {tabs
            .filter((tab) => tab.id === "gecko" || hasAppPreview)
            .map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center text-nowrap px-6 py-2 rounded-full border text-sm font-medium transition-all shadow-sm ${
                  activeTab === tab.id
                    ? "bg-background border-border text-foreground"
                    : "bg-bg-tertiary border-border text-gray-400 hover:bg-gray-200"
                }`}
              >
                {tab.label}
              </button>
            ))}
        </div>
      </div>

      {/* Content Area */}
      <div className="z-10">
        {activeTab === "gecko" || !hasAppPreview ? (
          /* ── GeckoTerminal chart ── */
          poolAddress ? (
            <GeckoTerminal poolAddress={poolAddress} chainId={chainId} />
          ) : (
            <div className="h-[70vh] flex items-center justify-center bg-gray-50 rounded-[2.25rem] text-gray-400 italic border border-border">
              Chart not available
            </div>
          )
        ) : showAddUrlForm ? (
          /* ── Owner: link your app URL ── */
          <div className="rounded-[2.25rem] h-[70vh] border border-border bg-background flex items-center justify-center p-6">
            <div className="w-full max-w-sm flex flex-col gap-5">
              <div className="text-center">
                <p className="font-semibold text-foreground text-base mb-1">
                  Link your app
                </p>
                <p className="text-sm text-muted-foreground">
                  Add your app URL to show an interactive preview here. This can
                  only be set once.
                </p>
              </div>
              <form onSubmit={handleSubmitUrl} className="flex flex-col gap-3">
                <input
                  type="url"
                  value={urlInput}
                  onChange={(e) => {
                    setUrlInput(e.target.value);
                    setErrorMsg("");
                  }}
                  placeholder="https://myapp.example.com"
                  className="w-full px-4 py-3 rounded-xl border border-border bg-bg-secondary text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:border-border-hover"
                  autoFocus
                />
                {errorMsg && <p className="text-xs text-red-500">{errorMsg}</p>}
                <button
                  type="submit"
                  disabled={submitState === "loading" || !urlInput.trim()}
                  className="w-full py-3 rounded-xl bg-foreground text-bg text-sm font-medium disabled:opacity-50 transition-opacity"
                >
                  {submitState === "loading" ? "Saving..." : "Save URL"}
                </button>
              </form>
            </div>
          </div>
        ) : showNoPreview ? (
          /* ── Non-owner: no preview available ── */
          <div className="rounded-[2.25rem] h-[70vh] border border-border bg-background flex items-center justify-center p-6">
            <div className="text-center max-w-xs">
              <p className="font-semibold text-foreground text-base mb-2">
                No preview available
              </p>
              <p className="text-sm text-muted-foreground leading-relaxed">
                If you are the owner, connect with the creator wallet to link an
                app.
              </p>
            </div>
          </div>
        ) : (
          /* ── Preview area: primary uses AppPreview (with build-status
                 machinery), secondary uses a bare Safari-wrapped iframe. The
                 outer container and inner wrapper MUST match AppPreview's
                 structure exactly so switching chips doesn't change the
                 Safari frame's vertical position. See AppPreview.tsx line 106
                 for the source of the p-4 / max-w-5xl / rounded-border
                 pattern we're mirroring here. ── */
          <div className="rounded-[2.25rem] h-[70vh] overflow-hidden bg-background">
            {selectedApp && !selectedApp.isPrimary ? (
              <div className="w-full h-full p-4 rounded-[2.25rem] border overflow-hidden flex items-center justify-center bg-background/50">
                <div className="w-full max-w-5xl">
                  <div className="w-full">
                    {selectedApp.url ? (
                      <Safari url={selectedApp.url} className="w-full mt-2">
                        <div className="relative w-full h-full bg-white">
                          <iframe
                            // key forces remount when switching apps; avoids
                            // stale state in the iframe from the previous one.
                            key={selectedApp.id}
                            title={selectedApp.name}
                            src={selectedApp.url}
                            className="w-full h-full border-none"
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
                          />
                        </div>
                      </Safari>
                    ) : (
                      <Safari url="" className="w-full mt-2">
                        <div className="flex items-center justify-center w-full h-full bg-background text-muted-foreground text-sm">
                          {selectedApp.minidevBuildStatus === "building"
                            ? "Building…"
                            : "No preview available yet"}
                        </div>
                      </Safari>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <AppPreview
                url={selectedApp?.url || localAppUrl || ""}
                contractAddress={contractAddress}
                minidevIdeaId={minidevIdeaId}
                volume24h={volume24h}
                tokenAdmin={tokenAdmin}
              />
            )}
          </div>
        )}
      </div>

      {/* Preview Status + Go Live — intentionally empty here, moved ABOVE the content area */}

      <AnnouncementFeed
        tokenAddress={contractAddress}
        deployerAddress={deployerAddress}
        tokenAdmin={tokenAdmin}
      />
    </section>
  );
}
