# Early Agent Cohort implementation scope

Date: 2026-08-10

## One-sentence scope

Turn the August Early Agent Cohort strategy into a lightweight outreach, qualification, launch, and proof dashboard system that can help Tokens.fun close 2-3 anchor founders this month without blocking on a full CRM or broad product rebuild.

## Wayfinder framing

This effort is a good fit for a bounded Wayfinder-style map because the destination is clear but several decisions still block implementation. Per the AIHero Wayfinder framing, this document should settle decisions and hand off to a spec/backlog. It should not be treated as permission to start building every slice at once.

Destination:

- By the end of the map, Tokens.fun has a settled implementation spec for the August Early Agent Cohort ops system: what gets built in-app, what stays manual, what appears publicly, and what claims are safe to make for each lead.

Decisions so far:

- Start with an internal ops layer, not a public marketing page.
- Pitch distribution, attribution, and proof over generic token launching.
- Treat Ethy and Jeff as existing-token amplification candidates first.
- Do not promise per-token buybacks for new Clanker launches unless the economic path changes.
- Public cohort profiles should be opt-in and only show confirmed, approved details.

Fog still to clear:

- Exact distribution inventory: number of homepage slots, owned X posts, Space dates, Demo Day date, and partner/KOL commitments.
- Exact creator economics: what fee share can be promised under current Clanker rewards, and whether any custom path exists for existing-token amplification.
- Public commitment level: whether confirmed founders accept a public cohort page before launch.
- Ops owner and permission model: whether current admin access is enough or a new ops role is needed.
- Existing-token integration depth: badge/co-marketing only, or deeper fee/x402/revenue attribution.

Frontier decision tickets:

- `grilling`: What is the minimum internal workflow that gets DMs sent and calls booked this week?
- `grilling`: Which founder-facing claims are approved for the August offer?
- `research`: Verify each lead's current product, token, founder handle, and safest outreach angle from primary/first-party sources.
- `research`: Verify competitor/adjacent founder activation offers, especially Virtuals existing-token and launch paths.
- `prototype`: Mock the internal cohort admin board and founder proof view before committing schema/UI.
- `task`: Collect missing business inputs: Demo Day date, homepage inventory, owned X inventory, partner list, fee-share policy.

Out of scope for this map:

- Implementing the cohort system.
- Automating outreach.
- Changing token economics.
- Creating public claims for unconfirmed founders.

## Research signals

- Ethy already has a live product story: an AI trading assistant that runs automated crypto, stock, Hyperliquid perp, and onchain strategies 24/7, plus public claims around deployed agents, jobs, user counts, and buyback-linked subscription revenue. Source: https://www.ethyai.app/
- Jeff CEO already has an "agent operator" proof story: Jeff ran Thirdfy as a live DeFi protocol CEO on Base, with treasury, emissions, epochs, governance, and community reporting. Source: https://www.jeffceo.com/about
- Virtuals is improving founder conversion with free, optional launch and existing-token modules, including a 60 Days launch path and a module for existing tokens to connect into the AI agent feature suite. Source: https://whitepaper.virtuals.io/about-virtuals/capital-formation-layer/60-days and https://whitepaper.virtuals.io/about-virtuals/capital-formation-layer/launch-as-an-existing-token

Implication: the pitch should not be "launch a token." The winning pitch is "we give your already-shipping agent owned distribution, fee/buyback attribution, and a public cohort launch moment."

Research discipline:

- Treat the above as short-lived research, not permanent product truth.
- Use primary or first-party sources for lead claims: project site, founder posts, docs, token pages, contracts, or official social profiles.
- Every outreach memo should separate verified facts from inferred fit.
- If a lead cannot be verified from a primary source, keep them in `researched` or `needs_verification` and do not promote them to public cohort copy.

## Current product reality

Existing surfaces that support the package:

- Homepage curation: `deployed_tokens.is_featured` already powers the Featured section via `app/page.tsx` and `components/home/HomeChainBody.tsx`.
- Founder program: `/founders` already explains Token Founders and has an application form in `components/founders/FoundersSection.tsx`.
- Agent economics: `agents`, `agent_apps`, `agent_metrics`, and `agent_updates` already model agent identity, x402 revenue, treasury metrics, public updates, and apps in `db/schema.ts`.
- Fee visibility: `deployed_tokens.doppler_collected_revenue_usd`, `lifetime_fees_*`, Clanker fee collection, and leaderboard sorting already expose fee/revenue mechanics.
- Buyback visibility: buyback config and public buyback endpoints already exist for eligible agent/token pages, but Clanker launches currently route to the MINI buyback split and explicitly do not support per-token buyback.
- Announcements: `token_announcements` already supports curated Twitter/Farcaster links per coin.

Missing layer:

- No first-class campaign/cohort entity.
- No lead records, outreach status, qualification calls, commitments, launch path, or distribution inventory tracking.
- No public cohort landing page or admin workflow to assign homepage slots, Demo Day status, partner pushes, founder deliverables, and 14-day support milestones.
- No existing-token amplification model beyond generic token/app/agent records.

## Functional requirements

P0, mobilize this week:

- Record target leads with project name, handle, founder handle, website, token symbol, token address if existing, stage, fit notes, and owner.
- Track outreach pipeline: researched, DM drafted, DM sent, replied, call booked, qualified, closed, launching, live, post-launch.
- Generate per-lead offer memos and DM copy from a structured lead profile.
- Mark a token/agent as part of the August cohort for internal ops, even before a public migration/build exists.
- Curate the public distribution package manually: homepage featured slot, announcement links, founder posts, Space/Demo Day status, and partner push checklist.
- Show founders a proof view with fees, volume, market cap, x402 revenue when available, buyback config/status when applicable, and links to announcements.

P1, launch wave support:

- Public `/cohort/august-2026` page listing confirmed cohort agents, launch path, status, Demo Day slot, and live metrics.
- Admin cohort board with lead status, call notes, commitments, launch date, assets, and "ready for launch" checklist.
- Existing-token amplification path for Ethy/Jeff style projects: track external token address, tokens.fun powered badge, co-marketing links, and no forced relaunch.
- Per-cohort analytics: aggregate volume, fees, x402 revenue, number of launches/amplifications, reply-to-close conversion.
- Founder-facing live dashboard or shareable page proving claimable/attributed earnings and distribution delivered.

P2, repeatable machine:

- Template engine for DM scripts, one-page memos, call agendas, and post-launch updates.
- Integration with an external CRM or Airtable if ops volume exceeds what a simple internal admin table can handle.
- Scheduled transparency update workflow for 6h, 72h, 14d, and 30d milestones.
- Partner/KOL inventory with delivery status and post URLs.

## Non-functional requirements

- Time to first usable ops view: 1-2 days.
- No chain/contract changes for the first ops sprint.
- No claims of per-token buyback for new Clanker launches unless the mechanism exists. Current Clanker launch path uses platform/creator/MINI-buyback rewards, and per-token buyback is rejected.
- Public numbers must be real or explicitly marked unavailable. Do not fabricate volume, revenue, burns, or treasury values.
- Lead/outreach notes can include sensitive sales context, so P0 can be admin-only or document-only. Public cohort page should include only confirmed, approved details.
- Data freshness target: reuse existing cached market data and revenue caches for public views; admin notes can be manually updated.

## Out of scope for August P0

- Building a full CRM.
- Automating X DMs or sending outreach from the product.
- New token economics or changing Clanker fee splits.
- A full partner/KOL marketplace.
- Onchain migration tooling for existing Virtuals tokens.
- Legal docs for distribution commitments beyond a lightweight ops checklist.

## Recommended data model

Smallest useful schema:

- `cohorts`: id, slug, name, description, starts_at, demo_day_at, status, created_at, updated_at.
- `cohort_leads`: id, cohort_id, project_name, project_handle, founder_handle, website_url, existing_token_symbol, existing_token_address, chain_id, target_path, status, priority, owner, fit_notes, latest_shipping_note, offer_angle, next_action_at, call_date, created_at, updated_at.
- `cohort_commitments`: id, lead_id, homepage_slot, x_posts_count, space_status, demo_day_status, partner_push_status, founder_post_status, asset_status, support_status, notes.
- `cohort_public_profiles`: id, lead_id, token_address, agent_id, headline, one_line_hook, card_image_url, demo_url, announcement_url, is_public, sort_order.

Use `target_path` enum values:

- `new_launch`
- `existing_token_amplification`
- `agent_service_build`
- `migration_later`

Use `status` enum values:

- `researched`
- `dm_drafted`
- `dm_sent`
- `replied`
- `call_booked`
- `qualified`
- `committed`
- `assets_ready`
- `scheduled`
- `live`
- `post_launch`
- `lost`

## Implementation slices

Slice 1: Ops doc + seed data

- Add a structured `docs/` or JSON seed file for the initial leads: Ethy, Jeff/Thirdfy, Tendre, KAi, plus 3-5 more.
- Include lead-specific angle, DM opener, offer hook, launch path, risks, and next action.
- This is enough for manual outreach immediately.

Slice 2: Internal cohort admin

- Add tables and migrations for cohorts/leads/commitments.
- Build `/admin/cohorts/august-2026` behind the existing admin gate.
- Actions: add/edit lead, update status, paste call notes, mark commitments, copy DM/memo.

Slice 3: Public cohort page

- Add `/cohort/august-2026`.
- Only render `is_public=true` confirmed profiles.
- Reuse existing token cards/chain badges and cached metrics where a `token_address` exists.
- For pre-live projects, show "scheduled" or "amplification planned" without fake numbers.

Slice 4: Founder proof dashboard

- Extend the token/agent page or add a shareable cohort proof panel.
- Reuse existing fee, x402, buyback, announcement, app, and agent update data.
- Add distribution checklist: homepage slot delivered, posts delivered, Space scheduled/done, Demo Day slot.

Slice 5: External ops integration

- If outreach becomes too much for in-app admin, connect Airtable/HubSpot/Linear later.
- Suggested first external integration is Airtable because the workflow is list-heavy and changes daily.

## Lead-specific routing

Ethy / $ETHY:

- Path: existing-token amplification first.
- Offer: "Bring ETHY's trading/revenue flywheel into a public Tokens.fun amplification slot without forcing a relaunch."
- Product needs: powered-by badge, public metrics card, announcement links, existing token profile, cohort page placement.
- Risk: do not imply Tokens.fun controls ETHY buybacks unless they integrate or provide verified data.

Jeff CEO / $CEO / Thirdfy:

- Path: existing-token amplification plus possible agent service build.
- Offer: "Finance-agent Demo Day anchor with a public operating history and governance narrative."
- Product needs: agent profile, milestone timeline, fee/x402 attribution if integrated, founder updates.
- Risk: separate Jeff CEO, Thirdfy, EarnClaw, and any token economics cleanly.

Tendre:

- Path: likely new launch or agent-service build.
- Offer: escrow/payment rails distribution and Demo Day validation.
- Product needs: founder memo, app/service demo, launch readiness checklist.
- Risk: verify current product/token status before public claims.

KAi:

- Path: qualify carefully before pitching token launch.
- Offer: agentic work/security platform angle only if they are crypto-native or open to an onchain service.
- Product needs: discovery memo first, then launch/amplification decision.
- Risk: search results include multiple KAI entities; do not assume the handle maps to the enterprise security company.

## Open questions

- Who owns cohort operations inside the app: current admin users only, or a broader ops role?
- Should the public cohort page launch before founders are confirmed, or stay hidden until 2 anchor commitments?
- Do Ethy and Jeff want amplification only, or a visible "Tokens.fun powered" integration?
- What exactly is the creator fee share being offered under the current Clanker fee model?
- Which August date is Demo Day, and how many homepage slots are guaranteed?

## Recommended next step

Ship Slice 1 and Slice 2 first. This gives the team a single command center for DMs and qualification calls this week, while avoiding risky token-economic claims. Then add the public cohort page only after at least two confirmed anchors are approved for public mention.
