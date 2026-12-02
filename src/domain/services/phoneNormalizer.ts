/**
 * Normalizes Brazilian phone numbers into E.164 (+55DDNNNNNNNNN) and handles
 * WhatsApp ninth-digit variations (some Brazilian WhatsApp accounts created before
 * the 9th-digit migration omit the leading '9' in JIDs).
 */
export function normalizeBrazilianPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;

  const cleaned = raw.split('@')[0] ?? '';

  // Reject explicit invalid 2-digit area code starting with 0 inside parentheses, e.g. "(09) ..."
  if (/^\s*\(\s*0\d\s*\)/.test(cleaned)) {
    return null;
  }

  let digits = cleaned.replace(/\D/g, '');
  if (!digits) return null;

  // Reject toll-free / national corporate numbers (0800, 0300, 4003, 4004)
  if (/^(0800|0300|4003|4004)/.test(digits)) {
    return null;
  }

  // Strip leading carrier trunk zero:
  // - 12 digits: 0 + DD + 9-digit mobile (e.g. 041999998888)
  // - 11 digits: 0 + DD + 8-digit landline starting with 2..5 (e.g. 04133224455)
  if (digits.length === 12 && digits.startsWith('0')) {
    digits = digits.slice(1);
  } else if (digits.length === 11 && digits.startsWith('0') && /^[2-5]/.test(digits[3] ?? '')) {
    digits = digits.slice(1);
  }

  // Add Brazil country code 55 if missing
  if (digits.length === 10 || digits.length === 11) {
    digits = `55${digits}`;
  }

  if (!digits.startsWith('55')) {
    return null;
  }

  const national = digits.slice(2);
  if (national.length !== 10 && national.length !== 11) {
    return null;
  }

  const ddd = Number(national.slice(0, 2));
  if (Number.isNaN(ddd) || ddd < 11 || ddd > 99) {
    return null;
  }

  const subscriber = national.slice(2);
  // Reject invalid subscriber starting digits (0 or 1 are reserved in BR)
  const firstDigit = subscriber[0];
  if (!firstDigit || firstDigit === '0' || firstDigit === '1') {
    return null;
  }

  return `+${digits}`;
}

/**
 * Generates both 8-digit and 9-digit Brazilian mobile E.164 variants so incoming
 * WhatsApp webhook JIDs match stored leads regardless of legacy 9th-digit storage.
 */
export function buildBrazilianPhoneLookupVariants(rawOrJid: string): string[] {
  const normalized = normalizeBrazilianPhone(rawOrJid);
  if (!normalized) return [];

  const national = normalized.slice(3); // DDD + subscriber
  const ddd = national.slice(0, 2);
  const subscriber = national.slice(2);

  const variants = new Set<string>([normalized]);

  if (subscriber.length === 9 && subscriber.startsWith('9')) {
    variants.add(`+55${ddd}${subscriber.slice(1)}`);
  } else if (subscriber.length === 8 && /^[6-9]/.test(subscriber)) {
    variants.add(`+55${ddd}9${subscriber}`);
  }

  return Array.from(variants);
}
