"use client";

import type { NumeraireOption } from "@/lib/launch/numeraireCopy";

interface Props {
  /** From `numeraireOptions(chainId, selected)` — exactly one is `selected`. */
  options: NumeraireOption[];
  /** Receives the option's lower-cased allow-listed address. */
  onSelect: (address: string) => void;
  disabled?: boolean;
}

/**
 * The launch-time "pair against" choice.
 *
 * Purely presentational: which option is selected and what each says are
 * decided in lib/launch/numeraireCopy.ts, which is
 * unit-tested (this repo's vitest is node-only and does not collect .tsx).
 *
 * Native radios, not buttons: a `<fieldset>` + same-`name` inputs give the
 * group label, arrow-key roving and checked-state announcement for free, which
 * a div-with-role would have to reimplement. The inputs are `sr-only` and the
 * card is styled off `peer-checked:` / `peer-focus-visible:`.
 *
 * Renders nothing when the chain offers a single pairing — a one-option picker
 * is noise, and only Robinhood Chain offers a choice today — Base and Arbitrum
 * are WETH-only.
 */
export function NumeraireField({ options, onSelect, disabled }: Props) {
  if (options.length < 2) return null;

  return (
    <fieldset className="space-y-1.5" disabled={disabled}>
      {/* Styled to match <FieldLabel>, but a <legend> so it labels the group. */}
      <legend className="text-xs font-bold text-text-muted uppercase block mb-1.5">
        Pair against <span className="text-red-500">*</span>
      </legend>

      {/* Robinhood now offers five pairings (WETH, three equities, USDG). Two
          columns puts the fifth alone on its own row; auto-fit lets the row
          break wherever the container allows instead of at a fixed count, so no
          single card is ever stranded at full width. Cards stay >=8rem so the
          symbol and its description never collide. */}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(8rem,1fr))] gap-2">
        {options.map((o) => (
          <label
            key={o.address}
            className="relative cursor-pointer has-[:disabled]:cursor-not-allowed"
          >
            <input
              type="radio"
              name="launch-numeraire"
              value={o.address}
              checked={o.selected}
              onChange={() => onSelect(o.address)}
              aria-describedby={`numeraire-desc-${o.address}`}
              className="sr-only peer"
            />
            <div className="h-full flex flex-col gap-1.5 p-4 rounded-2xl border transition-all bg-secondary border-border text-muted-foreground peer-checked:bg-[#34C759]/10 peer-checked:border-primary peer-checked:text-primary peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2 peer-disabled:opacity-50">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {o.logo ? (
                    // Official token logo (CoinGecko-hosted). eslint-disable
                    // because next/image can't be used inside this sr-only radio
                    // card without layout gymnastics, and these are tiny icons.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={o.logo}
                      alt=""
                      className="w-5 h-5 rounded-full object-cover shrink-0 bg-background"
                    />
                  ) : (
                    <span className="w-5 h-5 rounded-full bg-border/60 text-[10px] font-bold uppercase text-muted-foreground flex items-center justify-center shrink-0">
                      {o.symbol.slice(0, 1)}
                    </span>
                  )}
                  <span className="text-sm font-medium truncate">
                    {o.symbol}
                  </span>
                </div>
                {o.badge ? (
                  <span className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full shrink-0 border border-border text-muted-foreground">
                    {o.badge}
                  </span>
                ) : null}
              </div>
              <p
                id={`numeraire-desc-${o.address}`}
                className="text-xs text-muted-foreground/70 text-left"
              >
                {o.description}
              </p>
            </div>
          </label>
        ))}
      </div>

    </fieldset>
  );
}
