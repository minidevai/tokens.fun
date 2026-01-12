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
# Platform wallet that receives 60% of trading fees
NEXT_PUBLIC_ADMIN_WALLET=0x1234567890123456789012345678901234567890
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

3. **Keep `NEXT_PUBLIC_ADMIN_WALLET`** if you want platform to receive 60% of fees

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

## Complete Example

```env
# Authentication
NEXT_PUBLIC_PRIVY_APP_ID=clxxx...

# Platform wallet (optional - for fee sharing)
NEXT_PUBLIC_ADMIN_WALLET=0x1234567890123456789012345678901234567890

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
