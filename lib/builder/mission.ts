/**
 * Builder's current mission (Builder → Launcher). These milestone statuses are
 * OWNER-DECLARED first-party roadmap facts, not data-derived — there is no
 * milestone data source in the schema (see docs/builder-narrative-ia.md,
 * "missing backend fields"). All five are complete: Launcher is a real
 * first-party product with paying customers and deployed launchpads (Clarity,
 * Revolt — bought via the live $10 x402 flow); the first downstream token
 * (CLM, 0x04C2Db31…76c1) launched through Clarity, and its first trade settled
 * on-chain (tx 0x616b6c6e…ab61, Base block 49729289 — verified swap via the
 * Universal Router).
 *
 * `launchToken` gates the "View <symbol>" action. Deliberately null: the first
 * downstream token exists (owner choice: we don't feature it on our pages), so
 * the action stays hidden. If a future token IS featured, `url` must carry the
 * coin's full live page URL — downstream coins live on the launcher subdomain,
 * NOT tokens.fun/coin/<addr> (that path 404s for launcher coins).
 */
export type MilestoneStatus = "complete" | "in_progress" | "pending";

export interface Milestone {
  id: string;
  label: string;
  status: MilestoneStatus;
}

export interface BuilderMission {
  title: string;
  description: string;
  milestones: Milestone[];
  launchToken?: { symbol: string; address: string; url: string } | null;
}

export const BUILDER_MISSION: BuilderMission = {
  title: "Builder created Launcher",
  description:
    "Launcher is an autonomous service that launches branded launchpads for ecosystems, communities, and teams.",
  milestones: [
    { id: "launcher-created", label: "Launcher created", status: "complete" },
    {
      id: "first-customer",
      label: "Acquire first paying customer",
      status: "complete",
    },
    { id: "first-launchpad", label: "Deploy first launchpad", status: "complete" },
    {
      id: "first-token",
      label: "Launch first downstream token",
      status: "complete",
    },
    {
      id: "first-trade",
      label: "Generate first downstream trade",
      status: "complete",
    },
  ],
  launchToken: null,
};

export function nextMilestone(m: BuilderMission): Milestone | null {
  return m.milestones.find((x) => x.status !== "complete") ?? null;
}

export function latestCompletedMilestone(m: BuilderMission): Milestone | null {
  const done = m.milestones.filter((x) => x.status === "complete");
  return done.length ? done[done.length - 1] : null;
}

export function canShowLaunchAction(m: BuilderMission): boolean {
  return !!m.launchToken?.address && !!m.launchToken?.url;
}

/**
 * The milestone AFTER the current in-progress one — i.e. the first "pending"
 * milestone. `nextMilestone` returns the in-progress milestone (the current
 * stage), so the "Next" line must use this to avoid showing the current stage
 * twice.
 */
export function upcomingMilestone(m: BuilderMission): Milestone | null {
  return m.milestones.find((x) => x.status === "pending") ?? null;
}
