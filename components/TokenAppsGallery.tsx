/**
 * TokenAppSummary — the shape of a row in the token_apps table as projected
 * to the client. Consumed by TokenViewSection for the chip bar, and by the
 * coin page's server-side fetchTokenApps() query.
 *
 * This used to also export a TokenAppsGallery default component that rendered
 * secondary apps as image cards below the hero. That was replaced by the
 * in-hero chip+iframe switcher in TokenViewSection — secondary apps now
 * render as real iframes you can toggle to, not link-out cards. Keeping the
 * file as a types-only module for now; delete if/when consolidating types
 * into /types.
 */

export interface TokenAppSummary {
  id: string;
  source: "external" | "minidev" | string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  /** Currently displayable URL. Set by the multi-app POST endpoint or by
   *  webhook on go-live. For tokens.fun-launched minidev apps that haven't
   *  hit go-live yet, this is the placeholder seeded by save-idea — UI
   *  should prefer minidevPreviewUrl while build is pre-live. */
  url: string;
  /** Vercel preview URL set on the first 'preview_ready' webhook. Reliable
   *  during build/preview phase; null until then. UI should use this in
   *  preference to `url` until status === 'live'. */
  minidevPreviewUrl?: string | null;
  minidevBuildStatus: string | null;
  // True once the minidev app has been deployed with the creator's own keys
  // (post-go-live). Gates the "Go live" affordance in the admin UI.
  isLive?: boolean;
  isPrimary: boolean;
  sortOrder: number;
  /** Agent Activity showcase status (TOK-37). Optional because the coin-page
   *  query doesn't project it; the agent page does. Defaults to "active". */
  displayStatus?: "active" | "featured" | "deprecated" | "hidden";
}
