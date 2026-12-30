/** The working title. This is the only place it is set; the web app reads it from /v1/meta. */
export const DISPLAY_NAME = 'Viertelstunde';

/** Sent with every response that carries bill data. */
export const DISCLOSURES = [
  'Meter readings are synthetic.',
  'Only selected grid operators are covered.',
  'Tax rules are simplified.',
  'No supplier has validated the results.',
  `${DISPLAY_NAME} is independent and not affiliated with any company named.`,
] as const;

export const MARKET_PRICE_CREDIT = 'Bundesnetzagentur | SMARD.de';
