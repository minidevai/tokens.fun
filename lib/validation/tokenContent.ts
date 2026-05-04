import { RESERVED_TICKERS } from "./reservedTickers";
import {
  TRADEMARK_NAME_TERMS,
  TRADEMARK_TICKER_TERMS,
  PROFANITY_TERMS,
  FINANCIAL_RETURN_PHRASES,
  IMPERSONATION_PHRASES,
  IMPERSONATION_TRIGGER_WORDS,
} from "./trademarkBlocklist";

export interface ContentValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateTokenContent(params: {
  name: string;
  symbol: string;
  description?: string;
}): ContentValidationResult {
  const errors: string[] = [];
  const sym = params.symbol.trim().toUpperCase();

  // ── Symbol checks ────────────────────────────────────────────────────────
  if (!sym) {
    errors.push("Token symbol is required");
  } else if (!/^[A-Z]{3,6}$/.test(sym)) {
    errors.push("Token symbol must be 3–6 uppercase letters");
  } else if (RESERVED_TICKERS.has(sym)) {
    errors.push(`$${sym} is a reserved ticker`);
  } else if (TRADEMARK_TICKER_TERMS.includes(sym)) {
    errors.push(`$${sym} is a trademark-adjacent ticker`);
  }

  // ── Name checks ──────────────────────────────────────────────────────────
  const nm = params.name.trim();
  if (!nm) {
    errors.push("Token name is required");
  } else {
    if (nm.length < 2 || nm.length > 40) {
      errors.push("Token name must be 2–40 characters");
    }
    if (/https?:\/\//i.test(nm)) {
      errors.push("Token name must not contain a URL");
    }
    if (/0x[a-fA-F0-9]{40}/.test(nm)) {
      errors.push("Token name must not contain a contract address");
    }

    const nmLower = nm.toLowerCase();
    const trademarkedName = TRADEMARK_NAME_TERMS.find((t) => nmLower.includes(t));
    if (trademarkedName) {
      errors.push(`Token name contains a trademarked term ("${trademarkedName}")`);
    }

    const profaneWord = PROFANITY_TERMS.find((t) => nmLower.includes(t));
    if (profaneWord) {
      errors.push("Token name contains disallowed language");
    }

    const hasTrademark = TRADEMARK_NAME_TERMS.some((t) => nmLower.includes(t));
    const hasTrigger = IMPERSONATION_TRIGGER_WORDS.some((t) => nmLower.includes(t));
    if (hasTrademark && hasTrigger) {
      errors.push("Token name contains an impersonation signal");
    }
  }

  // ── Description checks ───────────────────────────────────────────────────
  const desc = (params.description ?? "").trim();
  if (desc) {
    const descLower = desc.toLowerCase();

    const financialPhrase = FINANCIAL_RETURN_PHRASES.find((p) => descLower.includes(p));
    if (financialPhrase) {
      errors.push(`Description contains disallowed financial language ("${financialPhrase}")`);
    }

    const impersonationPhrase = IMPERSONATION_PHRASES.find((p) => descLower.includes(p));
    if (impersonationPhrase) {
      errors.push(`Description contains impersonation language ("${impersonationPhrase}")`);
    }
  }

  return { valid: errors.length === 0, errors };
}
