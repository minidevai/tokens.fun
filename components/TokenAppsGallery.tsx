"use client";

/**
 * TokenAppsGallery — renders the secondary apps attached to a token.
 *
 * Display contract:
 *   - If a token has 0 or 1 apps, this component renders null. The single app
 *     case is already handled by TokenViewSection (hero iframe). Don't
 *     introduce empty frames for single-app tokens; coin pages look identical
 *     to before multi-app existed.
 *   - If a token has 2+ apps, the PRIMARY app (isPrimary=true) still renders
 *     as the hero via TokenViewSection. This component renders the rest — the
 *     secondary apps — as image cards in a horizontal scroll row (mobile) or
 *     grid (desktop).
 *
 * Cards render as <img> + name + description + external-link CTA. They do NOT
 * render as iframes. Loading 3–5 third-party origins per page view is a
 * memory/CSP/mobile-jank cliff; that's a design decision documented in the
 * eng-review, not a shortcut.
 */

import { useMemo } from "react";
import Image from "next/image";
import Link from "next/link";
import { FiArrowUpRight } from "react-icons/fi";

export interface TokenAppSummary {
  id: string;
  source: "external" | "minidev" | string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  url: string;
  minidevBuildStatus: string | null;
  isPrimary: boolean;
  sortOrder: number;
}

interface Props {
  apps: TokenAppSummary[];
  tokenAddress: string;
  viewerIsCreator?: boolean;
}

// Only render external-link CTAs for apps that have a reachable URL. Minidev
// apps mid-build will have url="" and should show a building badge instead.
function hasOpenableUrl(app: TokenAppSummary): boolean {
  if (!app.url) return false;
  try {
    const u = new URL(app.url);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

export default function TokenAppsGallery({
  apps,
  tokenAddress,
  viewerIsCreator,
}: Props) {
  // Secondaries = everything that isn't the primary. We sort client-side for
  // safety but server already orders by (isPrimary DESC, sortOrder ASC).
  const secondaries = useMemo(
    () =>
      apps
        .filter((a) => !a.isPrimary)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [apps],
  );

  // Single-app tokens: render nothing. Existing single-app layout stays pristine.
  if (secondaries.length === 0) return null;

  return (
    <section
      aria-label="More apps on this coin"
      className="mt-6"
    >
      <header className="flex items-center justify-between mb-3 px-1">
        <h2 className="text-base font-semibold text-text">
          More apps on this coin{" "}
          <span className="text-text-muted font-normal">
            · {secondaries.length}
          </span>
        </h2>
        {viewerIsCreator ? (
          <Link
            href={`/coin/${tokenAddress}/admin`}
            className="text-xs font-medium text-text-muted hover:text-text inline-flex items-center gap-1 transition-colors"
          >
            Manage apps <FiArrowUpRight />
          </Link>
        ) : null}
      </header>

      {/* Horizontal scroll on mobile, grid on desktop. Matches the project's
          rounded-3rem card + thin-border aesthetic (see AppCard on the
          `profile` branch for the reference shape we're aligning to). */}
      <ul
        className={[
          "flex gap-3 overflow-x-auto scrollbar-hide pb-2",
          "md:grid md:grid-cols-2 md:gap-4 md:overflow-visible md:pb-0",
        ].join(" ")}
      >
        {secondaries.map((app) => {
          const openable = hasOpenableUrl(app);
          const building =
            app.source === "minidev" && app.minidevBuildStatus === "building";

          return (
            <li
              key={app.id}
              className="shrink-0 w-[280px] md:w-auto"
            >
              <article
                className={[
                  "group h-full bg-bg border border-border p-5 rounded-3xl transition-all duration-200",
                  openable
                    ? "hover:border-gray-400 cursor-pointer"
                    : "cursor-default",
                ].join(" ")}
                onClick={
                  openable
                    ? () => window.open(app.url, "_blank", "noopener,noreferrer")
                    : undefined
                }
              >
                <div className="flex gap-3 items-center mb-3">
                  <div className="relative w-[56px] h-[56px] shrink-0 border border-border rounded-2xl overflow-hidden bg-white group-hover:border-primary/20 transition-colors">
                    {app.imageUrl ? (
                      // Using a plain img to sidestep next/image allow-list
                      // churn when creators paste arbitrary hosts. Swap to
                      // next/image + remotePatterns if an allow-list exists.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={app.imageUrl}
                        alt={app.name}
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-gray-100 to-gray-200" />
                    )}
                  </div>

                  <div className="flex flex-col min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="text-lg font-semibold text-text truncate">
                        {app.name}
                      </h3>
                      {app.source === "minidev" ? (
                        <span className="text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded-md bg-primary/10 text-primary font-medium shrink-0">
                          minidev
                        </span>
                      ) : null}
                    </div>
                    {building ? (
                      <span className="text-xs text-yellow-700 mt-0.5">
                        Building…
                      </span>
                    ) : app.description ? (
                      <p className="text-xs text-text-muted line-clamp-2 mt-0.5">
                        {app.description}
                      </p>
                    ) : null}
                  </div>
                </div>

                {openable ? (
                  <div className="flex items-center justify-end">
                    <span className="text-xs font-medium text-text-muted group-hover:text-text inline-flex items-center gap-1 transition-colors">
                      Open <FiArrowUpRight />
                    </span>
                  </div>
                ) : null}
              </article>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// Keep Image import for future next/image swap; silence unused until then.
void Image;
