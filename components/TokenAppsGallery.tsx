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
  url: string;
  minidevBuildStatus: string | null;
  isPrimary: boolean;
  sortOrder: number;
}
