export type Stat = {
  id: string;
  label: string;
  value: string;
  subLabel?: string; 
};

export type CardData = {
  id: string;
  position: number;
  appName: string;
  symbol?: string; // Token symbol for trading
  tokenAddress?: string; // Token contract address for trading
  chainId?: number; // Chain the token lives on (8453 Base, 42161 Arbitrum)
  hookAddress?: string; // V4 pool hook — required to trade Arbitrum/Clanker tokens from a card
  poolAddress?: string; // V4 pool address/ID
  authorHandle: string;
  authorAvatar?: string;
  tokenImage?: string; // Token logo/image URL
  category?: string; // e.g. 'Crypto X AI', 'DeFi', 'Launchpad'
  description: string;
  stats: Stat[];
  totalEthRaised?: string;
  // Creator social fields
  creatorFarcasterUsername?: string;
  creatorTwitterHandle?: string;
  creatorAvatar?: string; // Primary avatar (Farcaster priority)
  farcasterAvatarUrl?: string; // Farcaster profile picture
  twitterAvatarUrl?: string; // Twitter/X profile picture
  // Optional deep-link override. When present, Card.navigate goes here
  // instead of /coin/${id}. Used by app-centric listings to route to
  // /app/[appId].
  href?: string;
  // Optional internal builder profile link. When present, the builder
  // avatar/handle on the card links here instead of external
  // Farcaster/Twitter URLs.
  builderHref?: string;
  // Optional linked-token image, used only in app-centric mode. The large
  // card icon (tokenImage) shows the APP's image; this small image shows
  // the LINKED TOKEN's own image (displayed inside the ticker pill) so
  // viewers can visually identify which coin an app is backed by. When
  // omitted, the pill falls back to tokenImage for legacy token-centric
  // rendering.
  linkedTokenImage?: string;
};

export const defaultCardData: CardData = {
  id: "degen-id-01",
  position: 0,
  appName: 'degen',
  authorHandle: '0xmaster22',
  authorAvatar: undefined,
  description:
    'Degen, an ERC-20 token launched in January 2024, has reshaped the Farcaster ecosystem by enabling Casters to reward others with DEGEN for posting quality content.',
  stats: [
    { id: 'mktcap', label: 'MCAP', value: '558.0k' },
    { id: '24h', label: '24h', value: '18.1k' },
    { id: '24h△', label: '24h△', value: '+15.26%' },
  ],
  totalEthRaised: '7 ETH'
};
