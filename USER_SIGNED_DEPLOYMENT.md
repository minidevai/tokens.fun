# User-Signed Token Deployment

## Overview

The Crystals platform now supports **user-signed deployments**, where users connect their wallets and sign deployment transactions themselves. This approach provides:

✅ **True Ownership**: Users appear as the on-chain creator  
✅ **Full Control**: Users have admin rights over their tokens  
✅ **Transparency**: No centralized admin wallet involved  
✅ **Security**: Users control their own private keys  

## How It Works

### Previous Approach (Deprecated)
- Platform used `ADMIN_PRIVATE_KEY` to deploy tokens
- Admin wallet appeared as the on-chain creator
- Users only received 40% of fees as reward recipients
- Users didn't need ETH for gas fees

### New Approach (Recommended)
- Users connect their wallet via Privy
- Users sign the deployment transaction
- Users appear as the on-chain creator
- Users pay gas fees (~$0.50-$2 on Base)
- Users have full admin control

## Implementation Guide

### For Frontend Integration

#### 1. Install Dependencies

```bash
npm install @privy-io/react-auth viem clanker-sdk
```

#### 2. Setup Privy Provider

Wrap your app with Privy provider (see `app/providers/PrivyProvider.tsx`):

```tsx
import { PrivyProvider } from '@privy-io/react-auth';

<PrivyProvider appId="your-privy-app-id">
  {children}
</PrivyProvider>
```

#### 3. Use the Deployment Hook

```tsx
import { useTokenDeployment } from '@/hooks/useTokenDeployment';
import { usePrivy, useWallets } from '@privy-io/react-auth';

function DeployTokenComponent() {
  const { authenticated, login } = usePrivy();
  const { wallets } = useWallets();
  const { deployToken, deploying, txHash, error } = useTokenDeployment();

  const handleDeploy = async () => {
    if (!authenticated) {
      login();
      return;
    }

    const result = await deployToken({
      name: "My Token",
      symbol: "MTK",
      userWalletAddress: wallets[0].address,
      description: "A cool token",
      imageUrl: "https://example.com/image.png",
      devBuy: { ethAmount: 0.01 }, // Optional
    });

    if (result.success) {
      console.log("Token deployed at:", result.tokenAddress);
    }
  };

  return (
    <button onClick={handleDeploy} disabled={deploying}>
      {deploying ? "Deploying..." : "Deploy Token"}
    </button>
  );
}
```

### Configuration Options

```typescript
interface DeploymentConfig {
  // Required
  name: string;                    // Token name
  symbol: string;                  // Token symbol (max 10 chars)
  userWalletAddress: string;       // User's wallet address (0x...)
  
  // Optional
  description?: string;            // Token description
  socialMediaUrls?: string[];      // Array of social media URLs
  imageUrl?: string;               // Token image URL
  
  // Optional context for tracking
  context?: {
    interface?: string;            // e.g., "Crystals"
    platform?: string;             // e.g., "farcaster", "twitter"
    messageId?: string;            // Social post ID
    id?: string;                   // User ID on platform
  };
  
  // Optional dev buy
  devBuy?: {
    ethAmount: number;             // ETH amount (0-10)
  };
}
```

### Token Configuration

All tokens deployed use these settings:

- **Fees**: 1% static trading fee
- **Rewards Split**: 40% to creator, 60% to platform
- **Pool**: WETH paired with ~10 ETH starting market cap
- **Network**: Base (Ethereum L2)

## Migration from Old API

### Old Approach (Server-Side)

```typescript
// ❌ Deprecated - uses admin private key
const response = await fetch('/api/deploy-token', {
  method: 'POST',
  body: JSON.stringify({
    name: "My Token",
    symbol: "MTK",
    userWalletAddress: "0x...",
  }),
});
```

### New Approach (Client-Side)

```typescript
// ✅ Recommended - user signs transaction
import { useTokenDeployment } from '@/hooks/useTokenDeployment';

const { deployToken } = useTokenDeployment();
const result = await deployToken({
  name: "My Token",
  symbol: "MTK",
  userWalletAddress: walletAddress,
});
```

## Gas Fees

Users need ETH on Base to pay for deployment gas fees:

- **Typical Cost**: $0.50 - $2.00 USD
- **Network**: Base (Ethereum L2)
- **Required**: Users must have sufficient ETH in their wallet

## Environment Variables

### Required

```env
NEXT_PUBLIC_PRIVY_APP_ID=your_privy_app_id
```

### Optional

```env
# Platform wallet for 60% fee share
NEXT_PUBLIC_ADMIN_WALLET=0x...
```

### No Longer Required

```env
# ❌ Not needed for user-signed deployments
# ADMIN_PRIVATE_KEY=...
```

## Benefits

### For Users
- ✅ True ownership of tokens
- ✅ Full admin control
- ✅ Transparent on-chain creator
- ✅ No trust in centralized admin

### For Platform
- ✅ No liability for user tokens
- ✅ No need to manage private keys
- ✅ No gas fee costs
- ✅ Better security model

## Troubleshooting

### "Please connect your wallet first"
- User needs to authenticate via Privy
- Call `login()` from `usePrivy()` hook

### "Insufficient funds for gas"
- User needs ETH on Base network
- Recommend bridging from Ethereum mainnet

### Transaction rejected
- User cancelled the transaction in their wallet
- Ask user to try again

## Support

For issues or questions:
- Check the example in `components/ClankerTokenModal.tsx`
- Review the hook implementation in `hooks/useTokenDeployment.ts`
- See the save endpoint in `app/api/save-deployment/route.ts`
