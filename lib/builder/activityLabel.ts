/**
 * Maps the real event kinds this repo produces to the allowed "Live from
 * Builder" labels. Sources: token_apps-derived events ("built" | "shipped")
 * and agent_updates.kind ("update" | "dividend" | "ship" | "alert"). The
 * "dividend" kind maps to "OPERATOR DISTRIBUTION" (never the word "Dividend").
 * Unknown kinds fall back to MILESTONE rather than rendering a raw string.
 */
export type BuilderEventLabel =
  | "LAUNCHED"
  | "SHIPPED"
  | "EARNED"
  | "SPENT"
  | "HIRED"
  | "FAILED"
  | "MILESTONE"
  | "OPERATOR DISTRIBUTION";

export function activityLabel(kind: string): BuilderEventLabel {
  switch (kind?.toLowerCase()) {
    case "launch":
    case "launched":
      return "LAUNCHED";
    case "ship":
    case "shipped":
    case "built":
      return "SHIPPED";
    case "earned":
    case "revenue":
      return "EARNED";
    case "spent":
    case "expense":
      return "SPENT";
    case "hire":
    case "hired":
      return "HIRED";
    case "alert":
    case "fail":
    case "failed":
      return "FAILED";
    case "dividend":
    case "distribution":
      return "OPERATOR DISTRIBUTION";
    case "update":
    case "milestone":
    default:
      return "MILESTONE";
  }
}
