# Home + Launch UI polish (2026-07)

Small, self-contained UI fixes from a browser review of tokens.fun. Scope = items 1, 2, 7, 8, 10
only. All 🟢 safe (client UI + one read-only aggregate). No auth/payments/mutations/on-chain
writes, so no money-surface human-review gate.

## Frame

- **Problem:** Five UI defects make the app read as unfinished: (1) the Featured row renders one
  card at 1/3 width with a large empty void and phantom arrows; (2) the hero has excess dead space
  and no proof of traction; (7) the wizard's step-1 "Back" silently exits to home — a misleading
  affordance; (8) the step rail is thin with no sense of what each step collects; (10) a flat
  0.00% 24h change renders **green** (implying a gain).
- **Success (verified via `/browse`):** one featured card looks intentional and no dead arrows;
  hero shows total trading volume; wizard step 1 has no misleading Back; rail shows step
  descriptions; 0.00% renders neutral, positive green, negative red.
- **Non-goals:** items 3,4,5,6,9. No new public API. No refactor of the other 3 percent-color
  call-sites (home card, leaderboard, profile) — tracked as a separate follow-up. No removal of
  either Launch button (nav + hero serve different roles).

## Data flow (Gate 2, traced + observed live in browser; corrected after plan review)

- **Item 1** — `app/page.tsx` `getHomeData()` Drizzle query on `deployed_tokens.isFeatured` →
  `components/home/HomeChainBody.tsx` `<Section apps={featured.slice(0,8)}>` →
  `components/home/Section.tsx` → `components/home/Carousel.tsx` (custom carousel; card wrapper
  `lg:w-[calc(33.333%-10.66px)] flex-shrink-0`; arrow container ~L108; `checkScroll` sets
  `canScrollPrev/Next` on mount+resize, both false when not overflowing).
- **Item 2** — `app/page.tsx` `Home()` server render (renders `Header` **once, chain-agnostic**,
  ~L635) while `getHomeData()` is **per-chain**. So compute a chain-agnostic total separately,
  modeled on `getPlatformRevenueUsd` (~L38-43), passed to `components/home/Header.tsx` (prop-less
  today, only imported by `app/page.tsx`).
- **Items 7 & 8** — `app/create/page.tsx` → `components/create/CreateSection.tsx` (one client
  component): `SECTIONS` (L33, **already has a `subtitle` per step**), step rail render ~L1451
  (renders only `sec.name`), `handleBack` L819 (`router.push("/")` on step 1), Back/Next buttons in
  a `justify-between` row ~L3466.
- **Item 10 (ROOT CAUSE CORRECTED)** — `app/coin/[id]/page.tsx:206` and `app/agent/[id]/page.tsx:376`
  build the 24h stat id as **mojibake `"24hâ–³"`** (double-encoded), but
  `components/coin/CoinDetailsPage.tsx:781` compares against clean `"24h△"`. The guard never
  matches → the 24h change currently renders `text-foreground` (**uncolored**) for all values on the
  coin/agent pages. (`app/app/[appId]/page.tsx:197` uses the clean id and does color.) So the real
  bug is "never colored," not "0 → green." Fix by keying the guard on the stable
  `stat.label === "24h Change"`.

## Files to change

1. **Item 10 (do first — has the only unit test):**
   - NEW `lib/format/changeColor.ts` — `changeColorClass(n: number): string` → `"text-muted-foreground"`
     (n===0 or NaN) | `"text-success"` (n>0) | `"text-destructive"` (n<0).
   - NEW `lib/format/__tests__/changeColor.test.ts` — the TDD test (below).
   - `components/coin/CoinDetailsPage.tsx` ~L775-790 — change the 24h guard from `stat.id === "24h△"`
     to `stat.label === "24h Change"` and color via `changeColorClass(parseFloat(stat.value))`. Do
     NOT touch the `stat.id === "revenue"` gradient branch. This fixes coin + agent + app pages
     (all `CoinDetailsPage` consumers). Verified strings: `parseFloat("+5.66%")`=5.66,
     `"0.00%"`=0, `"-10.41%"`=-10.41 (no NaN reaches the change branch, but guard it anyway).
2. **Item 1:** `components/home/Carousel.tsx` — hide the arrow container when
   `!canScrollPrev && !canScrollNext`. NOTE: the flex row is already `justify-start`, so a lone card
   already left-aligns; hiding the phantom arrows is the real win. Residual right-side whitespace for
   a single card remains (per user's "no stretch/no center" choice) — flag at handoff.
   Also remove the genuinely-dead `scrollRef`/`scrollByCard` in `Section.tsx` (L22-36) plus the now-
   unused `Card` import and `useRef` there. Do NOT touch `Carousel.tsx`'s own `scrollByCard` (used).
3. **Item 2:** `app/page.tsx` — add `getTotalVolumeUsd()` chain-agnostic helper mirroring
   `getPlatformRevenueUsd`: `COALESCE(SUM(CASE WHEN LOWER(tokenAddress) <> MINI_ADDRESS_LC THEN
   cachedVolume24h::numeric ELSE 0 END), 0)` wrapped in try/catch → 0 (column is nullable `text`,
   `db/schema.ts:190`). Call it in `Home()`, pass to `components/home/Header.tsx`, which renders a
   compact "$X 24h volume" stat under the CTA and tightens hero vertical spacing.
4. **Items 7 & 8:** `components/create/CreateSection.tsx` — item 7: hide the Back button when
   `activeSection === "app"` AND add a spacer `<div/>` in its place so `justify-between` keeps Next
   on the right (regression guard). Item 8: render the **existing** `sec.subtitle` under `sec.name`
   in the rail (~L1451) — do not add a new field. (Rail is `hidden md:flex` — desktop only.)

## Test list (Gate 5)

Per user direction, **no UI/component tests and no test-infra changes.** One pure-logic unit test
(node env, `*.test.ts`) for the one correctness bug:

- `changeColorClass` — TDD, written first, must fail before impl:
  - `returns text-destructive for a negative change` (e.g. -5 → `text-destructive`)
  - `returns text-muted-foreground for exactly zero` (0 → neutral; the bug — currently green)
  - `returns text-success for a positive change` (e.g. 5 → `text-success`)
  - Mutation check: break the zero branch → the zero test must go red.

All visual behavior (items 1, 2, 7, 8, and item 10's rendered color) verified by driving the pages
with `/browse` and observing.

## Rollback

Single feature branch `feat/home-launch-ui-polish` → one PR. Revert the PR. No migrations, no data,
no config; pure code. Each item is an independent hunk and can be reverted in isolation.

## Tracking

Linear team **Tokensfun**. One ticket per shippable unit (item 1; item 2; items 7+8 combined —
same component/surface; item 10). Implemented on one branch, one PR linking all tickets.
