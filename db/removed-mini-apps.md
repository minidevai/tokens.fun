# Removed MINI token apps

Snapshot of `token_apps` rows removed from the MINI token (`0x534b7aAD1Cdb6F02eC48CAbe428f0D9131E40B07`) on 2026-05-27.

Reason: only `tokens.fun` should display on the MINI coin page and in the homepage "featured" fan-out. The remaining row (`Tokens` / `tokens.fun`, `isPrimary=true`) is the only kept app.

To re-add, run the SQL at the bottom of this file against the Crystals DB.

## Removed rows (full snapshots)

### 1. Minidev — https://minidev.fun

```json
{
  "id": "7428d3ea-4e01-4212-8bd3-0cccb8e3b7d0",
  "tokenAddress": "0x534b7aAD1Cdb6F02eC48CAbe428f0D9131E40B07",
  "addedByUserId": "wallet_0x749565c3e1e96d7944680e684e005ca20e0bdab3",
  "source": "external",
  "name": "Minidev",
  "description": "Vibecode onchain apps.",
  "imageUrl": "https://gateway.pinata.cloud/ipfs/QmRvoCyn6dV3arWZvyGbjtrCorNDLXR1HFVjJLZWNxaEVC",
  "url": "https://minidev.fun",
  "minidevProjectId": null,
  "minidevPreviewUrl": null,
  "minidevBuildStatus": null,
  "minidevSetupUrl": null,
  "customSlug": null,
  "isLive": false,
  "isPrimary": false,
  "sortOrder": 1,
  "duneQueryIds": null,
  "duneRevenueColumn": null,
  "cachedRevenueUsd": null,
  "duneLastFetchedAt": null,
  "buildExperienceEnabled": false,
  "createdAt": "2026-04-23T16:18:00.679Z",
  "updatedAt": "2026-04-23T16:21:45.154Z"
}
```

### 2. EarnKit — https://earnkit.com

```json
{
  "id": "dbe27be0-0a82-4fc8-bacd-8016102df14f",
  "tokenAddress": "0x534b7aAD1Cdb6F02eC48CAbe428f0D9131E40B07",
  "addedByUserId": "wallet_0x749565c3e1e96d7944680e684e005ca20e0bdab3",
  "source": "external",
  "name": "EarnKit",
  "description": "Financial infrastructure for agentic apps.",
  "imageUrl": "https://gateway.pinata.cloud/ipfs/QmYFDbyRphKebqvzeQD2fWMp8uCoyvV7GhCK4Af1woXuvD",
  "url": "https://earnkit.com",
  "minidevProjectId": null,
  "minidevPreviewUrl": null,
  "minidevBuildStatus": null,
  "minidevSetupUrl": null,
  "customSlug": null,
  "isLive": false,
  "isPrimary": false,
  "sortOrder": 2,
  "duneQueryIds": null,
  "duneRevenueColumn": null,
  "cachedRevenueUsd": null,
  "duneLastFetchedAt": null,
  "buildExperienceEnabled": false,
  "createdAt": "2026-04-23T16:09:15.947Z",
  "updatedAt": "2026-04-23T16:21:45.380Z"
}
```

### 3. Earny — https://earny.chat

```json
{
  "id": "9fa97eb4-ff93-4f3f-9c89-2da3acce37dd",
  "tokenAddress": "0x534b7aAD1Cdb6F02eC48CAbe428f0D9131E40B07",
  "addedByUserId": "mini-deployer",
  "source": "external",
  "name": "Earny",
  "description": "Your Onchain CFO — find out how much you're leaving on the table every month.",
  "imageUrl": "https://res.cloudinary.com/dzr8cn56i/image/upload/v1776873826/earny_b2aycw.jpg",
  "url": "https://earny.chat",
  "minidevProjectId": null,
  "minidevPreviewUrl": null,
  "minidevBuildStatus": null,
  "minidevSetupUrl": null,
  "customSlug": null,
  "isLive": false,
  "isPrimary": false,
  "sortOrder": 3,
  "duneQueryIds": null,
  "duneRevenueColumn": null,
  "cachedRevenueUsd": null,
  "duneLastFetchedAt": null,
  "buildExperienceEnabled": false,
  "createdAt": "2026-04-22T16:16:52.176Z",
  "updatedAt": "2026-04-23T16:21:45.597Z"
}
```

### 4. Jenil AI — https://jenil.ai

```json
{
  "id": "a4fada1b-1fa4-44c6-bb4c-37bec6bca307",
  "tokenAddress": "0x534b7aAD1Cdb6F02eC48CAbe428f0D9131E40B07",
  "addedByUserId": "wallet_0x749565c3e1e96d7944680e684e005ca20e0bdab3",
  "source": "external",
  "name": "Jenil AI",
  "description": "AI co-founder for Jenil.",
  "imageUrl": "https://gateway.pinata.cloud/ipfs/Qmf6Ttu1tg8ie7xeeUh4fwQnojxMaeYXtm5mmYSk1mof7A",
  "url": "https://jenil.ai",
  "minidevProjectId": null,
  "minidevPreviewUrl": null,
  "minidevBuildStatus": null,
  "minidevSetupUrl": null,
  "customSlug": null,
  "isLive": false,
  "isPrimary": false,
  "sortOrder": 4,
  "duneQueryIds": null,
  "duneRevenueColumn": null,
  "cachedRevenueUsd": null,
  "duneLastFetchedAt": null,
  "buildExperienceEnabled": false,
  "createdAt": "2026-04-29T14:20:20.803Z",
  "updatedAt": "2026-04-29T14:20:20.803Z"
}
```

## Re-insert SQL (paste into Neon SQL editor or `psql`)

```sql
INSERT INTO token_apps (
  id, token_address, added_by_user_id, source, name, description, image_url, url,
  minidev_project_id, minidev_preview_url, minidev_build_status, minidev_setup_url,
  custom_slug, is_live, is_primary, sort_order, dune_query_ids, dune_revenue_column,
  cached_revenue_usd, dune_last_fetched_at, build_experience_enabled, created_at, updated_at
) VALUES
  (
    '7428d3ea-4e01-4212-8bd3-0cccb8e3b7d0',
    '0x534b7aAD1Cdb6F02eC48CAbe428f0D9131E40B07',
    'wallet_0x749565c3e1e96d7944680e684e005ca20e0bdab3',
    'external', 'Minidev', 'Vibecode onchain apps.',
    'https://gateway.pinata.cloud/ipfs/QmRvoCyn6dV3arWZvyGbjtrCorNDLXR1HFVjJLZWNxaEVC',
    'https://minidev.fun',
    NULL, NULL, NULL, NULL, NULL,
    false, false, 1, NULL, NULL, NULL, NULL, false,
    '2026-04-23T16:18:00.679Z', '2026-04-23T16:21:45.154Z'
  ),
  (
    'dbe27be0-0a82-4fc8-bacd-8016102df14f',
    '0x534b7aAD1Cdb6F02eC48CAbe428f0D9131E40B07',
    'wallet_0x749565c3e1e96d7944680e684e005ca20e0bdab3',
    'external', 'EarnKit', 'Financial infrastructure for agentic apps.',
    'https://gateway.pinata.cloud/ipfs/QmYFDbyRphKebqvzeQD2fWMp8uCoyvV7GhCK4Af1woXuvD',
    'https://earnkit.com',
    NULL, NULL, NULL, NULL, NULL,
    false, false, 2, NULL, NULL, NULL, NULL, false,
    '2026-04-23T16:09:15.947Z', '2026-04-23T16:21:45.380Z'
  ),
  (
    '9fa97eb4-ff93-4f3f-9c89-2da3acce37dd',
    '0x534b7aAD1Cdb6F02eC48CAbe428f0D9131E40B07',
    'mini-deployer',
    'external', 'Earny',
    'Your Onchain CFO — find out how much you''re leaving on the table every month.',
    'https://res.cloudinary.com/dzr8cn56i/image/upload/v1776873826/earny_b2aycw.jpg',
    'https://earny.chat',
    NULL, NULL, NULL, NULL, NULL,
    false, false, 3, NULL, NULL, NULL, NULL, false,
    '2026-04-22T16:16:52.176Z', '2026-04-23T16:21:45.597Z'
  ),
  (
    'a4fada1b-1fa4-44c6-bb4c-37bec6bca307',
    '0x534b7aAD1Cdb6F02eC48CAbe428f0D9131E40B07',
    'wallet_0x749565c3e1e96d7944680e684e005ca20e0bdab3',
    'external', 'Jenil AI', 'AI co-founder for Jenil.',
    'https://gateway.pinata.cloud/ipfs/Qmf6Ttu1tg8ie7xeeUh4fwQnojxMaeYXtm5mmYSk1mof7A',
    'https://jenil.ai',
    NULL, NULL, NULL, NULL, NULL,
    false, false, 4, NULL, NULL, NULL, NULL, false,
    '2026-04-29T14:20:20.803Z', '2026-04-29T14:20:20.803Z'
  );
```
