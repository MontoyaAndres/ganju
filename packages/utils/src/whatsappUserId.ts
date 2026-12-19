// A customer with a WhatsApp username can hide their number. Meta then names
// them by a user id scoped to the business, a country code and a period
// followed by the id (`CO.13491208655302741918`), where a number would be.

const CALLING_CODES =
  'AR54 BO591 BR55 CL56 CO57 CR506 CU53 DO1809 EC593 SV503 GT502 HN504 MX52 ' +
  'NI505 PA507 PY595 PE51 PR1787 UY598 VE58 ES34 US1 CA1 GB44 DE49 FR33 IT39 ' +
  'PT351 NL31 BE32 CH41 AT43 SE46 NO47 DK45 FI358 IE353 PL48 RO40 GR30 CZ420 ' +
  'HU36 RU7 UA380 TR90 IL972 SA966 AE971 QA974 KW965 BH973 OM968 JO962 LB961 ' +
  'YE967 EG20 MA212 DZ213 TN216 NG234 GH233 KE254 ZA27 ET251 TZ255 UG256 ' +
  'SN221 CI225 CM237 AO244 MZ258 CV238 GW245 GQ240 IN91 PK92 BD880 LK94 ' +
  'NP977 ID62 MY60 SG65 TH66 VN84 PH63 CN86 HK852 TW886 JP81 KR82 AU61 NZ64 ' +
  'HT509 JM1876 TT1868 BS1242 BB1246 BZ501 GY592 SR597 IQ964 IR98 KZ7 LY218 ' +
  'SD249 RW250 ZM260 ZW263 BJ229 BF226 ML223 NE227 TG228 CD243 CG242 GA241 ' +
  'MG261 BG359 HR385 RS381 SK421 SI386 LT370 LV371 EE372 BY375 MD373 GE995 ' +
  'AM374 AZ994 UZ998 AF93 MM95 KH855 LA856 MN976 SY963 PS970 LU352 IS354 ' +
  'MT356 CY357 AL355 MK389 BA387 ME382';

const CALLING_CODE_BY_COUNTRY = new Map(
  CALLING_CODES.split(' ').map(entry => [entry.slice(0, 2), entry.slice(2)])
);

export const isWhatsappUserId = (id: string): boolean =>
  /^[A-Z]{2}\.[A-Za-z0-9.]+$/.test(id);

/**
 * The digits a WhatsApp id starts with, country code first: a number's own,
 * or the calling code of a user id's country ('' when it isn't known).
 */
export const whatsappLeadingDigits = (id: string): string =>
  isWhatsappUserId(id)
    ? (CALLING_CODE_BY_COUNTRY.get(id.slice(0, 2)) ?? '')
    : id.replace(/\D/g, '');
