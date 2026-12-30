// Meta's WhatsApp list rates in USD, per delivered message, from its rate
// card (the "USD list rates" download on Meta's pricing page). Used only to
// estimate what a broadcast will cost the owner's WhatsApp account: Meta
// bills it, Ganju never does. Rates change only on the 1st of a quarter;
// update this with each new card. Service equals utility on every market.

import { whatsappLeadingDigits } from './whatsappUserId';

type Rates = Record<string, [number, number]>;

// [marketing, utility (= service)]
const RATES: Rates = {
  Argentina: [0.0618, 0.026],
  Bangladesh: [0.0732, 0.0037],
  Brazil: [0.0625, 0.0068],
  Chile: [0.0889, 0.02],
  Colombia: [0.0125, 0.0008],
  Egypt: [0.0644, 0.0036],
  France: [0.0859, 0.03],
  Germany: [0.1365, 0.055],
  'Hong Kong': [0.0732, 0.026],
  Hungary: [0.086, 0.035],
  India: [0.0118, 0.0014],
  Indonesia: [0.0411, 0.025],
  Iraq: [0.0341, 0.0079],
  Israel: [0.0353, 0.0053],
  Italy: [0.0795, 0.03],
  Kazakhstan: [0.0604, 0.018],
  Kuwait: [0.0792, 0.044],
  Malaysia: [0.086, 0.014],
  Mexico: [0.0397, 0.0085],
  Morocco: [0.0414, 0.023],
  Netherlands: [0.1597, 0.05],
  Nepal: [0.0732, 0.0034],
  Nigeria: [0.0516, 0.0067],
  Oman: [0.0341, 0.0247],
  Pakistan: [0.0473, 0.015],
  Peru: [0.0703, 0.03],
  Poland: [0.0366, 0.0122],
  Qatar: [0.0341, 0.012],
  Romania: [0.086, 0.029],
  Russia: [0.0802, 0.04],
  'Saudi Arabia': [0.0576, 0.0107],
  Singapore: [0.0732, 0.016],
  'South Africa': [0.0379, 0.0095],
  Spain: [0.0707, 0.02],
  'Sri Lanka': [0.0732, 0.002],
  Turkey: [0.0109, 0.0009],
  Ukraine: [0.086, 0.0298],
  'United Arab Emirates': [0.0576, 0.0157],
  'United Kingdom': [0.0635, 0.022],
  'North America': [0.025, 0.0034],
  'Rest of Africa': [0.0225, 0.004],
  'Rest of Asia Pacific': [0.0842, 0.0113],
  'Rest of Central & Eastern Europe': [0.086, 0.0212],
  'Rest of Latin America': [0.074, 0.0113],
  'Rest of Middle East': [0.0392, 0.0091],
  'Rest of Western Europe': [0.0592, 0.0171],
  Other: [0.0604, 0.0077]
};

// Oldest first. A later card lists only the markets it changes.
const RATE_CARDS: { date: string; rates: Rates }[] = [
  { date: '2026-10-01', rates: RATES },
  {
    date: '2027-01-01',
    rates: {
      Colombia: [0.0125, 0.002],
      India: [0.009, 0.0012],
      Indonesia: [0.0327, 0.0199]
    }
  }
];

// Meta switches at midnight in the WhatsApp account's time zone, which Ganju
// doesn't know, so UTC decides.
const cardsInForce = (now: Date) => {
  const today = now.toISOString().slice(0, 10);
  return RATE_CARDS.filter(
    (card, index) => index === 0 || card.date <= today
  ).reverse();
};

/** The date of the rate card that applies now, as YYYY-MM-DD. */
export const whatsappRateCardDate = (now = new Date()): string =>
  cardsInForce(now)[0].date;

// Calling code (with area code where +1 or +7 is shared) to market.
const MARKETS: Record<string, string> = {
  '54': 'Argentina', '880': 'Bangladesh', '55': 'Brazil', '56': 'Chile',
  '57': 'Colombia', '20': 'Egypt', '33': 'France', '49': 'Germany',
  '852': 'Hong Kong', '36': 'Hungary', '91': 'India', '62': 'Indonesia',
  '972': 'Israel', '964': 'Iraq', '39': 'Italy', '965': 'Kuwait',
  '60': 'Malaysia', '52': 'Mexico', '212': 'Morocco', '977': 'Nepal',
  '31': 'Netherlands', '234': 'Nigeria', '968': 'Oman', '92': 'Pakistan',
  '51': 'Peru', '48': 'Poland', '974': 'Qatar', '40': 'Romania',
  '966': 'Saudi Arabia', '65': 'Singapore', '94': 'Sri Lanka',
  '27': 'South Africa', '34': 'Spain', '90': 'Turkey', '380': 'Ukraine',
  '971': 'United Arab Emirates', '44': 'United Kingdom',
  // +7: Kazakhstan's numbers start 76 or 77, the rest are Russia's.
  '76': 'Kazakhstan', '77': 'Kazakhstan', '7': 'Russia',
  // +1: North America, but for these Latin American area codes.
  '1809': 'Rest of Latin America', '1829': 'Rest of Latin America',
  '1849': 'Rest of Latin America', '1658': 'Rest of Latin America',
  '1876': 'Rest of Latin America', '1787': 'Rest of Latin America',
  '1939': 'Rest of Latin America', '1': 'North America',
  // Rest of Africa
  '213': 'Rest of Africa', '244': 'Rest of Africa', '229': 'Rest of Africa',
  '267': 'Rest of Africa', '226': 'Rest of Africa', '257': 'Rest of Africa',
  '237': 'Rest of Africa', '235': 'Rest of Africa', '242': 'Rest of Africa',
  '291': 'Rest of Africa', '251': 'Rest of Africa', '241': 'Rest of Africa',
  '220': 'Rest of Africa', '233': 'Rest of Africa', '245': 'Rest of Africa',
  '225': 'Rest of Africa', '254': 'Rest of Africa', '266': 'Rest of Africa',
  '231': 'Rest of Africa', '218': 'Rest of Africa', '261': 'Rest of Africa',
  '265': 'Rest of Africa', '223': 'Rest of Africa', '222': 'Rest of Africa',
  '258': 'Rest of Africa', '264': 'Rest of Africa', '227': 'Rest of Africa',
  '250': 'Rest of Africa', '221': 'Rest of Africa', '232': 'Rest of Africa',
  '252': 'Rest of Africa', '211': 'Rest of Africa', '249': 'Rest of Africa',
  '268': 'Rest of Africa', '255': 'Rest of Africa', '228': 'Rest of Africa',
  '216': 'Rest of Africa', '256': 'Rest of Africa', '260': 'Rest of Africa',
  '263': 'Rest of Africa',
  // Rest of Asia Pacific
  '93': 'Rest of Asia Pacific', '61': 'Rest of Asia Pacific',
  '855': 'Rest of Asia Pacific', '86': 'Rest of Asia Pacific',
  '81': 'Rest of Asia Pacific', '856': 'Rest of Asia Pacific',
  '976': 'Rest of Asia Pacific', '64': 'Rest of Asia Pacific',
  '675': 'Rest of Asia Pacific', '63': 'Rest of Asia Pacific',
  '886': 'Rest of Asia Pacific', '992': 'Rest of Asia Pacific',
  '66': 'Rest of Asia Pacific', '993': 'Rest of Asia Pacific',
  '998': 'Rest of Asia Pacific', '84': 'Rest of Asia Pacific',
  // Rest of Central & Eastern Europe
  '355': 'Rest of Central & Eastern Europe', '374': 'Rest of Central & Eastern Europe',
  '994': 'Rest of Central & Eastern Europe', '375': 'Rest of Central & Eastern Europe',
  '359': 'Rest of Central & Eastern Europe', '385': 'Rest of Central & Eastern Europe',
  '420': 'Rest of Central & Eastern Europe', '995': 'Rest of Central & Eastern Europe',
  '30': 'Rest of Central & Eastern Europe', '371': 'Rest of Central & Eastern Europe',
  '370': 'Rest of Central & Eastern Europe', '373': 'Rest of Central & Eastern Europe',
  '389': 'Rest of Central & Eastern Europe', '381': 'Rest of Central & Eastern Europe',
  '421': 'Rest of Central & Eastern Europe', '386': 'Rest of Central & Eastern Europe',
  // Rest of Western Europe
  '43': 'Rest of Western Europe', '32': 'Rest of Western Europe',
  '45': 'Rest of Western Europe', '358': 'Rest of Western Europe',
  '353': 'Rest of Western Europe', '47': 'Rest of Western Europe',
  '351': 'Rest of Western Europe', '46': 'Rest of Western Europe',
  '41': 'Rest of Western Europe',
  // Rest of Latin America
  '591': 'Rest of Latin America', '506': 'Rest of Latin America',
  '593': 'Rest of Latin America', '503': 'Rest of Latin America',
  '502': 'Rest of Latin America', '509': 'Rest of Latin America',
  '504': 'Rest of Latin America', '505': 'Rest of Latin America',
  '507': 'Rest of Latin America', '595': 'Rest of Latin America',
  '598': 'Rest of Latin America', '58': 'Rest of Latin America',
  // Rest of Middle East
  '973': 'Rest of Middle East', '962': 'Rest of Middle East',
  '961': 'Rest of Middle East', '967': 'Rest of Middle East'
};

/** The rate card's market for a WhatsApp id (digits, country code first). */
export const whatsappMarket = (waId: string): string => {
  const digits = whatsappLeadingDigits(waId);
  for (let length = 4; length >= 1; length--) {
    const market = MARKETS[digits.slice(0, length)];
    if (market) return market;
  }
  return 'Other';
};

/**
 * What Meta lists for one delivered message to this number, in USD: a
 * template at its category's rate, a normal message at the service rate
 * (before the number's 1,000 free service messages a month, which Ganju
 * can't see being used).
 */
export const whatsappMessageRate = (
  waId: string,
  kind: 'MARKETING' | 'UTILITY' | 'service',
  now = new Date()
): { market: string; usd: number } => {
  const market = whatsappMarket(waId);
  const [marketing, utility] =
    cardsInForce(now).find(card => card.rates[market])?.rates[market] ??
    RATES.Other;
  return { market, usd: kind === 'MARKETING' ? marketing : utility };
};
