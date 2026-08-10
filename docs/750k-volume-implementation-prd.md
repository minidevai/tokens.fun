# PRD: August Agent Launch Wave

Date: 2026-08-10  
Goal: create an implementation-ready plan across `tokens.fun` and `minidevai/founders` to support a credible path to `$750k` campaign trading volume by August 31, 2026.

## 1. Objective

Ship the minimum product and ops system needed to run an August Agent Launch Wave:

- capture and qualify founder leads,
- route live founders into `new_launch` or `existing_token_amplification`,
- publish a confirmed public launch wave,
- surface live campaign proof from Tokens.fun metrics,
- drive scheduled founder/community activation events.

Assumption: `$750k volume` means aggregate campaign-window trading volume from August 10-31, 2026. If the target is 7-day volume, timelines stay the same but launch density and partner distribution must increase.

## 2. Repos

### `tokens.fun`

Owns product truth and campaign operations:

- DB schema and APIs,
- admin cohort board,
- public cohort/launch-wave page,
- homepage launch-wave module,
- token/agent metric aggregation,
- founder proof cards,
- internal campaign status.

### `minidevai/founders`

Owns acquisition/capture:

- campaign landing page at `founders.tokens.fun`,
- application and nomination form,
- UTM/source capture,
- fast-lane copy for live agent founders,
- redirect/CTA back into Tokens.fun campaign once public.

## 3. Users

- Agent founder: wants distribution, launch support, proof of earnings/volume, and optional existing-token support.
- Tokens.fun ops: needs lead status, commitments, launch schedule, distribution checklist, and public-safe copy.
- Trader/community member: needs launch calendar, confirmed founders, live metrics, and reasons to return.
- Internal team: needs one scoreboard for campaign progress toward `$750k`.

## 4. Requirements

### P0: launch control room

- Capture lead submissions with source/UTM, target path, current token/app URL, latest shipping proof, social/community size.
- Store or track lead status: `new`, `researched`, `dm_sent`, `replied`, `call_booked`, `qualified`, `committed`, `scheduled`, `live`, `post_launch`, `lost`.
- Re-enable a visible Tokens.fun path to founder activation.
- Create lead memo templates and DM/call scripts outside the app if needed.
- Do not block outreach on DB/admin implementation.

### P1: productized campaign

- Add first-class campaign/cohort data to Tokens.fun.
- Build an admin board for leads, commitments, public profile readiness, and launch schedule.
- Build `/cohort/august-2026` with confirmed public profiles only.
- Add a homepage launch-wave module during the campaign.
- Aggregate campaign volume from linked Tokens.fun token rows; allow manual external-token metric links for amplification projects.
- Show delivered distribution commitments: homepage, posts, Space, Demo Day, assets, 6h/24h/72h updates.

### P2: repeatable system

- Replace Google Apps Script form with a Tokens.fun lead API.
- Add lead scoring, source attribution, and export.
- Add share cards for founder proof updates.
- Add reusable cohort templates.

## 5. Non-goals

- No automated X DM sending.
- No wash-volume or circular-trading incentives.
- No promise of guaranteed trading volume.
- No token economics change in this PRD.
- No per-token buyback promise for Clanker launches unless the economics are changed separately.
- No public listing of unconfirmed founders.

## 6. Data model

Add to `tokens.fun`:

```ts
cohorts {
  id, slug, name, status, startsAt, endsAt, demoDayAt, targetVolumeUsd,
  publicUrl, createdAt, updatedAt
}

cohortLeads {
  id, cohortId, projectName, projectHandle, founderHandle, founderEmail,
  websiteUrl, appUrl, existingTokenSymbol, existingTokenAddress, chainId,
  targetPath, status, priority, owner, source, utmJson,
  latestShippingNote, fitNotes, offerAngle, nextActionAt, callDate,
  isPublicCandidate, createdAt, updatedAt
}

cohortCommitments {
  id, leadId, homepageSlotStatus, xPostsPlanned, xPostsDelivered,
  spaceStatus, demoDayStatus, partnerPushStatus, founderPostStatus,
  assetStatus, update6hStatus, update24hStatus, update72hStatus, notes
}

cohortPublicProfiles {
  id, leadId, tokenAddress, agentId, externalTokenUrl, headline,
  oneLineHook, cardImageUrl, demoUrl, announcementUrl, isPublic, sortOrder
}
```

Enums:

- `targetPath`: `new_launch`, `existing_token_amplification`, `agent_service_build`, `migration_later`, `not_sure`
- `cohort.status`: `draft`, `private`, `public`, `live`, `complete`
- `commitment status`: `not_started`, `planned`, `delivered`, `blocked`, `skipped`

## 7. Implementation plan

### Phase 0: manual ops, same day

Repo: no code required, docs/spreadsheet acceptable.

- Create launch-wave lead board.
- Seed Ethy, Jeff/Thirdfy, Tendre, KAi, plus 5 more.
- Assign owner and next action per lead.
- Approve exact public language for fee share, MINI buyback, and existing-token support.

Acceptance:

- 10 leads tracked.
- 8 DM drafts ready.
- 4 DMs sent.

### Phase 1: `minidevai/founders` capture update

Repo: `minidevai/founders`

- Change hero to Agent Launch Wave campaign.
- Add existing-token-friendly section.
- Add fields: target path, current token/app URL, latest shipping proof, community size, nomination source.
- Persist UTM/source fields in form payload.
- Add deadline and selection language.
- Keep visual scope small: copy/form changes only unless layout breaks.

Acceptance:

- Form submits all new fields.
- Existing-token founders understand they do not need to relaunch.
- Tokens.fun logo and CTA routes are correct.

### Phase 2: `tokens.fun` funnel reconnect

Repo: `tokens.fun`

- Re-enable Founders nav or add homepage CTA to `founders.tokens.fun`.
- Add Launch Wave CTA module above Featured or below hero.
- Add campaign-safe copy and deadline.

Acceptance:

- Desktop and mobile nav expose founder path.
- Homepage has one clear founder activation CTA.
- No conflicting `/founders` versus `founders.tokens.fun` messaging.

### Phase 3: `tokens.fun` cohort schema and admin

Repo: `tokens.fun`

- Add Drizzle schema and migration for cohort tables.
- Add `/admin/cohorts/[slug]`.
- Support create/update lead, commitment, and public profile status.
- Include copy buttons for DM, memo, and call agenda.
- Keep admin behind existing access gate.

Acceptance:

- Ops can manage full August board without editing DB manually.
- A lead can move from `researched` to `live`.
- Public profile can be toggled only when approved.

### Phase 4: public launch-wave page

Repo: `tokens.fun`

- Add `/cohort/august-2026`.
- Render confirmed public profiles only.
- For Tokens.fun tokens, reuse cached market/fee/revenue fields.
- For external tokens, show manually linked external URL and mark metrics as external/unverified unless sourced.
- Add schedule, Space/Demo Day CTA, and campaign volume total.

Acceptance:

- Unconfirmed leads never render publicly.
- Zero or missing metrics render as unavailable, not fabricated.
- Campaign page links to token/agent/app pages where available.

### Phase 5: launch-wave homepage and metrics

Repo: `tokens.fun`

- Add `LaunchWaveCampaign` component on homepage during campaign.
- Add campaign aggregate read helper.
- Show campaign volume, number of launches/amplifications, next live event, and top cohort rows.
- Add 6h/24h/72h update slots via `cohortCommitments` or existing announcements.

Acceptance:

- Homepage can drive users into the live wave.
- Campaign total is traceable to linked token rows or clearly marked external metrics.
- Updates can be published without deploys when possible.

## 8. Measurement

Primary:

- campaign trading volume: target `$750k`,
- number of founder activations: target `5+`,
- anchor commitments: target `2+`,
- campaign page visits: target `1,000+`,
- watchlist/CTA clicks: target `200+`.

Secondary:

- replies from target DMs,
- calls booked,
- public profiles approved,
- Spaces/RSVPs,
- 6h/24h/72h update delivery rate,
- fees/revenue surfaced.

## 9. Messaging rules

- Use: "distribution, public metrics, fee attribution, launch support."
- Use: "existing-token friendly."
- Use: "MINI buyback" for current Clanker launch split.
- Avoid: "guaranteed volume."
- Avoid: "automatic buybacks for your external token."
- Avoid: naming unconfirmed founders.

## 10. Ticket order

1. `founders`: update campaign copy and form fields.
2. `tokens.fun`: reconnect founder CTA from nav/homepage.
3. `tokens.fun`: add cohort schema/migration.
4. `tokens.fun`: add admin board.
5. `tokens.fun`: add public cohort page.
6. `tokens.fun`: add homepage launch-wave module.
7. `tokens.fun`: add campaign metrics helper.
8. `tokens.fun`: add proof/update workflow.

## 11. Open decisions

- Canonical volume source: cached DB, DexScreener, GeckoTerminal, or onchain swap logs.
- Whether `founders.tokens.fun` remains canonical or gets folded into `/founders`.
- Exact Demo Day date.
- Exact distribution inventory.
- Exact creator fee-share language for the offer.
