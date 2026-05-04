// Substring match against token name (case-insensitive)
export const TRADEMARK_NAME_TERMS: string[] = [
  "apple","nike","openai","anthropic","google","microsoft","amazon",
  "meta","tesla","twitter","facebook","instagram","tiktok","youtube",
  "netflix","spotify","coinbase","binance","opensea","uniswap",
  "chainlink","solana","ethereum","bitcoin","ripple","cardano",
  "samsung","sony","disney","nvidia","intel","oracle","salesforce",
  "paypal","stripe","robinhood","blackrock","vanguard","jpmorgan",
];

// Exact match against symbol (uppercase)
export const TRADEMARK_TICKER_TERMS: string[] = [
  "AAPL","GOOGL","GOOG","MSFT","AMZN","META","TSLA","NFLX",
  "NVDA","AMD","INTC","ORCL","IBM","UBER","LYFT","SNAP",
  "PYPL","JPM","BAC","GS","MS","WMT","DIS","SBUX",
];

// Substring match against token name (case-insensitive)
export const PROFANITY_TERMS: string[] = [
  // Add terms as needed — kept minimal to avoid false positives
];

// Substring match against description (case-insensitive)
export const FINANCIAL_RETURN_PHRASES: string[] = [
  "guaranteed return","guaranteed profit","safe investment",
  "risk-free","risk free","get rich","pump guaranteed",
  "moon guaranteed","100x guaranteed","no risk",
];

// Substring match against description (case-insensitive)
export const IMPERSONATION_PHRASES: string[] = [
  "official token of","approved by","partnership with",
  "endorsed by","affiliated with","sponsored by",
  "in partnership with","created by [brand]",
];

// Combined with any TRADEMARK_NAME_TERMS word in the name → impersonation signal
export const IMPERSONATION_TRIGGER_WORDS: string[] = [
  "official","real","verified","true","authentic","genuine","authorized",
];
