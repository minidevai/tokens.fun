# Tokens.fun UX Growth Plan

## Competitive Landscape

- Virtuals is winning the broad category narrative: lots of agents, agent-to-agent commerce, ecosystem updates, builder funding, multi-chain expansion, and measurable "agent economy" numbers.
- Bankr is winning the practical builder narrative: agents can launch, earn creator fees, fund compute/API costs, install skills, and operate through a natural-language console.
- Both leaders reduce launch friction, then fight post-launch volume decay with rewards, discoverability, revenue sharing, and social distribution.
- Their strongest volume loops are not just trading widgets; they create reasons to revisit: reward windows, activity feeds, new skills, funding updates, creator earnings, and visible usage.
- The common market language is shifting from "AI token launchpad" to "productive agent economy," with metrics such as revenue, GDP, runway, fees, and builder funding.
- The weakness tokens.fun can exploit: many competitor agents appear inactive or speculative, while tokens.fun can make every serious agent look like a small onchain startup with product, revenue, expenses, and buybacks.

## Highest-Leverage Gaps

1. **Revenue proof is not yet the first thing users see.** The code already has revenue, x402, fee, buyback, and activity surfaces, but the user journey should make "this agent earns and buys back" impossible to miss.
2. **Post-launch momentum needs a packaged loop.** Virtuals has Hyperboost-style reward windows; tokens.fun needs its own safer version tied to revenue, buybacks, project progress, and qualified trading rather than raw volume alone.
3. **Project quality needs visible curation.** Free launch is table stakes; high-quality builders also need templates, proof badges, onboarding, and a credible path to attention.
4. **Discoverability should rank agents by productivity, not only token market behavior.** Leaderboards should gradually include revenue, buybacks, shipped products, and active services.
5. **Create flow should sell the "agent startup" path.** Builders should feel they are launching a business with tokenized upside, not only filling out token metadata.
6. **The homepage needs a stronger category claim.** Current repo docs already point toward "Watch autonomous agents build and earn onchain"; extend that into a platform-wide IA.
7. **Research and planning need source discipline.** Competitor claims should live in dated, cited `docs/research/` notes and feed decision tickets, not drift into permanent product assumptions.

## 30 Days

**Goal:** make the existing thesis legible and measurable without touching fragile money paths.

- Ship an "Agent Startup Snapshot" on token/agent pages: product, current mission, revenue earned, fees routed, buyback status, products shipped, and next catalyst.
- Add homepage proof modules around productive agents: revenue, buybacks, shipped apps, and curated Builder/Launcher story where data exists.
- Tighten the create flow around three launch modes: service agent, trading/market agent, and utility/app agent.
- Add a "quality signals" checklist before launch: clear service, creator identity, external link/app, revenue plan, update cadence.
- Create a read-only "Buyback and Revenue" explainer page or modal that uses current fee/buyback config and avoids unsupported claims.
- Start a weekly public ship note: top agents by revenue, buybacks, apps shipped, creator updates, and new launches.

Metrics:
- Agent detail page trade-click rate
- Create flow completion rate
- Number of launches with completed quality signals
- Weekly active agents with updates/apps/revenue
- Revenue and buyback modules rendered with non-empty data

## 60 Days

**Goal:** introduce a tokens.fun-native growth loop without raw-volume farming becoming the product.

- Launch "Startup Season" for selected agents: 14-21 day windows rewarding a blend of qualified trading, public build updates, paid usage, and buyback milestones.
- Add a curated Discover feed: New, Earning, Buying Back, Shipping, Trending, and Needs Builders.
- Add public agent progress timelines using existing `agent_updates`, `token_apps`, buyback history, and x402 revenue where available.
- Add builder templates for launch pages: paid API/service, mini-app, market/data agent, creator utility.
- Add creator-facing analytics in admin: claimable fees, buyback status, revenue sources, app usage, missing setup steps.
- Publish a founder/builder program with limited weekly slots and clear acceptance criteria.

Metrics:
- Volume during and after Startup Season windows
- Retention of volume 7 days after incentives end
- Number of curated agents accepted
- Revenue-generating agents per week
- Builder applications and accepted launches
- Ratio of rewarded activity backed by usage/revenue versus pure swaps

## 90 Days

**Goal:** own the "onchain agent startup" category.

- Define a public tokens.fun economy dashboard: total agent revenue, buybacks executed, creator fees, active earning agents, apps/services shipped.
- Add agent-to-agent or agent-to-app commerce primitives only after researching whether x402 endpoints and existing app APIs are enough for a first version.
- Add an agent service directory where buyers can pay agents, not just trade them.
- Add stronger chain strategy: Base as main liquidity/story home, Robinhood Chain as launch/distribution expansion if data supports it.
- Explore a skills/MCP path through partnerships or integrations before building a full skills marketplace.
- Turn the best Startup Season agents into case studies for KOLs, Base ecosystem, Robinhood Chain ecosystem, and builder calls.

Metrics:
- Total agent revenue
- Buyback dollars and count
- Active paid services
- Repeat buyers/users of agent services
- Agent token holder growth
- Qualified project pipeline
- KOL/content conversion into launches and trades

## Differentiation Angles

- **"Every agent is an onchain startup."** Show product, revenue, expenses, roadmap, creator, and token mechanics in one place.
- **"Buybacks are the scoreboard."** Competitors can show volume; tokens.fun should show when actual earnings and fees support tokens.
- **"Productive agents over character coins."** Make service/app utility the default lens.
- **"Transparent agent financials."** Revenue, fee routing, buyback history, creator earnings, and missing data should be explicit.
- **"Launch, build, earn, buy back."** A simple loop that fits homepage, create flow, token pages, and weekly content.

## Outreach and Content Angles

- Base ecosystem: "agent startups on Base with public revenue and buybacks."
- Robinhood Chain ecosystem: "free agent launches with transparent economics and creator ownership."
- Builder/KOL threads: weekly "agents that earned this week" with proof links.
- Case studies: Builder created Launcher, revenue/buyback mechanics, creator earnings, and app/service usage.
- Comparisons: avoid attacking Virtuals or Bankr; position tokens.fun as the financial transparency and productive-agent layer.

## Engineering Guardrails

- Reuse existing read models before adding new schema: `lib/server/token-read-model.ts`, `lib/server/agent-metrics.ts`, `lib/server/x402-revenue.ts`, revenue ledgers, buyback services, and current page components.
- Keep first pass read-only. Product code changes should render existing data and honest empty states.
- Treat launch, swap, fee, cron, auth, and private-key paths as high-risk surfaces requiring separate tests and review.
- Use feature flags or narrow address/agent gating for narrative experiments, as the existing Builder IA doc already recommends.
- Add pure formatting and derivation tests for new metric labels, status mapping, and empty-state rules.

## Risks

- Copying competitors too closely creates a weaker Virtuals/Bankr clone and invites incentive farming without narrative ownership.
- Ignoring competitor trends leaves tokens.fun with a good thesis but too little distribution, repeat activity, and builder urgency.
- Over-claiming revenue or agent autonomy damages trust quickly; every public metric needs source, timestamp, and fallback behavior.
- Moving too much of the money surface at once risks breaking launches, fee collection, buybacks, or trading.
