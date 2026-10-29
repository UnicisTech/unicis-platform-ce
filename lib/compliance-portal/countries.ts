const EEA = [
  'austria',
  'belgium',
  'bulgaria',
  'croatia',
  'cyprus',
  'czech republic',
  'denmark',
  'estonia',
  'finland',
  'france',
  'germany',
  'greece',
  'hungary',
  'ireland',
  'italy',
  'latvia',
  'lithuania',
  'luxembourg',
  'malta',
  'netherlands',
  'poland',
  'portugal',
  'romania',
  'slovakia',
  'slovenia',
  'spain',
  'sweden',
  'iceland',
  'liechtenstein',
  'norway',
];

/** Countries with an EU adequacy decision (country-level; US DPF is per company). */
const ADEQUATE = [
  'andorra',
  'argentina',
  'canada',
  'faroe islands',
  'guernsey',
  'israel',
  'isle of man',
  'japan',
  'jersey',
  'new zealand',
  'south korea',
  'switzerland',
  'united kingdom',
  'uruguay',
];

const norm = (country: string) => country.trim().toLowerCase();

export const isEeaCountry = (country: string) => EEA.includes(norm(country));
export const hasAdequacyDecision = (country: string) =>
  ADEQUATE.includes(norm(country));

/** True when the country is neither in the EEA nor covered by an adequacy decision. */
export const isOutsideEeaOrAdequate = (country: string) =>
  !isEeaCountry(country) && !hasAdequacyDecision(country);
