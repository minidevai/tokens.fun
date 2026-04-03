# tokens.fun — Changes Required for X Bot Flow B (no URL)

## Background

The X bot now distinguishes between three deploy flows:

| Flow | Condition | `tokenSource` sent to deploy API |
|---|---|---|
| A — scratch | No existing app, minidev builds | `"minidev"` |
| B (url) — existing, URL known | `appUrl` scraped from tweet/thread | `"external"` + `appUrl` |
| B (no url) — existing, URL missing | Existing intent but no URL found | `"external"` (no `appUrl`) |

Flow B (no url) is new. It covers cases like "tokenise the above launch" where no URL was scraped from the thread. The token deploys cleanly, and the bot replies pointing the creator to the coin page to add the URL later.

---

## 1. Deploy API — `POST /api/v1/deploy`

**Change**: Accept `tokenSource: "external"` without an `appUrl` field.

Currently, if `tokenSource` is `"external"`, the API may require `appUrl` to be present. This should be made optional — the URL can be added post-deployment via the new endpoint below.

No other changes to this endpoint.

---

## 2. New Endpoint — Update App URL

```
PATCH /api/v1/coin/:tokenAddress/app-url
Authorization: Bearer <DEPLOY_API_KEY>
Content-Type: application/json

Body:
{
  "appUrl": "https://myapp.example.com"
}
```

- Validates that the token exists
- Validates that the authenticated wallet matches the token's `creatorWallet`
- Sets / updates the `appUrl` on the token record
- Returns `{ success: true }` on success

---

## 3. Coin Page UI — `/coin/:tokenAddress`

Show an **"Add your app URL"** CTA when:
- Connected wallet === token's `creatorWallet`
- Token's `appUrl` is not yet set (null / empty)
- `tokenSource === "external"` (i.e. this is not a minidev-built token)

**Behaviour:**
- Button opens a modal with a URL text input
- On submit: calls `PATCH /api/v1/coin/:tokenAddress/app-url` with the entered URL
- On success: refreshes the coin page state so the app URL appears and the CTA disappears
