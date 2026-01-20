# Crystals Token Deployment API Documentation

## Overview

The Crystals Token Deployment API allows you to programmatically deploy ERC-20 tokens on Base blockchain using the Clanker protocol. This API handles all the complexity of token deployment, liquidity pool creation, and fee distribution.

**Base URL**: `https://your-domain.com/api/v1/deploy`

**Network**: Base (Chain ID: 8453)

---

## Authentication

All requests require API key authentication via Bearer token.

### Headers
```
Authorization: Bearer YOUR_DEPLOY_API_KEY
Content-Type: application/json
```

### Getting an API Key
Contact the platform administrator to obtain your `DEPLOY_API_KEY`.

---

## Rate Limits

- **Hourly**: 5 requests per hour per IP address
- **Daily**: 20 requests per day per IP address

Rate limit information is included in response headers:
- `X-RateLimit-Limit`: Maximum requests allowed
- `X-RateLimit-Remaining`: Remaining requests in current window
- `X-RateLimit-Reset`: Unix timestamp when the limit resets
- `Retry-After`: Seconds to wait before retrying (only on 429 errors)

---

## Endpoint

### POST /api/v1/deploy

Deploy a new token on Base blockchain.

---

## Request Parameters

### Required Fields

| Field | Type | Description | Validation |
|-------|------|-------------|------------|
| `name` | string | Token name | Max 50 characters, non-empty |
| `symbol` | string | Token symbol/ticker | Max 10 characters, non-empty, auto-uppercased |
| `creatorWallet` | string | Creator's Ethereum wallet address | Valid Ethereum address (0x..., 42 chars) |

### Optional Fields

| Field | Type | Description | Validation | Default |
|-------|------|-------------|------------|---------|
| `description` | string | Token description | Any string | null |
| `imageUrl` | string | URL to token image/logo | Valid URL | null |
| `website` | string | Project website URL | Valid URL | null |
| `twitter` | string | Twitter/X profile URL | Valid URL | null |
| `telegram` | string | Telegram group/channel URL | Valid URL | null |
| `farcaster` | string | Farcaster profile URL | Valid URL | null |
| `devBuyEth` | number | ETH amount for creator's initial buy | 0-10 ETH | 0 |
| `feeType` | string | Fee type: "static" or "dynamic" | "static" or "dynamic" | "dynamic" |
| `vault` | object | Creator vault configuration (see below) | See vault fields | null |
| `source` | string | Platform/source identifier | Any string | "external" |
| `sourceUserId` | string | User ID from your platform | Any string | null |

### Vault Configuration (Optional)

The `vault` object allows you to lock a percentage of tokens for the creator with a lockup period:

| Field | Type | Description | Validation | Default |
|-------|------|-------------|------------|---------|
| `vault.percentage` | number | Percentage of tokens to vault | 1-100 | Required if vault is set |
| `vault.lockupDays` | number | Lockup duration in days | Minimum 7 days | Required if vault is set |
| `vault.vestingDays` | number | Vesting duration after lockup | 0 or more | 0 (immediate unlock) |

---

## Token Configuration

### Trading Fees

**Default: Dynamic Fees** (recommended for most tokens)

| Parameter | Value | Description |
|-----------|-------|-------------|
| Base Fee | 0.5% | Minimum fee during normal trading |
| Max Fee | 5% | Maximum fee during high volatility |
| Clanker Fee | 1% | Protocol fee |
| Paired Fee | 1% | Paired token fee |

Dynamic fees automatically adjust based on market conditions to protect against manipulation.

**Alternative: Static Fees** (set `feeType: "static"`)

| Parameter | Value | Description |
|-----------|-------|-------------|
| Buy Fee | 1% | Fixed buy fee |
| Sell Fee | 1% | Fixed sell fee |

### Liquidity Pool
- **Paired Token**: WETH (Wrapped Ether on Base)
- **Initial Market Cap**: ~10 ETH
- **Pool Positions**: 
  - 95% of liquidity: Tick range -423,800 to -318,400
  - 5% of liquidity: Tick range -318,400 to -100,000

### Fee Distribution (Revenue Split)
- **Creator Wallet**: 40% of trading fees (both tokens)
- **Platform Wallet**: 60% of trading fees (both tokens)

### Gas Fees
- Paid by the platform's gas wallet
- Creator does not pay any gas fees

---

## Request Example

### cURL
```bash
curl -X POST https://your-domain.com/api/v1/deploy \
  -H "Authorization: Bearer YOUR_DEPLOY_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "My Awesome Token",
    "symbol": "MAT",
    "creatorWallet": "0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb",
    "description": "The most awesome token on Base",
    "imageUrl": "https://example.com/token-logo.png",
    "website": "https://mytoken.com",
    "twitter": "https://twitter.com/mytoken",
    "telegram": "https://t.me/mytoken",
    "devBuyEth": 0.1,
    "source": "my-platform",
    "sourceUserId": "user123"
  }'
```

### cURL with Vault Configuration
```bash
curl -X POST https://your-domain.com/api/v1/deploy \
  -H "Authorization: Bearer YOUR_DEPLOY_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Vaulted Token",
    "symbol": "VAULT",
    "creatorWallet": "0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb",
    "description": "A token with creator vault",
    "vault": {
      "percentage": 20,
      "lockupDays": 30,
      "vestingDays": 60
    },
    "feeType": "dynamic"
  }'
```

### JavaScript (fetch)
```javascript
const response = await fetch('https://your-domain.com/api/v1/deploy', {
  method: 'POST',
  headers: {
    'Authorization': 'Bearer YOUR_DEPLOY_API_KEY',
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({
    name: 'My Awesome Token',
    symbol: 'MAT',
    creatorWallet: '0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb',
    description: 'The most awesome token on Base',
    imageUrl: 'https://example.com/token-logo.png',
    website: 'https://mytoken.com',
    twitter: 'https://twitter.com/mytoken',
    telegram: 'https://t.me/mytoken',
    devBuyEth: 0.1,
    source: 'my-platform',
    sourceUserId: 'user123'
  })
});

const data = await response.json();
console.log(data);
```

### Python (requests)
```python
import requests

url = 'https://your-domain.com/api/v1/deploy'
headers = {
    'Authorization': 'Bearer YOUR_DEPLOY_API_KEY',
    'Content-Type': 'application/json'
}
payload = {
    'name': 'My Awesome Token',
    'symbol': 'MAT',
    'creatorWallet': '0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb',
    'description': 'The most awesome token on Base',
    'imageUrl': 'https://example.com/token-logo.png',
    'website': 'https://mytoken.com',
    'twitter': 'https://twitter.com/mytoken',
    'telegram': 'https://t.me/mytoken',
    'devBuyEth': 0.1,
    'source': 'my-platform',
    'sourceUserId': 'user123'
}

response = requests.post(url, headers=headers, json=payload)
data = response.json()
print(data)
```

---

## Response Format

### Success Response (200 OK)

```json
{
  "success": true,
  "tokenAddress": "0x5939845d4b7D093761c8FDD6cec54b00a1642a5f",
  "txHash": "0xf0fba822418f7562d18a5c15c34772305365ed615546663b4860d722c5b7344a",
  "urls": {
    "clankerWorld": "https://clanker.world/clanker/0x5939845d4b7D093761c8FDD6cec54b00a1642a5f",
    "basescan": "https://basescan.org/address/0x5939845d4b7D093761c8FDD6cec54b00a1642a5f",
    "crystals": "https://crystals.fun/coin/0x5939845d4b7D093761c8FDD6cec54b00a1642a5f"
  }
}
```

| Field | Type | Description |
|-------|------|-------------|
| `success` | boolean | Always `true` for successful deployments |
| `tokenAddress` | string | Deployed token contract address on Base |
| `txHash` | string | Blockchain transaction hash |
| `urls.clankerWorld` | string | View token on Clanker World |
| `urls.basescan` | string | View token on Basescan explorer |
| `urls.crystals` | string | View token on Crystals platform |

---

## Error Responses

### 401 Unauthorized
Missing or invalid API key.

```json
{
  "error": "Unauthorized",
  "message": "Invalid or missing API key. Please provide a valid Authorization header with your DEPLOY_API_KEY."
}
```

### 400 Bad Request
Invalid request parameters.

```json
{
  "error": "Invalid request",
  "message": "Token name is required"
}
```

**Common validation errors:**
- `"Token name is required"`
- `"Token symbol is required"`
- `"Creator wallet address is required"`
- `"Creator wallet must be a valid Ethereum address (0x...)"`
- `"Token symbol must be 10 characters or less"`
- `"Token name must be 50 characters or less"`
- `"Dev buy amount must be between 0 and 10 ETH"`

### 429 Too Many Requests
Rate limit exceeded.

```json
{
  "error": "Rate limit exceeded",
  "message": "Too many requests. Please try again in 3600 seconds.",
  "retryAfter": 3600
}
```

Or for daily limit:

```json
{
  "error": "Daily rate limit exceeded",
  "message": "You have reached the daily limit of 20 deployments. Please try again tomorrow.",
  "retryAfter": 43200
}
```

### 503 Service Unavailable
Server configuration error (gas wallet not configured).

```json
{
  "error": "Server configuration error",
  "message": "Gas wallet not configured. Please contact administrator."
}
```

### 500 Internal Server Error
Deployment failed or unexpected error.

```json
{
  "error": "Internal server error",
  "message": "Deployment failed: insufficient funds"
}
```

---

## Integration Guide

### Step 1: Obtain API Key
Contact the platform administrator to get your `DEPLOY_API_KEY`.

### Step 2: Collect User Information
From your platform, collect:
- Token name and symbol
- User's wallet address (must be a valid Ethereum address)
- Optional: description, image, social links, dev buy amount

### Step 3: Make API Request
Send a POST request with the collected information and your API key.

### Step 4: Handle Response
- **Success**: Store the `tokenAddress` and `txHash` in your database
- **Error**: Display appropriate error message to user
- **Rate Limit**: Implement retry logic with exponential backoff

### Step 5: Display Results
Show the user:
- Token contract address
- Transaction hash
- Links to view on block explorers
- Information about fee distribution (40% to them, 60% to platform)

---

## Best Practices

### 1. Validate Input Client-Side
Before making API requests, validate:
- Wallet address format (0x followed by 40 hex characters)
- Token name and symbol length
- Dev buy amount range
- URL formats for social links

### 2. Handle Rate Limits
```javascript
async function deployWithRetry(payload, maxRetries = 3) {
  for (let i = 0; i < maxRetries; i++) {
    const response = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });
    
    if (response.status === 429) {
      const data = await response.json();
      const retryAfter = data.retryAfter || 60;
      await new Promise(resolve => setTimeout(resolve, retryAfter * 1000));
      continue;
    }
    
    return response.json();
  }
  throw new Error('Max retries exceeded');
}
```

### 3. Store Deployment Data
Save to your database:
- Token address
- Transaction hash
- User ID
- Timestamp
- All token metadata

### 4. Monitor Transaction Status
After deployment, you can monitor the transaction on Basescan:
```
https://basescan.org/tx/{txHash}
```

### 5. Inform Users About Fee Split
Clearly communicate to users:
- They receive 40% of all trading fees
- Platform receives 60% of all trading fees
- Gas fees are paid by the platform
- Fees are distributed in both tokens (token and WETH)

---

## Fee Collection

### How Fees Work
When users trade the deployed token:
1. 1% fee is charged on buys (in WETH)
2. 1% fee is charged on sells (in the token)
3. Fees are automatically split:
   - 40% sent to `creatorWallet`
   - 60% sent to platform wallet

### Claiming Fees
Fees accumulate in the Clanker protocol and can be claimed by:
- Creator: Using their wallet at Clanker World
- Platform: Using the admin wallet

---

## Technical Details

### Blockchain
- **Network**: Base (Ethereum L2)
- **Chain ID**: 8453
- **RPC**: https://mainnet.base.org

### Token Standard
- **Type**: ERC-20
- **Extensions**: Clanker v4 protocol features
- **Liquidity**: Uniswap V3 pool with WETH

### Smart Contracts
- Deployed via Clanker SDK v4
- Token admin: Platform's gas wallet
- Fee recipients: Creator (40%) + Platform (60%)

---

## Support & Contact

For API access, issues, or questions:
- Contact platform administrator for API keys
- Check transaction status on Basescan
- View token details on Clanker World

---

## Changelog

### v1.0.0 (Current)
- Initial API release
- Support for basic token deployment
- Fixed 40/60 fee split
- Rate limiting: 5/hour, 20/day
- Support for metadata and social links
- Dev buy functionality

---

## Health Check

### GET /api/v1/deploy

Check API status and view documentation.

**Response:**
```json
{
  "name": "Crystals Token Deployment API",
  "version": "1.0.0",
  "status": "operational",
  "documentation": {
    "endpoint": "POST /api/v1/deploy",
    "description": "Deploy a new token on Base via Clanker",
    "authentication": {
      "type": "Bearer Token",
      "header": "Authorization: Bearer YOUR_DEPLOY_API_KEY",
      "note": "Contact admin for API key"
    },
    "rateLimits": {
      "hourly": "5 requests per hour",
      "daily": "20 requests per day"
    },
    "requiredFields": {
      "name": "Token name (string, max 50 chars)",
      "symbol": "Token symbol (string, max 10 chars)",
      "creatorWallet": "Creator's wallet address (0x...)"
    }
  }
}
```

---

## Appendix: Complete TypeScript Interface

```typescript
interface DeployTokenRequest {
  // Required
  name: string;                    // Max 50 chars
  symbol: string;                  // Max 10 chars
  creatorWallet: string;           // 0x... format
  
  // Optional metadata
  description?: string;
  imageUrl?: string;
  website?: string;
  twitter?: string;
  telegram?: string;
  farcaster?: string;
  
  // Optional dev buy
  devBuyEth?: number;              // 0-10 ETH
  
  // Optional tracking
  source?: string;
  sourceUserId?: string;
}

interface DeployTokenResponse {
  success: true;
  tokenAddress: string;
  txHash: string;
  urls: {
    clankerWorld: string;
    basescan: string;
    crystals: string;
  };
}

interface ErrorResponse {
  error: string;
  message: string;
  retryAfter?: number;             // Only for 429 errors
}
```
