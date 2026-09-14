"use client";

import dynamic from "next/dynamic";
import { useState, useEffect, useMemo, useCallback } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { Safari } from "@/components/ui/safari";
import { ChevronDown } from "lucide-react";
import type { TokenAppSummary } from "@/components/TokenAppsGallery";
import BuybacksHistory from "@/components/coin/BuybacksHistory";
import AgentAppsGrid from "@/components/coin/AgentAppsGrid";
import AppPreviewLogs from "@/components/coin/AppPreviewLogs";
import AgentActivityPanel, {
  type AgentActivityData,
} from "@/components/coin/AgentActivityPanel";
import DashboardPanel, {
  type AgentDashboardData,
} from "@/components/coin/DashboardPanel";
import { Ipad } from "../ui/ipad";
import { getNumeraire } from "@/lib/launch/numeraires";

const panelLoadingClass =
  "h-[70vh] flex items-center justify-center rounded-[2.25rem] border border-border bg-background text-sm text-muted-foreground ";

const GeckoTerminal = dynamic(() => import("@/components/coin/GeckoTerminal"), {
  ssr: false,
  loading: () => <div className={panelLoadingClass}>Loading chart...</div>,
});

// Stock-paired coins (Base tokenized-stock numeraires) have no GeckoTerminal pool
// to embed, so they render a native on-chain price chart instead. See
// NativePriceChart / /api/coin/[id]/price-series.
const NativePriceChart = dynamic(() => import("@/components/coin/NativePriceChart"), {
  ssr: false,
  loading: () => <div className={panelLoadingClass}>Loading chart...</div>,
});

const AppPreview = dynamic(() => import("@/components/coin/AppPreview"), {
  ssr: false,
  loading: () => <div className={panelLoadingClass}>Loading preview...</div>,
});

interface TokenViewSectionProps {
  poolAddress: string | null;
  chainId: number;
  contractAddress: string;
  // The coin's paired numeraire (deployed_tokens.paired_token). When it is a
  // display:"twap-usd" numeraire (a Base tokenized stock), GeckoTerminal has no
  // pool to embed, so the chart tab renders NativePriceChart instead.
  pairedToken?: string | null;
  appUrl?: string;
  minidevIdeaId?: string;
  minidevBuildStatus?: string;
  minidevPreviewUrl?: string;
  tokenSource?: string | null;
  tokenAdmin?: string | null;
  deployerAddress?: string | null;
  // When 2+ apps are attached to this token, pass them here. The component
  // renders a chip bar above the preview iframe; clicking a chip swaps the
  // iframe source. Omit or pass [] for single-app tokens — behaviour is
  // then identical to the pre-multi-app era.
  apps?: TokenAppSummary[];
  // "agent" tweaks this section for the agent page: apps come from the DB only
  // (no manual "Link your app" form), the apps tab is labelled "Agentic apps",
  // the X announcement feed is hidden, and a public Buybacks tab is shown.
  variant?: "coin" | "agent";
  // Whether this agent has a buyback configured (drives the Buybacks tab).
  buybackConfigured?: boolean;
  // Agent-only. When present (agent page), adds the "Agent Activity" tab
  // (apps/activity/branding) that toggles with the chart. Omitted on non-agent
  // coins → no tab.
  agentActivity?: AgentActivityData;
  // Agent-only. Adds the "Dashboard" tab (financials: revenue, expenses, P&L,
  // buyback). Omitted on non-agent coins → no tab.
  dashboard?: AgentDashboardData;
  // MINI is the platform's own token: the X announcement feed is suppressed and
  // the "App Preview" tab is relabelled "Agent Activity" (same iframe content).
  isMini?: boolean;
  // When false, the App Preview tab + iframe are never rendered (chart only).
  // The /coin/[id] token-overview page passes false so a stray app_url doesn't
  // render an embedded app; /agent and /app keep their previews (default true).
  showAppPreview?: boolean;
  // goLiveHref prop removed 2026-05-15 alongside the "Preview mode — using
  // platform keys" banner it powered. The keys-setup affordance now lives
  // in the Continue Building flow (notification dot on the button + chat
  // banner + side panel), so the token page no longer needs to know about
  // the go-live URL.
}

export default function TokenViewSection({
  poolAddress,
  chainId,
  contractAddress,
  pairedToken,
  appUrl,
  minidevIdeaId,
  minidevBuildStatus,
  minidevPreviewUrl,
  tokenSource,
  tokenAdmin,
  deployerAddress,
  apps,
  variant = "coin",
  buybackConfigured = false,
  isMini = false,
  agentActivity,
  dashboard,
  showAppPreview = true,
}: TokenViewSectionProps) {
  const isAgent = variant === "agent";
  // A coin paired against a display:"twap-usd" numeraire (Base tokenized stock)
  // has no GeckoTerminal pool, so the chart tab uses the native chart instead.
  const isStockPaired =
    getNumeraire(chainId, pairedToken)?.display === "twap-usd";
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

  // Pull fresh build status from the server. Used both by the polling loop
  // below AND by the visibility/focus listeners further down. Defined once
  // so the two code paths share semantics.
  const refreshBuildStatus = useCallback(async () => {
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
  }, [contractAddress]);

  // Active polling loop — runs while build is in flight, stops once we hit
  // a terminal-ish state.
  useEffect(() => {
    if (
      !minidevIdeaId ||
      buildStatus === "completed" ||
      buildStatus === "live" ||
      buildStatus === "preview_ready" ||
      buildStatus === "failed"
    )
      return;

    const interval = setInterval(refreshBuildStatus, 10000);
    return () => clearInterval(interval);
  }, [minidevIdeaId, buildStatus, refreshBuildStatus]);

  // Re-fetch on visibility / focus return. The polling loop stops once
  // status is preview_ready (or terminal). But the Router Cache can serve
  // stale HTML when the user comes back from another route (e.g. Continue
  // Building → /app/[appId]/build → browser back → /coin/[id]). The
  // Go Live banner depends on buildStatus matching live DB state, and
  // without this re-fetch the UI freezes on whatever value was cached at
  // the time of the last poll. Listening on visibility AND focus catches
  // browser-back, tab-switch, and minimise/restore in one go.
  useEffect(() => {
    if (!minidevIdeaId) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void refreshBuildStatus();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [minidevIdeaId, refreshBuildStatus]);

  // True only when connected wallet is the token creator
  const isOwner =
    authenticated &&
    !!connectedWallet &&
    !!tokenAdmin &&
    connectedWallet === tokenAdmin.toLowerCase();

  // Show the "add URL" form only to owner when no URL is set yet. Never for
  // agents — their apps come from the DB (built via the Skill), not a manual URL.
  const showAddUrlForm = isExternal && !localAppUrl && isOwner && !isAgent;
  // Show the "no preview" message to everyone else for external tokens without a URL
  const showNoPreview = isExternal && !localAppUrl && !isOwner && !isAgent;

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
  const hasAppPreview =
    showAppPreview &&
    !!(
      localAppUrl ||
      minidevIdeaId ||
      tokenSource === "minidev" ||
      tokenSource === "external"
    );

  const [activeTab, setActiveTab] = useState<
    "gecko" | "preview" | "buybacks" | "activity" | "dashboard"
  >(isAgent && dashboard ? "dashboard" : showAppPreview ? "preview" : "gecko");
  const [isSelectOpen, setIsSelectOpen] = useState(false);
  const [isAppSelectOpen, setIsAppSelectOpen] = useState(false);

  const tabs = [
    // Agents normally don't get the app-iframe "preview" tab — their apps live
    // in the Agent Activity feed. Exception: an agent that connected a direct
    // app URL (localAppUrl) DOES get an "App Preview" tab so its live app shows
    // beside the GeckoTerminal chart. Non-agents always keep it.
    ...(!isAgent || localAppUrl
      ? [
          {
            id: "preview" as const,
            label: isMini ? "Agent Activity" : "App Preview",
          },
        ]
      : []),
    { id: "gecko" as const, label: "GeckoTerminal" },
    // Agent Activity tab — only on the agent page, toggles with the chart.
    ...(isAgent && agentActivity
      ? [{ id: "activity" as const, label: "Agent Activity" }]
      : []),
    // Dashboard tab (financials) — only on the agent page.
    ...(isAgent && dashboard
      ? [{ id: "dashboard" as const, label: "Dashboard" }]
      : []),
    // Public Buybacks tab — only on the agent page when a buyback is configured.
    ...(isAgent && buybackConfigured
      ? [{ id: "buybacks" as const, label: "Buybacks" }]
      : []),
  ];

  return (
    <section className="flex flex-col">
      {/* Preview-mode banner removed 2026-05-15 — the "using platform keys /
          Go Live" affordance moved into the Continue Building flow itself
          (a notification dot on the Continue Building button + a dismissible
          banner above the chat input → opens the always-on API keys side
          panel). The banner here was easy to ignore because the user had
          already left the chat context that produced it; pulling the
          affordance into the place where the user is actually working
          increases the chance they finish setup. See ContinueBuildingButton
          and ChatPanel for the new placements. */}
      {/* Yellow "Building your app..." banner removed 2026-05 — the iframe
          area now renders its own loading state with the same info, so the
          double-render of "still building" was redundant noise. */}

      {/* Tabs / Select Container — also hosts the multi-app chip bar on the
          left side so the two pill rows share one visual line instead of
          stacking. */}
      <div className="flex items-center justify-between gap-3 pl-4 md:pl-12 pr-4 md:pr-12 -mb-[21px] z-20">
        {/* Multi-app chips — left side. Renders only when 2+ apps exist AND
            the App Preview tab is active; they're irrelevant when showing the
            GeckoTerminal chart. */}
        {hasMultipleApps && apps && activeTab === "preview" && !isAgent && hasAppPreview ? (
          <div className="relative w-48">
            <button
              onClick={() => setIsAppSelectOpen(!isAppSelectOpen)}
              className="flex items-center justify-between w-full px-5 py-2.5 bg-background border border-border rounded-full text-sm font-medium text-foreground hover:border-border-hover transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2 truncate">
                <span className="relative w-5 h-5 rounded-full overflow-hidden bg-white shrink-0 border border-border">
                  {selectedApp?.imageUrl ? (
                    <img
                      src={selectedApp.imageUrl}
                      alt=""
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="block w-full h-full bg-gradient-to-br from-gray-200 to-gray-300" />
                  )}
                </span>
                <span className="truncate">
                  {selectedApp?.name || "Select App"}
                </span>
              </div>
              <ChevronDown
                className={`w-4 h-4 ml-2 shrink-0 transition-transform ${isAppSelectOpen ? "rotate-180" : ""}`}
              />
            </button>

            {isAppSelectOpen && (
              <>
                {/* Invisible overlay to close menu when clicking outside */}
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setIsAppSelectOpen(false)}
                />
                <div className="absolute top-full left-0 mt-2 w-full bg-background border border-border rounded-2xl overflow-hidden animate-in fade-in zoom-in duration-200 z-50">
                  <div className="max-h-60 overflow-y-auto scrollbar-hide">
                    {apps.map((app) => (
                      <button
                        key={app.id}
                        className={`w-full text-left px-5 py-3 text-sm transition-colors hover:bg-accent flex items-center gap-3 cursor-pointer ${
                          selectedApp?.id === app.id
                            ? "text-foreground font-bold bg-accent/50"
                            : "text-muted-foreground"
                        }`}
                        onClick={() => {
                          setSelectedAppId(app.id);
                          setIsAppSelectOpen(false);
                        }}
                      >
                        <span className="relative w-6 h-6 rounded-full overflow-hidden bg-white shrink-0 border border-border">
                          {app.imageUrl ? (
                            <img
                              src={app.imageUrl}
                              alt=""
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span className="block w-full h-full bg-gradient-to-br from-gray-200 to-gray-300" />
                          )}
                        </span>
                        <span className="truncate">{app.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        ) : (
          <span />
        )}

        {/* MOBILE: Custom Select (Visible below 'md') */}
        <div className="relative md:hidden w-48">
          <button
            onClick={() => setIsSelectOpen(!isSelectOpen)}
            className="flex items-center justify-between w-full px-5 py-2.5 bg-background border border-border rounded-full text-sm font-medium text-foreground hover:border-border-hover transition-colors cursor-pointer"
          >
            <span className="truncate">
              {tabs.find((t) => t.id === activeTab)?.label}
            </span>
            <ChevronDown
              className={`w-4 h-4 ml-2 shrink-0 transition-transform ${isSelectOpen ? "rotate-180" : ""}`}
            />
          </button>

          {isSelectOpen && (
            <>
              {/* Invisible overlay to close menu when clicking outside */}
              <div
                className="fixed inset-0 z-40"
                onClick={() => setIsSelectOpen(false)}
              />
              <div className="absolute top-full left-0 mt-2 w-full bg-background border border-border rounded-2xl shadow-xl overflow-hidden animate-in fade-in zoom-in duration-200 z-50">
                <div className="max-h-60 overflow-y-auto scrollbar-hide">
                  {tabs
                    .filter(
              (tab) =>
                tab.id === "gecko" ||
                tab.id === "activity" ||
                tab.id === "dashboard" ||
                hasAppPreview,
            )
                    .map((tab) => (
                      <button
                        key={tab.id}
                        className={`w-full text-left px-5 py-3 text-sm transition-colors hover:bg-accent flex items-center cursor-pointer ${
                          activeTab === tab.id
                            ? "text-foreground font-bold bg-accent/50"
                            : "text-muted-foreground"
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
              </div>
            </>
          )}
        </div>

        {/* DESKTOP: Tabs (Visible 'md' and up) */}
        <div className="hidden md:flex gap-2">
          {tabs
            .filter(
              (tab) =>
                tab.id === "gecko" ||
                tab.id === "activity" ||
                tab.id === "dashboard" ||
                hasAppPreview,
            )
            .map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center text-nowrap px-6 py-2.5 rounded-full border text-sm font-medium transition-all cursor-pointer ${
                  activeTab === tab.id
                    ? "bg-background border-border text-foreground"
                    : "bg-gray-100 border-border text-gray-400 hover:bg-gray-200"
                }`}
              >
                {tab.label}
              </button>
            ))}
        </div>
      </div>

      {/* Content Area */}
      <div className="z-10">
        {activeTab === "activity" && agentActivity ? (
          /* ── Agent Activity panel (apps / activity / branding) ── */
          <AgentActivityPanel
            data={agentActivity}
            tokenAddress={contractAddress}
            isOwner={
              !!connectedWallet &&
              (connectedWallet === tokenAdmin?.toLowerCase() ||
                connectedWallet === deployerAddress?.toLowerCase())
            }
          />
        ) : activeTab === "dashboard" && dashboard ? (
          /* ── Dashboard panel (financials) ── */
          <DashboardPanel
            data={dashboard}
            contractAddress={contractAddress}
            buybackConfigured={buybackConfigured}
          />
        ) : activeTab === "buybacks" ? (
          /* ── Public buyback history (agent page) ── */
          <BuybacksHistory contractAddress={contractAddress} />
        ) : activeTab === "gecko" || (!hasAppPreview && !isAgent) ? (
          /* ── Chart ── */
          isStockPaired ? (
            // Stock-paired: GeckoTerminal has no pool, use the native on-chain chart.
            <NativePriceChart contractAddress={contractAddress} />
          ) : poolAddress ? (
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
                  className="w-full px-4 py-3 rounded-xl border border-border bg-secondary text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:border-border-hover"
                  autoFocus
                />
                {errorMsg && <p className="text-xs text-red-500">{errorMsg}</p>}
                <button
                  type="submit"
                  disabled={submitState === "loading" || !urlInput.trim()}
                  className="w-full py-3 rounded-xl bg-foreground text-background text-sm font-medium disabled:opacity-50 transition-opacity"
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
        ) : isAgent && activeTab === "preview" && localAppUrl ? (
          /* ── Agent with a connected app URL → live app preview iframe
                 (beside the chart), same frame as the non-agent preview. ── */
          <div className="rounded-[2.25rem] h-[70vh] overflow-hidden bg-background">
            <AppPreview
              url={localAppUrl}
              contractAddress={contractAddress}
              minidevIdeaId={minidevIdeaId}
              tokenAdmin={tokenAdmin}
            />
          </div>
        ) : isAgent ? (
          /* ── Agentic apps: cards, no iframe. Click → app editor. ── */
          <AgentAppsGrid apps={apps} />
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
              (() => {
                // Gate by build status, NOT raw `url`. tokens.fun-launched
                // minidev apps get a placeholder URL written to tokenApps.url
                // at save-idea time so the schema's NOT NULL constraint is
                // satisfied — but that placeholder (e.g. localhost:3002/app/<id>)
                // would render as the iframe src if we used it. The webhook
                // fills in the real URL on minidevPreviewUrl on first
                // preview_ready callback; we prefer that, fall through to
                // url only when it doesn't smell like a placeholder.
                const isPlaceholder = (u: string | null | undefined): boolean =>
                  !u ||
                  /\/\/(?:localhost|127\.0\.0\.1)/i.test(u) ||
                  /tokens\.fun\/app\//i.test(u);
                const realUrl =
                  selectedApp.minidevPreviewUrl &&
                  !isPlaceholder(selectedApp.minidevPreviewUrl)
                    ? selectedApp.minidevPreviewUrl
                    : !isPlaceholder(selectedApp.url)
                      ? selectedApp.url
                      : null;
                const status = selectedApp.minidevBuildStatus;
                // Codex P2: `status === null` was incorrectly treated as
                // building. For external / legacy apps that aren't minidev
                // builds, minidevBuildStatus is always null even though
                // their URL is live. Only the explicit pending/building
                // states mean "in progress" — null means "not applicable,
                // just render the URL."
                const isBuilding =
                  status === "pending" || status === "building";
                const showIframe = !isBuilding && !!realUrl;

                return (
                  <div className="w-full h-full p-4 rounded-[2.25rem] border border-border overflow-hidden flex items-center justify-center bg-background/50">
                    <div className="w-full max-w-5xl">
                      <div className="w-full">
                        {showIframe ? (
                          <>
                            <div className="hidden lg:block w-full mt-2 select-none">
                              <Safari
                                url={realUrl!}
                                className="hidden lg:block w-full"
                              >
                                <div className="relative w-full h-full bg-white">
                                  <iframe
                                    key={selectedApp.id}
                                    title={selectedApp.name}
                                    src={realUrl!}
                                    className="w-full h-full border-none select-none"
                                    loading="lazy"
                                    referrerPolicy="no-referrer"
                                    sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
                                  />
                                </div>
                              </Safari>
                            </div>
                            <div className="lg:hidden block h-[60vh] mt-5 select-none">
                              <Ipad
                                url={realUrl!}
                                className="lg:hidden block h-[60vh]"
                              >
                                <div className="relative w-full h-full bg-white">
                                  <iframe
                                    key={selectedApp.id}
                                    title={selectedApp.name}
                                    src={realUrl!}
                                    className="w-full h-full border-none select-none"
                                    loading="lazy"
                                    referrerPolicy="no-referrer"
                                    sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
                                  />
                                </div>
                              </Ipad>
                            </div>
                          </>
                        ) : (
                          // Match the primary-app branch (AppPreview): whenever
                          // the iframe can't render, show AppPreviewLogs. This
                          // keeps the building/loading experience consistent
                          // across primary and secondary apps and across
                          // /coin/[id] and /app/[appId].
                          <>
                            <div className="hidden lg:block w-full mt-2 select-none">
                              <Safari
                                url=""
                                className="hidden lg:block w-full mt-2 select-none"
                              >
                                <div className="flex relative items-center justify-center h-full w-full bg-background">
                                  <AppPreviewLogs
                                    isCompleted={false}
                                    hasPreview={false}
                                  />
                                </div>
                              </Safari>
                            </div>
                            <div className="lg:hidden block h-[60vh] mt-5 select-none">
                              <Ipad
                                url=""
                                className="lg:hidden block h-[60vh] mt-5 select-none"
                              >
                                <div className="flex relative items-center justify-center h-full w-full bg-background">
                                  <AppPreviewLogs
                                    isCompleted={false}
                                    hasPreview={false}
                                  />
                                </div>
                              </Ipad>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()
            ) : (
              <AppPreview
                url={selectedApp?.url || localAppUrl || ""}
                contractAddress={contractAddress}
                minidevIdeaId={minidevIdeaId}
                tokenAdmin={tokenAdmin}
              />
            )}
          </div>
        )}
      </div>

      {/* Preview Status + Go Live — intentionally empty here, moved ABOVE the content area */}
    </section>
  );
}
