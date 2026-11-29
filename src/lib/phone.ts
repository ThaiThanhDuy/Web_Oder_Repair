const SEPARATORS = /[\s.()-]/g;
// Without "+", the country code is only trusted on an 11-digit number.
const BARE_COUNTRY_CODE = /^84\d{9}$/;
// Mobile (9 digits) or landline (10 digits), without the leading 0.
const NATIONAL_NUMBER = /^(?:[35789]\d{8}|2\d{9})$/;

function nationalPart(compact: string): string | null {
  if (compact.startsWith("+84")) return compact.slice(3);
  if (compact.startsWith("0")) return compact.slice(1);
  if (BARE_COUNTRY_CODE.test(compact)) return compact.slice(2);
  return null;
}

/** Vietnamese phone number in E.164 form ("+84…"), or null if not valid. */
export function normalizeVnPhone(input: string): string | null {
  const national = nationalPart(input.replace(SEPARATORS, ""));
  return national !== null && NATIONAL_NUMBER.test(national)
    ? `+84${national}`
    : null;
}
