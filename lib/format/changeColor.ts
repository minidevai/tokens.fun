/**
 * Tailwind text-color class for a numeric change (e.g. a 24h price change %).
 *
 * A flat change (0) — and any non-numeric/NaN input — is neutral, so a 0.00%
 * never reads as a gain. Positive is success (green), negative is destructive
 * (red). Classes map to the theme tokens in app/globals.css.
 */
export function changeColorClass(n: number): string {
  if (Number.isNaN(n) || n === 0) return "text-muted-foreground";
  return n > 0 ? "text-success" : "text-destructive";
}
