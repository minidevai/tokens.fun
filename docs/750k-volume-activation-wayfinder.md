# $750k volume activation map

Date: 2026-08-10

## Destination

Reach a credible path to $750k aggregate Tokens.fun trading volume by the end of August 2026 through real founder-led launches, existing-token amplification, and product usage loops. The plan must help the team mobilize outreach immediately while revealing which product/ops gaps block execution.

Assumption: "$750k volume" means aggregate campaign trading volume from August 10-31, 2026. That is roughly $35.7k/day over 21 days. If the target is 7-day volume, the required pace is about $107k/day.

## Research findings

- Live Tokens.fun discovery currently shows very low visible 24h volume. A production API sample from `https://tokens.fun/api/our-tokens?sortBy=volume` returned 10 rows with about `$102.48` combined cached 24h volume across that response. Top nonzero rows were Agent Eleven (`$40.54`), Builder (`$40.46`), Launcher (`$20.88`), Claw Trade (`$0.45`), and MINI (`$0.15`).
- `founders.tokens.fun` is live and positions Token Founders as a 4-week free build plus Demo Day program. It has a simple application form, but no visible cohort roster, no lead/source tracking, no public launch calendar, no existing-token path, and no volume/proof loop.
- `minidevai/founders` is a separate Next app. It is mostly a marketing page plus form using `NEXT_PUBLIC_FOUNDERS_FORM_URL`; it does not contain a CRM, cohort ops layer, or analytics-backed activation logic.
- The main Tokens.fun app still has a local `/founders` page and a `FoundersButton`, but `components/layout/NavBar.tsx` comments say the founders flow is disabled and the nav link is removed. This creates a funnel gap: the activation site exists, but the main product no longer sends users there.
- Virtuals' current positioning is relevant because it offers founder-friendly optional launch paths, including a free 60 Days launch module and existing-token launch path. Source: `https://whitepaper.virtuals.io/about-virtuals/capital-formation-layer/60-days` and `https://whitepaper.virtuals.io/about-virtuals/capital-formation-layer/launch-as-an-existing-token`.
- Clanker creator economics must be messaged carefully. Current Tokens.fun Clanker launches route platform/creator/MINI-buyback rewards and do not support per-token buybacks in the launch path. Do not promise a custom per-token buyback unless the economics change.

## Current setup gaps

### Funnel gaps

- Founders flow is not linked from the primary nav, despite `founders.tokens.fun` being live.
- There are two founder surfaces: standalone `minidevai/founders` and in-app `/founders`. They diverge in design/code and neither is wired into a launch-wave funnel.
- The founders form posts to a Google Apps Script URL and immediately shows success even on catch. Good for simple capture, weak for qualification, response SLA, segmentation, and attribution.
- No UTM/source capture for X DMs, partner posts, founder referrals, or Demo Day traffic.

### Offer gaps

- Current founder page sells "we build your idea." The August target needs a sharper offer for already-shipping agent founders: distribution, fee/revenue proof, public cohort moment, and optional existing-token amplification.
- No clear public path for Ethy/Jeff-style existing tokens. The only obvious path is fresh launch, which is not the right first ask for these anchors.
- "Demo Day" is promised but not operationalized: no date, lineup, schedule, RSVP, reminders, or replay path.

### Product proof gaps

- No cohort/campaign entity ties tokens, founders, outreach, posts, Spaces, homepage slots, and volume together.
- No campaign dashboard showing aggregate volume, fees, market cap, x402 revenue, and delivered distribution.
- Token pages can show fees/volume, but not "this founder received the promised launch package."
- Existing-token amplification needs a profile/badge/metrics card even when the token did not originate on Tokens.fun.

### Volume mechanics gaps

- Homepage defaults to Featured plus leaderboard, but there is no "live launch wave" module, launch calendar, countdown, or volume race.
- Current visible volume is too low for passive discovery to matter. The goal requires scheduled demand events.
- Many tokens are zero-volume or have incomplete app/service context, which weakens trader confidence.
- No trader-facing reason to come back during the first 6h/24h/72h after a launch except generic trading.

### Ops gaps

- No lead board, owner, next action, call notes, or status.
- No internal inventory for homepage slots, X posts, Spaces, partner pushes, and founder deliverables.
- No reusable DM/memo/call-agenda templates tied to lead research.
- No weekly/daily activation scoreboard for the team.

## Wayfinder frontier

These are decisions to settle before implementation tickets:

- `grilling`: Confirm exact target window and measurement source for `$750k volume`.
- `task`: Confirm distribution inventory: owned X posts, homepage slots, Demo Day date, Space hosts, partner/KOL list, and budget.
- `research`: Verify each anchor lead from primary sources and produce one cited memo per lead.
- `grilling`: Approve founder-facing economics: creator fee share language, MINI-buyback language, and what can be offered to existing-token projects.
- `prototype`: Mock a public launch-wave page and an internal cohort ops board.
- `task`: Decide whether founders.tokens.fun remains standalone or becomes an in-app route linked from Tokens.fun.

## Activation strategy

### Target mix for $750k

This target likely needs 5-8 coordinated events, not one generic cohort.

- 2 anchor amplifications: `$150k-$200k` each from Ethy and Jeff-style projects.
- 3 new or semi-new cohort launches: `$50k-$100k` each from Tendre/KAi/other qualified founders.
- 1 Tokens.fun-owned reactivation: `$50k-$100k` from BUILD/LAUNCH/MINI with real product milestones.
- Long tail: `$50k-$100k` from 5-10 smaller founder launches, referrals, and post-Demo-Day reactivation.

Do not pay for or encourage wash volume. Incentives should reward verified product usage, quality demos, referrals, and sustained holder/founder activity, not circular trading.

### Offer architecture

Package name:

- `Tokens.fun Agent Launch Wave: August 2026`

Anchor offer:

- Existing-token amplification or new launch path.
- Guaranteed homepage launch-wave placement.
- 3-5 owned X posts from Tokens.fun/Jenil/Lamak.
- One joint Space or Demo Day segment.
- Founder proof card: token/app/service, links, volume, fees, app revenue/x402 when available.
- 72h launch support: updates, metrics, founder posts, recovery plan.

Trader/community offer:

- Launch calendar with exact times.
- Daily "what shipped / what earned / what traded" updates.
- Watchlist page for the cohort.
- Non-trading engagement points: demo attendance, referrals, product usage, feedback, holding through milestone windows. Keep these non-financial unless legal/compliance approves otherwise.

Founder application offer:

- "Apply" is not enough. Add "Nominate an agent founder" and "Bring an existing token."
- Add a fast lane for already-live agents with product, users, or revenue.

## Week-by-week activation plan

### Aug 10-11: Control room

- Create a private launch-wave board with leads, owners, status, next action, source, and target path.
- Re-enable a Founders entry point from Tokens.fun, but point it to a campaign-specific page or section, not just the generic founder form.
- Add UTM capture to founders.tokens.fun form submissions.
- Prepare one-page memos for Ethy, Jeff/Thirdfy, Tendre, KAi, and 5 more candidates.
- Lock the exact public claim language around fees and buybacks.

Success metric:

- 10 researched leads, 8 DMs drafted, 4 DMs sent by the end of Aug 11.

### Aug 12-14: Anchor outreach

- Send personalized founder DMs from the strongest relationship account.
- Publicly tease "Agent Launch Wave" without naming unconfirmed founders.
- Create a hidden launch-wave page draft with placeholder cards.
- Book 15-minute calls for anchors.
- Ask each anchor for one launch-wave commitment: founder post, Space, demo clip, and preferred path.

Success metric:

- 4 positive replies, 2 anchor calls booked, 1 public teaser shipped.

### Aug 15-18: Close and prep

- Confirm 2 anchors and 2-3 challenger founders.
- Add confirmed founders to a private internal launch calendar.
- Collect assets: logo, one-line hook, demo link, founder quote, token/app URL.
- Build public launch-wave page with only confirmed entries.
- Announce Demo Day date and RSVP/Space link.

Success metric:

- 2 anchors committed, 5 launch-wave cards ready, public page ready to publish.

### Aug 19-23: Preheat

- Publish launch-wave page.
- Run founder intro thread.
- Ship "watchlist" CTA from Tokens.fun homepage.
- Run one pre-launch Space with founders.
- Start daily metric posts for BUILD/LAUNCH/MINI as proof that Tokens.fun measures what it promises.

Success metric:

- 1,000+ page visits, 200+ watchlist clicks, 100+ Space RSVPs or reminders.

### Aug 24-31: Launch wave

- Stagger launches/amplifications, 1-2 per day.
- For each launch: T-24h teaser, T-1h reminder, live post, 6h metrics, 24h recap, 72h update.
- Pin cohort module on homepage during the wave.
- Put the live leaderboard in "Launch Wave" context, not generic Market Cap.
- Run final Demo Day with live demos, founder Q&A, and transparent volume/fee recap.

Success metric:

- `$750k` aggregate campaign volume, 5+ founder activations, 2+ projects with meaningful post-launch usage/revenue proof.

## Implementation plan

### P0: This week

- Add campaign-specific copy to founders.tokens.fun: "Agent Launch Wave," existing-token path, fast-lane fields, deadline, and what selected founders receive.
- Add UTM/source fields to the form payload.
- Re-enable Tokens.fun nav or homepage CTA to the founder campaign.
- Create `docs/early-agent-leads-seed.md` with lead memos and DM scripts.
- Use a spreadsheet/Airtable/manual board immediately if app implementation would slow outreach.

### P1: Before public launch wave

- Add `cohorts`, `cohort_leads`, `cohort_commitments`, and `cohort_public_profiles` tables to Tokens.fun.
- Build `/admin/cohorts/august-2026`.
- Build `/cohort/august-2026` with confirmed public cards only.
- Add a homepage `LaunchWaveCampaign` module above Featured during the wave.
- Add campaign metrics aggregation using cached token volume/fee fields plus manually linked external-token metrics where needed.

### P2: After August

- Replace Google Apps Script with a server-side lead capture endpoint.
- Add lead scoring and source attribution.
- Add founder proof dashboards and share cards.
- Add external CRM integration if the board gets too large.
- Add recurring cohort templates for future launch waves.

## Immediate founder page changes

founders.tokens.fun should change from a broad build-program page into a campaign capture page:

- Hero: "Bring your AI agent to the August Launch Wave."
- Subcopy: "For live or near-live agent founders. Keep your existing token or launch fresh."
- CTA 1: "Apply with an agent"
- CTA 2: "Nominate a founder"
- New field: target path (`new_launch`, `existing_token`, `agent_service`, `not_sure`).
- New field: current token/app URL.
- New field: latest shipping proof.
- New field: X/Telegram/Farcaster/community size.
- Add deadline: "August cohort selection closes [date]."
- Add proof section: homepage placement, Demo Day, founder posts, public metrics, fee attribution.
- Add "existing token friendly" section for Ethy/Jeff-style targets.

## Messaging guardrails

- Say "trading fees and agent/app revenue can be measured and surfaced" rather than implying every external token gets automatic Tokens.fun buybacks.
- Say "MINI buyback" for current Clanker launch split unless per-token buybacks are reintroduced.
- Do not say "guaranteed volume."
- Do say "guaranteed distribution inventory" only after the team confirms exact slots/posts.
- Do not list unconfirmed founders publicly.

## Open questions

- Is the `$750k` target measured by 24h, 7d, campaign-window, or month-to-date volume?
- Which analytics source is canonical: cached DB volume, DexScreener, GeckoTerminal, onchain swap logs, or an internal dashboard?
- Can Tokens.fun offer any temporary fee-share boost or only existing 40% creator reward language?
- Should founders.tokens.fun stay a separate deploy, or should `/founders` inside Tokens.fun become the canonical page?
- Who signs off on public claims around buybacks, fee share, and partner pushes?

## Recommended next step

Do not wait for app changes to begin. Start with a manual launch-wave control room today, re-route traffic to the founder campaign, and use the first two anchor calls to decide whether to build the internal cohort board or keep ops in a spreadsheet for August.
