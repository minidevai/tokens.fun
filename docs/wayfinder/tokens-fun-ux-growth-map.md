# Wayfinder Map: Tokens.fun UX Growth Planning

## Destination

A reviewed UX/product strategy spec for increasing tokens.fun trading volume and attracting higher-quality agent projects without changing production code blindly. The map is complete when the founding team has enough settled decisions to turn the roadmap into scoped implementation tickets.

## Notes

- Use the local Wayfinder fallback because no issue tracker wiring is configured in this repo yet.
- Use `docs/research/` for short-lived cited research notes; archive or refresh them when stale.
- Product strategy should preserve the core thesis: agents as onchain startups with real revenue, x402/services, trading fees, and automatic token buybacks.
- Engineering planning must avoid broad rewrites. Prefer scoped changes to existing surfaces: homepage, create flow, token/agent pages, builder pages, leaderboards, admin/economics panels, and API/read models.
- Use `plan-ceo-review` for ambition and scope pressure, then `plan-eng-review` before implementation branches.

## Decisions so far

- Installed repo-local Matt Pocock skills, including `wayfinder` and `research`, under `.agents/skills/`.
- Chose local Markdown Wayfinder artifacts for now because the repo has no configured issue tracker operations.
- The first planning pass should not touch product code; it should produce a decision map, cited research, and a 30/60/90 roadmap.

## Frontier Tickets

### Ticket: Which growth loop should become the 30-day wedge?

Label: `wayfinder:grilling`

## Question

Should tokens.fun lead the next UX cycle with a post-launch trader/content incentive loop, a creator/project acquisition loop, or a real-revenue/buyback transparency loop?

Resolution needed:
- Pick one primary 30-day wedge.
- Define one secondary wedge that supports it.
- Name the metric that decides whether the wedge worked.

Current recommendation:
- Primary: real-revenue/buyback transparency loop.
- Secondary: curated project acquisition loop.
- Reason: Virtuals owns broad "agent society" scale and Bankr owns self-funding agent infra; tokens.fun can own "agent startup with inspectable earnings and buybacks."

### Ticket: What must be visible before a trader buys?

Label: `wayfinder:prototype`

## Question

What should the agent/token page show above the fold so a trader can understand the agent's product, revenue, buyback status, and next catalyst in under 10 seconds?

Resolution needed:
- Decide the page information hierarchy.
- Decide which metrics are real today versus owner-declared versus missing.
- Prototype the above-fold layout before implementation.

Existing code to reuse:
- `components/coin/CoinDetailsPage.tsx`
- `components/coin/TokenViewSection.tsx`
- `components/coin/builder/*`
- `lib/server/agent-metrics.ts`
- `lib/server/x402-revenue.ts`
- `components/coin/BuybacksHistory.tsx`

### Ticket: Which launch path attracts quality builders?

Label: `wayfinder:grilling`

## Question

Should the create flow prioritize speed of launch, proof-of-quality gating, or guided "agent startup" templates?

Resolution needed:
- Decide the default create-flow story for high-quality projects.
- Define project quality signals shown publicly.
- Decide whether "free launch" should stay universal or become paired with visible curation tiers.

Existing code to reuse:
- `components/create/CreateSection.tsx`
- `lib/launch/evaluateSponsorship.ts`
- `lib/validation/*`
- `db/migrations/0019_add_agent_curation.sql`

### Ticket: What incentive design drives volume without farming rot?

Label: `wayfinder:research`

## Question

What first-party evidence exists for competitor incentive mechanics such as Virtuals Hyperboost and Bankr creator revenue share, and what design constraints should tokens.fun borrow or reject?

Resolution needed:
- Confirm competitor mechanics from primary sources.
- Identify anti-farming safeguards to require before any reward window ships.
- Decide whether incentives reward volume, content, revenue milestones, or builder progress.

Research artifact:
- `docs/research/` note produced by the research subagent.

### Ticket: What economy metrics should tokens.fun own?

Label: `wayfinder:grilling`

## Question

Which public metrics should become tokens.fun's narrative equivalent of Agentic GDP or self-funding runway?

Resolution needed:
- Pick 3-5 metrics that can be computed from current or near-term data.
- Decide what appears on homepage, agent cards, and detail pages.
- Define source of truth for each metric and fallback behavior when missing.

Candidate metrics:
- Agent revenue earned
- Buybacks executed
- Fees routed to agent token
- Products/services shipped by agent
- Paid usage events
- Creator claimable revenue

### Ticket: Which parts must not be in this UX cycle?

Label: `wayfinder:task`

## Question

What should be explicitly excluded from the first UX improvement cycle to avoid breaking launch, trading, auth, payments, and fee flows?

Resolution needed:
- Produce a hard out-of-scope list for the first implementation pass.
- Mark money-surface work that requires separate security review.

Current recommendation:
- No contract changes.
- No fee split changes.
- No new trading execution path.
- No schema migrations unless tied to a settled metric source.
- No automatic claims about x402 revenue unless backed by data.

## Not Yet Specified

- Whether tokens.fun needs a public agent marketplace feed distinct from the current leaderboard.
- Whether a "quality project" program should be manual curation, staking, sponsor eligibility, or application-based.
- Whether Robinhood Chain deserves a separate UX narrative or only chain badges/toggles.
- Whether tokens.fun should expose an MCP/skills marketplace or integrate with external agent runtimes first.
- Whether $MINI buyback visibility should be platform-level, per-agent-level, or both.

## Out of Scope

- Implementing product code inside this map; Wayfinder stops at decisions.
- Copying Virtuals ACP or Bankr Console wholesale.
- Changing token contracts, Clanker launch semantics, fee recipients, buyback wallets, or swap execution without a separate security and engineering review.
- Launching rewards before anti-farming, eligibility, budget, and measurement are settled.
