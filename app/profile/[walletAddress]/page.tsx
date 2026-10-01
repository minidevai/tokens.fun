import NavBar from "@/components/layout/NavBar";
import Footer from "@/components/layout/Footer";
import Card from "@/components/home/Card";
import { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { IoArrowBack } from "react-icons/io5";
import { db } from "@/db";
import { deployedTokens, tokenApps, users } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import { getSocialProfileByIds, pickCreatorAvatar } from "@/lib/social-profile";
import { resolveDisplayRevenueUsd } from "@/lib/server/token-read-model";
import type { CardData } from "@/types/card";
import BuilderBio from "@/components/profile/BuilderBio";

// 15 min ISR: lets the Neon compute scale to zero between visits (was 60s, which kept it awake under any traffic).
export const revalidate = 900;

/**
 * /profile/[walletAddress] — public builder profile.
 *
 * Shows every app built/deployed by the wallet address. Keyed by wallet so
 * links are stable regardless of whether the creator has connected socials.
 *
 * Different from /profile (no param), which is lamak's signed-in profile
 * UI with social-linking affordances. This is the public version: anyone
 * can visit, no Privy required, no social-linking modal.
 *
 * The list is built by:
 *   1. Looking up the `users` row for this wallet.
 *   2. Pulling every `deployed_tokens` row where `user_id` matches.
 *   3. For each token, pulling its `token_apps` rows (or falling back to
 *      a synthetic app from the token's legacy fields if no rows exist).
 *   4. Fanning out into one Card per app, linking to /app/[appId].
 */

type ParamsPromise = Promise<{ walletAddress: string }>;
type Props = { params: ParamsPromise };

const formatMoney = (n: number) => {
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}m`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(2)}k`;
  if (n > 0) return `$${n.toFixed(2)}`;
  return "$0";
};

function shortAddr(addr: string) {
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { walletAddress } = await params;
  return {
    title: `Builder ${shortAddr(walletAddress)} | Tokens`,
    description: `Agents and tokens built by ${shortAddr(walletAddress)} on tokens.fun`,
  };
}

async function fetchBuilder(walletAddressLower: string) {
  // 1. Resolve the user record for this wallet (may be missing if the
  //    wallet has never created on tokens.fun).
  const [userRow] = await db
    .select()
    .from(users)
    .where(sql`lower(${users.walletAddress}) = ${walletAddressLower}`)
    .limit(1);

  // 2. Find every deployed_token authored by this wallet. We key on the
  //    user row if present, falling back to tokenAdmin/originalAdmin match
  //    so tokens deployed via API (where the user row might be different)
  //    still attribute correctly.
  const tokens = await db
    .select()
    .from(deployedTokens)
    .where(
      sql`
        ${userRow ? sql`${deployedTokens.userId} = ${userRow.id} OR ` : sql``}
        lower(${deployedTokens.tokenAdmin}) = ${walletAddressLower} OR
        lower(${deployedTokens.originalAdmin}) = ${walletAddressLower}
      `,
    )
    .orderBy(sql`${deployedTokens.createdAt} DESC`);

  if (tokens.length === 0) {
    return { userRow: userRow ?? null, tokens: [], apps: [] };
  }

  // 3. Pull all token_apps rows for these tokens in one query.
  const tokenAddressesLower = tokens.map((t) => t.tokenAddress.toLowerCase());
  const appsByTokenLower = new Map<
    string,
    Array<typeof tokenApps.$inferSelect>
  >();
  try {
    const appRows = await db
      .select()
      .from(tokenApps)
      .where(
        sql`lower(${tokenApps.tokenAddress}) = ANY(ARRAY[${sql.join(
          tokenAddressesLower.map((a) => sql`${a}`),
          sql`,`,
        )}]::text[])`,
      )
      .orderBy(
        sql`${tokenApps.isPrimary} DESC`,
        sql`${tokenApps.sortOrder} ASC`,
      );
    for (const a of appRows) {
      const key = a.tokenAddress.toLowerCase();
      const list = appsByTokenLower.get(key) ?? [];
      list.push(a);
      appsByTokenLower.set(key, list);
    }
  } catch (err) {
    console.warn("[builder profile] token_apps query failed:", err);
  }

  return { userRow: userRow ?? null, tokens, appsByTokenLower };
}

export default async function BuilderProfilePage({ params }: Props) {
  const { walletAddress } = await params;
  if (!/^0x[0-9a-fA-F]{40}$/.test(walletAddress)) {
    notFound();
  }
  const walletLower = walletAddress.toLowerCase();
  const { userRow, tokens, appsByTokenLower } = await fetchBuilder(walletLower);

  // Enrich with socials + build one Card per app (matching the Featured
  // fan-out pattern so the same visual component can be reused).
  const cardNests: CardData[][] = await Promise.all(
    tokens.map(async (token) => {
      // social + MINI-aware revenue fetched in parallel. Using
      // resolveDisplayRevenueUsd so MINI apps on builder profile pages
      // show the platform total instead of $0 — matches the homepage
      // Featured and coin page behavior.
      const [social, revenue] = await Promise.all([
        getSocialProfileByIds({
          farcasterFid: token.creatorFarcasterFid,
          farcasterUsername: token.creatorFarcasterUsername,
          twitterSubject: token.creatorTwitterUserId,
          twitterHandle: token.creatorTwitterHandle,
        }),
        resolveDisplayRevenueUsd(token),
      ]);
      const mcap = parseFloat(token.cachedMarketCap || "0");
      const vol = parseFloat(token.cachedVolume24h || "0");
      const change = parseFloat(token.cachedPriceChange24h || "0");
      const creatorAvatar = pickCreatorAvatar(userRow?.avatarUrl, social);
      const displayHandle =
        token.creatorFarcasterUsername ||
        token.creatorTwitterHandle ||
        userRow?.displayName ||
        "";

      const shared = {
        position: 0,
        symbol: token.symbol || "TOKEN",
        tokenAddress: token.tokenAddress,
        chainId: token.chainId, // drives the per-chain badge on the profile card
        poolAddress: token.poolId || undefined,
        authorHandle: displayHandle,
        authorAvatar: creatorAvatar,
        stats: [
          { id: "mktcap", label: "Market Cap", value: formatMoney(mcap) },
          { id: "24h", label: "Volume", value: formatMoney(vol) },
          {
            id: "24h△",
            label: "24h Change",
            value: `${change > 0 ? "+" : ""}${change.toFixed(2)}%`,
          },
          {
            id: "revenue",
            label: "Fees",
            value: revenue > 0 ? formatMoney(revenue) : "$0",
          },
        ],
        creatorFarcasterUsername: token.creatorFarcasterUsername || undefined,
        creatorTwitterHandle: token.creatorTwitterHandle || undefined,
        creatorAvatar,
        farcasterAvatarUrl: creatorAvatar,
        twitterAvatarUrl: creatorAvatar,
        builderHref: `/profile/${walletAddress}`,
      };

      const apps =
        appsByTokenLower?.get(token.tokenAddress.toLowerCase()) ?? [];

      if (apps.length === 0) {
        return [
          {
            ...shared,
            id: token.tokenAddress,
            appName: token.name || "Unknown Token",
            tokenImage: token.imageUrl || undefined,
            description: token.description || "Deployed with Minidev",
          } satisfies CardData,
        ];
      }

      return apps.map<CardData>((app) => ({
        ...shared,
        id: app.id,
        appName: app.name,
        tokenImage: app.imageUrl || token.imageUrl || undefined,
        // Show the backing token's own image inside the ticker pill so
        // multi-app cards don't use the app image for both slots.
        linkedTokenImage: token.imageUrl || undefined,
        description:
          app.description || token.description || "Deployed with Minidev",
        href: `/app/${app.id}`,
      }));
    }),
  );
  const cards = cardNests.flat();

  // Resolve the builder's own avatar + display handle for the header. Use
  // the first token's creator socials as a proxy if userRow has none.
  const firstToken = tokens[0];
  const headerSocial = firstToken
    ? await getSocialProfileByIds({
        farcasterFid: firstToken.creatorFarcasterFid,
        farcasterUsername: firstToken.creatorFarcasterUsername,
        twitterSubject: firstToken.creatorTwitterUserId,
        twitterHandle: firstToken.creatorTwitterHandle,
      })
    : null;
  const headerAvatar = pickCreatorAvatar(userRow?.avatarUrl, headerSocial);
  const headerHandle =
    firstToken?.creatorFarcasterUsername ||
    firstToken?.creatorTwitterHandle ||
    userRow?.displayName ||
    shortAddr(walletAddress);

  return (
    <div className="min-h-screen w-full">
      <NavBar />
      <main className="w-full flex flex-col items-center pb-24">
        <div className="w-full max-w-7xl px-4 lg:px-6 pt-4">
          <Link href="/">
            <button className="font-normal text-foreground bg-background border border-border rounded-full w-[6rem] md:w-[7rem] h-[6vh] inline-flex items-center justify-center gap-1 pr-1 leading-none hover:border-border-hover">
              <IoArrowBack /> Back
            </button>
          </Link>
        </div>

        <section className="w-full max-w-7xl px-4 lg:px-6 pt-8 pb-10">
          <div className="flex items-center gap-4">
            <div className="relative w-[84px] h-[84px] shrink-0 rounded-full overflow-hidden bg-gradient-to-br from-gray-100 to-gray-200 border border-border">
              {headerAvatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={headerAvatar}
                  alt={headerHandle}
                  className="w-full h-full object-cover"
                />
              ) : null}
            </div>
            <div className="min-w-0">
              <h1 className="text-3xl md:text-4xl font-bold font-title text-foreground truncate">
                {headerHandle}
              </h1>
              <p className="text-sm text-muted-foreground mt-1 font-mono">
                {shortAddr(walletAddress)}
              </p>
              <p className="text-sm text-muted-foreground mt-1">
                {cards.length === 0
                  ? "No agents yet"
                  : `${cards.length} agent${cards.length === 1 ? "" : "s"} across ${tokens.length} token${tokens.length === 1 ? "" : "s"}`}
              </p>
              {/* Builder's own vision / bio. Reads the current stored value
                  server-side for SEO + fast paint; the owner-only edit
                  affordance is hydrated client-side via Privy. */}
              <BuilderBio
                walletAddress={walletAddress}
                initialBio={userRow?.bio ?? null}
              />
            </div>
          </div>
        </section>

        {cards.length > 0 ? (
          <section className="w-full max-w-7xl px-4 lg:px-6">
            <h2 className="text-xl md:text-2xl font-bold font-title text-foreground mb-6">
              Agents
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {cards.map((card) => (
                <div key={card.id} data-card>
                  <Card data={card} />
                </div>
              ))}
            </div>
          </section>
        ) : (
          <section className="w-full max-w-7xl px-4 lg:px-6 text-center py-16 text-muted-foreground text-sm">
            This builder hasn't published any agents yet.
          </section>
        )}
      </main>
      <Footer />
    </div>
  );
}
