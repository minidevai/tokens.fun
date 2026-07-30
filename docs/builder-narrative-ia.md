# Builder → Launcher narrative IA (Builder agent page + homepage)

High-ROI restructure of the Builder token page (`/agent/[id]` for BUILD) and the homepage around
the Builder → Launcher story. No broad redesign. Preserve visual identity, wallet/trading/contracts/
chains, and the right-side token panel.

## Frame

- **Problem:** Builder's page buries its story across 4 tabs (App Preview, GeckoTerminal, Agent
  Activity, Dashboard); a visitor can't tell in 10s that Builder makes products, made Launcher, and
  has a public economic/operational history. The homepage hero pitches "launch" not "watch," and
  shows weak social proof (platform 24h volume).
- **Users/trigger:** Anyone opening the BUILD agent page or the homepage.
- **Success (verify via /browse):** Builder page has exactly Overview + Market; Overview tells the
  story in one scroll (mission → economics → live feed → portfolio → financials → how-it-works);
  homepage hero = "Watch autonomous agents build and earn onchain" + a "Builder created Launcher"
  campaign; hero volume gone; Featured/leaderboard/right-panel intact; "Created by" attribution;
  Activity→Trades; no "Dividend"; no dead LAUNCH links; no fake data.
- **Non-goals:** No Launcher service page/checkout/x402/application/route. No follow/notifications/
  new analytics infra. No leaderboard rebuild. No contract/fee/wallet changes. No chart annotations.
  No generalized mission/accounting engine. No broad token-page rewrite. Don't remove GeckoTerminal.

## Data reality (Gate 2/3 — real vs missing; from codebase audit)

| Need | Verdict | Source / resolution |
|---|---|---|
| BUILD identity | REAL | `agents` row via `agents.tokenAddress` (`getAgentByToken`, agent page); no "official" flag (MINI hardcoded only) |
| Trading fees earned | REAL | `deployedTokens.dopplerCollectedRevenueUsd` → `getCachedRevenueUsd` (already `feesUsd` on page) |
| External revenue (x402) | REAL (on-chain) | `getSplitRevenueUsd(agent.splitAddress)` (`lib/server/x402-revenue.ts`); 0 if none |
| Products created | REAL | count of `token_apps` rows (`appCount`) |
| Operating costs | REAL schema / unwired data | `agentMetrics.expensesJson` → `getOperatingExpenses`; renders `$0`/`—` until sidecar writes |
| Treasury / distributions | REAL schema / unwired | `getAgentEconomicsFromMetrics` (`treasuryUsd`, `holdingsJson`, `dividendsUsd`→`paidToHuman`) |
| Activity feed | REAL | `token_apps`-derived `built/shipped` + `agent_updates` (`update/dividend/ship/alert`, prose) |
| Structured op-events (LAUNCHED/EARNED/…) | MISSING | no events table; map real kinds → allowed labels only |
| LAUNCH token + Builder→child link | MISSING | no LAUNCH row, no parent/child column → omit "View LAUNCH", never claim launched |
| Portfolio products (Launcher/WalletScope/ATRA/FlightMesh) | MISSING data | not seeded → static first-party content, honest status |
| Milestone completion | MISSING | no source → owner-declared Builder static config (flagged) |
| Creator handle | REAL | `lib/social-profile.ts` + `agents.creatorTwitterHandle`/`creatorFarcasterUsername` (fallback `deployed_tokens.creator*`, `users`) |

## Data flow (traced)

- Builder page: `app/agent/[id]/page.tsx` (`getAgentByToken`, builds `agentActivity` L268-287 + `dashboard`
  L293-324 payloads, `feesUsd`/`x402RevenueUsd`/`appCount`/`expensesUsd`) → `<TokenViewSection variant="agent"
  agentActivity dashboard …>` (`components/coin/TokenViewSection.tsx`, tabs L243-275, content switch L451-679)
  + `<CoinDetailsPage>` (right panel). Tab bodies: `AgentActivityPanel`, `DashboardPanel`, `GeckoTerminal`,
  `AppPreview`, `BuybacksHistory`.
- Right panel: `components/coin/CoinDetailsPage.tsx` — creator "by {shortAddr}" InfoBar L391-408; sub-tabs
  L800-834 (Activity L804 → Trades); stats row L764-798; sticky Trade L973-982.
- Homepage: `app/page.tsx` `Home()` L644-667 (Header L657-661, HomeChainBody L662; `getTotalVolumeUsd` L51-70,
  Promise.all L650) → `components/home/Header.tsx` (hero; volume line L70-80) + `components/home/HomeChainBody.tsx`
  (Featured L68-72 + Leaderboard L73-81).

## Files to change

**New (Builder page — Overview sections, agent-specific but clean):**
- `components/coin/builder/BuilderHeader.tsx` — logo, Builder, BUILD, description, Base badge, contract+copy,
  creator attribution, Share, Trade BUILD, last-active. No Follow.
- `components/coin/builder/BuilderOverview.tsx` — composes the 6 sections in order.
- `components/coin/builder/CurrentMission.tsx` — mission from `lib/builder/mission.ts` config (milestones
  complete/in-progress/pending; latest/next; actions Trade BUILD + Share; View LAUNCH only if a real live
  token is configured — none now).
- `components/coin/builder/BuilderEconomics.tsx` — 4 metrics (External revenue, Trading fees earned,
  Products created, Operating costs), honest `$0`/`—`/`Not yet`.
- `components/coin/builder/LiveFromBuilder.tsx` — merged feed (existing `activity` + `publicLog`) with
  labels via `lib/builder/activityLabel.ts`; sanitized prose; only relevant fields per event; empty state.
- `components/coin/builder/BuiltByBuilder.tsx` — portfolio (Launcher first) from `lib/builder/portfolio.ts`
  static config; honest status; no dead links ("Service coming soon" non-clickable; View LAUNCH omitted).
- `components/coin/builder/Financials.tsx` — compact accordion reusing dashboard data; "Operator distribution"
  not "Dividend"; tooltips.
- `components/coin/builder/HowBuilderWorks.tsx` — collapsible static.
- `components/home/BuilderCampaign.tsx` — homepage campaign module (progress, honest, no zero-grid, no LAUNCH claim).

**New (lib — pure, TDD'd):**
- `lib/builder/creatorAttribution.ts` — `creatorAttribution({handle, address}) → "Created by @handle" | "Created by {shortAddr}"`.
- `lib/builder/activityLabel.ts` — `activityLabel(kind) → allowed label` (ship→SHIPPED, built→SHIPPED,
  update→MILESTONE, dividend→OPERATOR DISTRIBUTION, alert→FAILED).
- `lib/builder/mission.ts` — Builder mission config + `missionMilestones()` (status enum) + `latestMilestone`/`nextMilestone` derivation.
- `lib/builder/portfolio.ts` — static portfolio config (Launcher first).
- (test: `lib/builder-launch.ts` `isBuilderLaunched` — add a test for the existing predicate.)

**Modified:**
- `components/coin/TokenViewSection.tsx` — replace the 5-tab set with **Overview | Market** (Overview =
  `BuilderHeader`+`BuilderOverview` for agents; Market = existing GeckoTerminal + market data; keep
  BuybacksHistory reachable within Overview Financials or Market). Non-agent tokens keep current behavior.
- `app/agent/[id]/page.tsx` — pass the extra props the new Overview needs (creator handle, lastActive,
  economics numbers already computed); no new heavy queries.
- `components/coin/CoinDetailsPage.tsx` — creator attribution → "Created by @handle" (reuse resolver/handle
  already available) keeping shortAddr fallback; rename sub-tab "Activity"→"Trades".
- `components/home/Header.tsx` — hero copy + secondary CTA; remove volume line + prop.
- `app/page.tsx` — remove `getTotalVolumeUsd` wiring; render `<BuilderCampaign>` between Header and HomeChainBody.

## Test list (Gate 5 — node-env pure logic only; no component/render tests, verify visuals via /browse)

- `creatorAttribution`: handle present → "Created by @{handle}" (strips leading @); no handle → "Created by {0x…}";
  empty/invalid → address form. Mutation check.
- `activityLabel`: each real kind → its mapped allowed label; unknown kind → safe default; never returns "DIVIDEND".
- `mission`: milestone list order + status values; `nextMilestone` = first non-complete; no milestone marked
  complete without config; no LAUNCH action when `launchToken` unset.
- `isBuilderLaunched(now)`: before/after `BUILDER_LAUNCH_MS` boundary.

## Security surface
🟢 Display/read-only. No auth/payments/token-deploy/wallet/contract/fee changes. New reads reuse existing
server functions (no new API routes). Agent-generated prose (`agent_updates.body`, app descriptions) is
rendered — **must be sanitized/escaped** (React escapes by default; ensure no `dangerouslySetInnerHTML`).
No user-supplied URLs newly accepted. → `/code-review` required; `/security-review` only if a data-mutation
or URL surface is touched (it isn't).

## Rollback
Single branch `feat/builder-narrative-ia` → one PR. Revert the PR. No migrations, no schema, no data, no
config. Non-agent token pages and homepage Featured/leaderboard unaffected.

## Plan-review resolutions (impartial critique — 3 HIGH fixed before build)

1. **Gate on a specific Builder address, NOT `variant==="agent"`.** The agent page is generic (any
   agent), so gating the Builder Overview/mission/portfolio on `variant==="agent"` would fabricate
   Builder's story on every other agent page. Fix: add `BUILDER_TOKEN_ADDRESS` (lowercased) in
   `lib/builder/config.ts` (mirrors the hardcoded `MINI` constant) and a `isBuilderToken(address)`
   helper. The **entire new IA (Overview/Market, BuilderHeader, all 6 Overview sections) renders only
   when `isBuilderToken(contractAddress)`**. Every other token — agents included — keeps its existing
   tabs literally untouched (early-branch in `TokenViewSection`). The homepage campaign is likewise
   Builder-only content.
2. **"Builder created Launcher" (product) is allowed; "$LAUNCH launched/live" (token) is not.**
   Launcher is a first-party product the owner declares Builder created — the heading + "Launcher
   created" milestone stay (owner-declared config, documented). But NO "$LAUNCH went live" claim and
   NO "View LAUNCH" link anywhere (no LAUNCH token row, no agent→child link). Campaign "Latest" =
   "Launcher created" (real milestone), never a token-launch claim.
3. **Tab swap stays surgical.** Resolved by (1): only a Builder branch is added; non-Builder paths are
   untouched (removes the 4-site-coupling risk). Builder's App Preview → the portfolio (spec-directed,
   item 3.4). **BuybacksHistory is pinned into the Financials section** (when `buybackConfigured`) so
   it is not lost. **`LiveFromBuilder` preserves the `NEXT_PUBLIC_AGENT_PUBLIC_LOG !== "off"` kill
   switch** on the public-log posts.

Also confirmed by review: creator handle already reaches `CoinDetailsPage` via
`data.creatorFarcasterUsername`/`creatorTwitterHandle` — **TOK-50 reuses `data.*`, no new prop
threading**. XSS-safe (React escaping; the only `dangerouslySetInnerHTML` is static legal text).
Homepage `getTotalVolumeUsd` removal is clean (2 consumers only). Mobile item-7 order: achieve via
Tailwind `order-*` where the mobile order genuinely differs from desktop; note any minor deviation.

## Assumptions / missing backend fields (surface in summary)
- Milestone statuses + portfolio product list/descriptions are owner-declared static Builder config, not
  data-derived (no milestone/products source exists). Missing field: a milestone/products data source.
- "View LAUNCH" + any "$LAUNCH launched" omitted (no LAUNCH token row, no Builder→child-token link). Missing
  field: a parent-agent link on child tokens (e.g. `deployedTokens.createdByAgentId`).
- Opex/treasury/distribution values render `$0`/`—` until the off-repo agent sidecar writes `agent_metrics`.
- "Created by @tokensdotfun" requires `agents.creatorTwitterHandle`/`creatorFarcasterUsername` populated on
  the BUILD agent row; otherwise falls back to shortened address. No hardcoding of @tokensdotfun for other tokens.
