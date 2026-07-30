/**
 * Creator attribution string for a token/agent.
 *
 * Prefers a verified social handle ("Created by @handle"); falls back to a
 * shortened address ("Created by 0x1234...abcd"); "Created by anon" when
 * neither is known. Never hardcodes a handle — callers pass the real resolved
 * value (e.g. an agent's creatorTwitterHandle) or nothing.
 */
export function shortenCreatorAddress(address: string): string {
  if (address.length <= 10) return address;
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export function creatorAttribution(input: {
  handle?: string | null;
  address?: string | null;
}): string {
  const handle = input.handle?.trim().replace(/^@+/, "");
  if (handle) return `Created by @${handle}`;

  const address = input.address?.trim();
  if (address) return `Created by ${shortenCreatorAddress(address)}`;

  return "Created by anon";
}
