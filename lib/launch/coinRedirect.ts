/**
 * Post-launch redirect target builder.
 *
 * The create flow redirects to the new coin's page after a successful launch
 * via a full-page navigation. This centralizes (and validates) that URL so we
 * can never send the user to `/coin/undefined` or `/coin/` if the address is
 * ever missing/malformed — a full-page nav to a bad URL just dead-ends on a
 * not-found page with no way back to the freshly-minted coin.
 */

const EVM_ADDRESS = /^0x[0-9a-fA-F]{40}$/;

export function coinPageUrl(origin: string, tokenAddress: string): string {
  if (!EVM_ADDRESS.test(tokenAddress)) {
    throw new Error(`coinPageUrl: invalid token address ${JSON.stringify(tokenAddress)}`);
  }
  return `${origin.replace(/\/+$/, "")}/coin/${tokenAddress}`;
}
