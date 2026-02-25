# Environment Variables Guide

## User-Signed Deployment (Recommended)

For the new user-signed deployment flow, you need:

### Required

```env
# Privy Authentication
NEXT_PUBLIC_PRIVY_APP_ID=your_privy_app_id
```

Get your Privy App ID from: https://dashboard.privy.io/

### Optional

```env
# Platform wallet that receives 50% of trading fees
NEXT_PUBLIC_ADMIN_WALLET=0x1234567890123456789012345678901234567890

# Buyback wallet that receives 10% of trading fees (for MINI buyback and burn)
NEXT_PUBLIC_BUYBACK_WALLET=0x1234567890123456789012345678901234567890
```

## API Deployment (Protected)

The API deployment route (`/api/v1/deploy`) requires authentication:

### Required

```env
# API Secret for authentication
API_SECRET=your_secure_random_string_here

# Admin wallet for deployment
ADMIN_PRIVATE_KEY=0x...
ADMIN_WALLET_ADDRESS=0x...
```

**Generate a secure API secret:**
```bash
# Using Node.js
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Or using OpenSSL
openssl rand -hex 32
```

**Usage:**
```bash
curl -X POST https://your-domain.com/api/v1/deploy \
  -H "Authorization: Bearer YOUR_API_SECRET" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "My Token",
    "symbol": "MTK",
    "creatorWallet": "0x..."
  }'
```

## Legacy Admin-Signed Deployment (Deprecated)

The old deployment route (`/api/deploy-token`) is deprecated:

### No Longer Recommended

```env
# ⚠️ DEPRECATED - Only needed for backward compatibility
ADMIN_PRIVATE_KEY=0x...
ADMIN_WALLET_ADDRESS=0x...
```

**Why deprecated?**
- Admin wallet appears as on-chain creator (not the user)
- Centralized control over tokens
- Security risk of managing private keys
- Users don't have true ownership

## Migration Path

1. **Remove from .env** (if using new flow only):
   - `ADMIN_PRIVATE_KEY`
   - `ADMIN_WALLET_ADDRESS` (unless using as platform fee recipient)

2. **Add to .env**:
   - `NEXT_PUBLIC_PRIVY_APP_ID`

3. **Keep `NEXT_PUBLIC_ADMIN_WALLET`** if you want platform to receive 50% of fees
4. **Set `NEXT_PUBLIC_BUYBACK_WALLET`** for the 10% buyback allocation

## Database

```env
# Neon Database (PostgreSQL)
DATABASE_URL=postgresql://user:password@host/database?sslmode=require
```

## Cloudinary (Image Upload)

```env
CLOUDINARY_CLOUD_NAME=your_cloud_name
CLOUDINARY_API_KEY=your_api_key
CLOUDINARY_API_SECRET=your_api_secret
```

## Moralis (Holder Data)

```env
MORALIS_API_KEY=your_moralis_api_key
```

Get your Moralis API key from: https://admin.moralis.io/

## Blockchain RPC

```env
BASE_RPC_URL=https://mainnet.base.org
```

Use a custom RPC URL for better reliability (e.g., Alchemy, Infura, or QuickNode).

## MINI Buyback and Burn

The platform automatically buys back and burns MINI tokens using 10% of trading fees.

### Required for Buyback

```env
# Buyback wallet that accumulates WETH from 10% fee split
BUYBACK_WALLET_ADDRESS=0x...
BUYBACK_WALLET_PRIVATE_KEY=0x...

# Authentication secret for cron job (generate with: openssl rand -hex 32)
CRON_SECRET=your_secure_random_string_here
```

### Configurable Parameters

```env
# Buyback Schedule (cron format)
# Default: Daily at 9 AM EST (14:00 UTC)
BUYBACK_CRON_SCHEDULE="0 14 * * *"

# Minimum USD value to trigger buyback (default: $100)
# Buyback only executes if WETH value >= this threshold
BUYBACK_MIN_VALUE_USD=100

# Slippage tolerance in basis points (default: 500 = 5%)
BUYBACK_SLIPPAGE_BPS=500

# Token addresses (defaults provided, override if needed)
MINI_TOKEN_ADDRESS=0x534b7aAD1Cdb6F02eC48CAbe428f0D9131E40B07
BURN_ADDRESS=0x000000000000000000000000000000000000dEaD
```

### How it Works

1. Trading fees are split: 40% creator, 50% admin, 10% buyback wallet
2. WETH accumulates in the buyback wallet
3. Every day at 9 AM EST, a cron job checks if WETH value >= $100
4. If threshold is met, WETH is swapped for MINI tokens via Uniswap V4
5. All MINI tokens are sent to the burn address (permanently removed from circulation)

### Manual Trigger

You can manually trigger a buyback by calling the API:

```bash
curl -X POST https://your-domain.com/api/buyback \
  -H "Authorization: Bearer YOUR_CRON_SECRET"
```

## Complete Example

```env
# Authentication
NEXT_PUBLIC_PRIVY_APP_ID=clxxx...

# Platform wallet (receives 50% of trading fees)
NEXT_PUBLIC_ADMIN_WALLET=0x1234567890123456789012345678901234567890

# Buyback wallet (receives 10% of trading fees for MINI buyback and burn)
NEXT_PUBLIC_BUYBACK_WALLET=0x1234567890123456789012345678901234567890
BUYBACK_WALLET_ADDRESS=0x1234567890123456789012345678901234567890
BUYBACK_WALLET_PRIVATE_KEY=0x...

# Buyback configuration
BUYBACK_CRON_SCHEDULE="0 14 * * *"
BUYBACK_MIN_VALUE_USD=100
BUYBACK_SLIPPAGE_BPS=500
CRON_SECRET=your_secure_cron_secret_here

# Database
DATABASE_URL=postgresql://user:password@host/database?sslmode=require

# Image Upload
CLOUDINARY_CLOUD_NAME=your_cloud_name
CLOUDINARY_API_KEY=your_api_key
CLOUDINARY_API_SECRET=your_api_secret

# Moralis (Holder Data)
MORALIS_API_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...

# Blockchain RPC (optional)
BASE_RPC_URL=https://mainnet.base.org

# Legacy (only if you need backward compatibility)
# ADMIN_PRIVATE_KEY=0x...
# ADMIN_WALLET_ADDRESS=0x...
```

## Security Notes

- **Never commit `.env` file to git**
- **Never expose private keys**
- **Use environment variables in production**
- **Rotate keys regularly**
- **Use different keys for dev/staging/prod**
