# ClankerV4 SDK

A TypeScript SDK for deploying and managing tokens via the Clanker V4 contracts. Provides the same interface as the original `clanker-sdk` for easy migration.

## Installation

The SDK is included in this repository. To use it in another project:

```bash
# Install viem (required dependency)
npm install viem

# Copy the SDK folder or import from this repo
```

## Quick Start

```typescript
import { ClankerV4 } from "./scripts/sdk";
import { createWalletClient, createPublicClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";

// Setup clients
const account = privateKeyToAccount("0x...");
const publicClient = createPublicClient({ chain: base, transport: http() });
const walletClient = createWalletClient({ account, chain: base, transport: http() });

// Initialize SDK
const clanker = new ClankerV4({ publicClient, wallet: walletClient });

// Deploy a token
const { txHash, waitForTransaction } = await clanker.deploy({
  name: "My Token",
  symbol: "MTK",
  tokenAdmin: account.address,
  image: "https://example.com/image.png",
});

const { address } = await waitForTransaction();
console.log("Token deployed at:", address);
```

## API Reference

### Constructor

```typescript
const clanker = new ClankerV4({
  publicClient: PublicClient,  // viem public client
  wallet: WalletClient,        // viem wallet client
  addresses?: Partial<typeof ADDRESSES>,  // optional custom addresses
  chainId?: number,            // optional chain ID (defaults to Base: 8453)
});
```

### Deploy Token

Deploy a new token with full configuration options:

```typescript
const result = await clanker.deploy({
  // Required
  name: "Token Name",
  symbol: "TKN",
  tokenAdmin: "0x...",
  
  // Optional: Image URL
  image: "https://example.com/image.png",
  
  // Optional: Metadata
  metadata: {
    description: "Token description",
    socialMediaUrls: [
      { platform: "twitter", url: "https://twitter.com/..." },
      { platform: "website", url: "https://..." },
    ],
  },
  
  // Optional: Fee configuration (defaults to dynamic)
  // Clanker recommended: https://clanker.gitbook.io/clanker-documentation/references/core-contracts/v4/clankerhook/clankerhookdynamicfee
  fees: {
    type: "dynamic",
    baseFee: 10000,                   // 1% minimum (like MINI token)
    maxFee: 30000,                    // 3% maximum (like MINI token)
    referenceTickFilterPeriod: 30,   // 30 seconds (Clanker recommended)
    resetPeriod: 120,                // 2 minutes (Clanker recommended)
    resetTickFilter: 200,            // 2% price movement
    feeControlNumerator: 500000000,  // 500M (Clanker recommended)
    decayFilterBps: 7500,            // 75% decay (Clanker recommended)
  },
  
  // Optional: Pool configuration with Clanker's official "Project" liquidity staircase
  // From: https://github.com/clanker-devco/clanker-sdk/blob/main/src/constants.ts
  pool: {
    pairedToken: "0x...", // defaults to WETH
    tickIfToken0IsClanker: -230400, // Clanker SDK default: ~$27K market cap
    positions: [
      { tickLower: -230400, tickUpper: -214000, positionBps: 1000 }, // 10% initial (~$27K-$130K)
      { tickLower: -214000, tickUpper: -155000, positionBps: 5000 }, // 50% early pump (~$130K-$50M)
      { tickLower: -202000, tickUpper: -155000, positionBps: 1500 }, // 15% mid pump (~$450K-$50M)
      { tickLower: -155000, tickUpper: -120000, positionBps: 2000 }, // 20% appreciation (~$50M-$1.5B)
      { tickLower: -141000, tickUpper: -120000, positionBps: 500 },  // 5% moon (~$200M-$1.5B)
    ],
  },
  
  // Optional: Reward recipients
  rewards: {
    recipients: [
      { recipient: "0x...", admin: "0x...", bps: 4000 },
      { recipient: "0x...", admin: "0x...", bps: 6000 },
    ],
  },
  
  // Optional: Vault/lockup
  vault: {
    percentage: 10,      // 10% of supply
    lockupDays: 30,      // 30 day lockup
    vestingDays: 60,     // 60 day vesting after lockup
  },
  
  // Optional: Dev buy
  devBuy: {
    ethAmount: 0.01,     // ETH to spend
    recipient: "0x...",  // defaults to tokenAdmin
  },
  
  // Optional: MEV protection
  mevProtection: "timeDelay", // "none" | "blockDelay" | "timeDelay" | "sniperAuctionV0" | "sniperAuctionV2"
  
  // Optional: Context for tracking
  context: {
    interface: "MyApp",
    platform: "web",
    id: "user-123",
  },
});

if (result.error) {
  console.error("Error:", result.error);
} else {
  console.log("Tx:", result.txHash);
  const { address } = await result.waitForTransaction();
  console.log("Token address:", address);
}
```

### List Tokens

List all tokens deployed via the factory:

```typescript
const tokens = await clanker.listTokens({
  fromBlock: 41524109n,  // optional
  toBlock: undefined,     // optional, defaults to latest
});

for (const token of tokens) {
  console.log(token.tokenName, token.tokenSymbol, token.tokenAddress);
}
```

### Get Token Details

Get detailed information about a specific token:

```typescript
const details = await clanker.getTokenDetails("0x...");

console.log({
  name: details.name,
  symbol: details.symbol,
  admin: details.admin,
  originalAdmin: details.originalAdmin,
  image: details.image,
  metadata: details.metadata,
  context: details.context,
  isVerified: details.isVerified,
  totalSupply: details.totalSupply,
  decimals: details.decimals,
  deploymentInfo: details.deploymentInfo,
});
```

### Fee Management

```typescript
// Get fee balance
const balance = await clanker.getFeeBalance(ownerAddress, tokenAddress);

// Claim fees
const txHash = await clanker.claimFees(ownerAddress, tokenAddress);
```

### Vault Management

```typescript
// Get vault allocation
const allocation = await clanker.getVaultAllocation(tokenAddress);

// Get claimable amount
const claimable = await clanker.getVaultClaimableAmount(tokenAddress);

// Claim vested tokens
const txHash = await clanker.claimVault(tokenAddress);
```

### Token Admin Functions

```typescript
// Update token image (must be admin)
await clanker.updateTokenImage(tokenAddress, "https://new-image.png");

// Update metadata (must be admin)
await clanker.updateTokenMetadata(tokenAddress, '{"description":"New desc"}');

// Transfer admin (must be current admin)
await clanker.transferTokenAdmin(tokenAddress, newAdminAddress);

// Verify token (must be original admin, one-time)
await clanker.verifyToken(tokenAddress);
```

### Utility Functions

```typescript
// Check if factory is operational
const isEnabled = await clanker.isFactoryEnabled();

// Format token amounts
import { formatTokenAmount, parseTokenAmount } from "./scripts/sdk";
const formatted = formatTokenAmount(1000000000000000000n); // "1.0"
const parsed = parseTokenAmount("1.0"); // 1000000000000000000n

// Build social media URLs array
import { buildSocialMediaUrls } from "./scripts/sdk";
const urls = buildSocialMediaUrls({
  twitter: "https://twitter.com/...",
  website: "https://...",
  telegram: "https://t.me/...",
});
```

## Migration from Old SDK

The new SDK is designed to be a drop-in replacement:

```typescript
// OLD SDK
import { Clanker } from "clanker-sdk/v4";
const clanker = new Clanker({ publicClient, wallet });

// NEW SDK
import { ClankerV4 } from "./scripts/sdk";
const clanker = new ClankerV4({ publicClient, wallet });

// Deploy calls are identical!
await clanker.deploy({
  name: "Token",
  symbol: "TKN",
  tokenAdmin: address,
  fees: { type: "dynamic", ... },
  pool: { ... },
  rewards: { recipients: [...] },
  devBuy: { ethAmount: 0.01 },
  vault: { percentage: 10, lockupDays: 7 },
});
```

## Contract Addresses (Base Mainnet)

| Contract | Address |
|----------|---------|
| Factory | `0x1525fE6d64235e2E27396748eccDF9BA4b0512aB` |
| FeeLocker | `0x737Ab4Af4f4d2FC4a52D1399f70a33E390499f8E` |
| HookStaticFee | `0x73E74c090446ad7c9745EBa3c26F3E1a9680E8CC` |
| HookDynamicFee | `0xab29E4cb49980a6aC152515bb69470e0dEDC68cC` |
| HookStaticFeeV2 | `0x1f6C7744a0B0393db8E96D3aaA023146828028cC` |
| HookDynamicFeeV2 | `0x7deBE6943ACEFE85c4EE81Aadd736466e07528cC` |
| LpLockerMultiple | `0x3Fa6e767B48e0f24aF3753F432669C1ac2bd7437` |
| Vault | `0xAc94FBBd8FE7Ca4ce453d8B589aC4f2A367c6105` |
| DevBuy | `0xb189aF8AC989107c2F7B72aAC0C8F6a1F0f25F05` |
| MevTimeDelay | `0x72D44705AcAD6E449d55A00b0653948CCD0d721B` |
| MevBlockDelay | `0x95a533Ff8D88885D845380830133f7d83441994d` |
| SniperAuctionV2 | `0x65186f1c2a6AddE9f8BeC91D89D54DBfeD4Ba7a4` |

## Examples

See the `examples/` folder for complete examples:

- `deploy-token.ts` - Token deployment examples
- `list-tokens.ts` - Listing and querying tokens
- `api-endpoint.ts` - API endpoint implementation

Run examples:

```bash
npm run sdk:deploy-example
npm run sdk:list-tokens
```

## License

MIT
