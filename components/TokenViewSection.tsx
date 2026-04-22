"use client";

import dynamic from "next/dynamic";
import { useState, useEffect } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { ChevronDown } from "lucide-react";

const panelLoadingClass =
  "h-[70vh] flex items-center justify-center rounded-[2.25rem] border border-border bg-bg text-sm text-text-muted";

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
  volume24h: number;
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
  volume24h: initialVolume24h,
}: TokenViewSectionProps) {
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
    if (!minidevIdeaId || buildStatus === "completed" || buildStatus === "live" || buildStatus === "preview_ready" || buildStatus === "failed") return;

    const pollStatus = async () => {
      try {
        const res = await fetch(`/api/our-token?contractAddress=${contractAddress}`, { cache: "no-store" });
        if (!res.ok) return;
        const json = await res.json();
        if (json.success && json.data?.minidevBuildStatus) {
          setBuildStatus(json.data.minidevBuildStatus);
        }
      } catch { /* silent */ }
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
    <section className="flex flex-col h-full">
      {/* Preview mode banner — above everything */}
      {isOwner && buildStatus === "preview_ready" && minidevIdeaId && (
        <div className="flex items-center justify-between px-5 py-3 mb-3 rounded-2xl border border-primary/20 bg-primary/5">
          <span className="text-sm font-medium text-text">
            Preview mode <span className="text-text-muted font-normal">— using platform keys</span>
          </span>
          <a
            href={`/coin/${contractAddress}/go-live`}
            className="px-5 py-2 bg-text text-bg text-sm font-semibold rounded-full hover:opacity-90 transition-opacity"
          >
            Go Live
          </a>
        </div>
      )}
      {buildStatus === "building" && (
        <div className="flex items-center gap-2.5 px-5 py-3 mb-3 rounded-2xl border border-yellow-200 bg-yellow-50">
          <div className="w-2 h-2 rounded-full bg-yellow-400 animate-pulse" />
          <span className="text-sm font-medium text-yellow-700">Building your app...</span>
        </div>
      )}

      {/* Tabs / Select Container */}
      <div className="flex justify-end pr-4 md:pr-12 -mb-[21px] z-20">
        {/* MOBILE: Custom Select (Visible below 'md') */}
        <div className="relative md:hidden w-48">
          <button
            onClick={() => setIsSelectOpen(!isSelectOpen)}
            className="flex items-center justify-between w-full px-5 py-2.5 bg-bg border border-border rounded-full text-sm font-medium shadow-sm text-text"
          >
            {tabs.find((t) => t.id === activeTab)?.label}
            <ChevronDown
              className={`w-4 h-4 transition-transform ${isSelectOpen ? "rotate-180" : ""}`}
            />
          </button>

          {isSelectOpen && (
            <div className="absolute top-full mt-2 w-full bg-bg border border-border rounded-2xl shadow-xl overflow-hidden animate-in fade-in zoom-in duration-200">
              {tabs
                .filter((tab) => tab.id === "gecko" || hasAppPreview)
                .map((tab) => (
                  <button
                    key={tab.id}
                    className={`w-full text-left px-5 py-3 text-sm transition-colors hover:bg-bg-tertiary ${
                      activeTab === tab.id
                        ? "text-text font-bold"
                        : "text-gray-400"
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
                className={`flex items-center px-6 py-2 rounded-full border text-sm font-medium transition-all shadow-sm ${
                  activeTab === tab.id
                    ? "bg-bg border-border text-text"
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
          <div className="rounded-[2.25rem] h-[70vh] border border-border bg-bg flex items-center justify-center p-6">
            <div className="w-full max-w-sm flex flex-col gap-5">
              <div className="text-center">
                <p className="font-semibold text-text text-base mb-1">
                  Link your app
                </p>
                <p className="text-sm text-text-muted">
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
                  className="w-full px-4 py-3 rounded-xl border border-border bg-bg-secondary text-text text-sm placeholder:text-text-muted focus:outline-none focus:border-gray-400"
                  autoFocus
                />
                {errorMsg && <p className="text-xs text-red-500">{errorMsg}</p>}
                <button
                  type="submit"
                  disabled={submitState === "loading" || !urlInput.trim()}
                  className="w-full py-3 rounded-xl bg-text text-bg text-sm font-medium disabled:opacity-50 transition-opacity"
                >
                  {submitState === "loading" ? "Saving..." : "Save URL"}
                </button>
              </form>
            </div>
          </div>
        ) : showNoPreview ? (
          /* ── Non-owner: no preview available ── */
          <div className="rounded-[2.25rem] h-[70vh] border border-border bg-bg flex items-center justify-center p-6">
            <div className="text-center max-w-xs">
              <p className="font-semibold text-text text-base mb-2">
                No preview available
              </p>
              <p className="text-sm text-text-muted leading-relaxed">
                If you are the owner, connect with the creator wallet to link an
                app.
              </p>
            </div>
          </div>
        ) : (
          /* ── AppPreview: minidev build or external URL set ── */
          <div className="rounded-[2.25rem] h-[70vh] overflow-hidden bg-bg">
            <AppPreview
              url={localAppUrl || ""}
              contractAddress={contractAddress}
              minidevIdeaId={minidevIdeaId}
              volume24h={volume24h}
              tokenAdmin={tokenAdmin}
            />
          </div>
        )}
      </div>

      {/* Preview Status + Go Live — intentionally empty here, moved ABOVE the content area */}

      {/* Announcements */}
      <div className="bg-bg rounded-[2.25rem] mt-6 border border-border/60 p-6">
        <h3 className="font-semibold text-text mb-4">Announcements</h3>
        <div className="min-h-[310px] flex flex-col items-center justify-center">
          <p className="text-xs text-text-muted font-medium">
            X feed placeholder
          </p>
          <span className="text-[10px] text-text-muted/50 mt-1">
            Stay tuned for updates
          </span>
        </div>
      </div>
    </section>
  );
}
