import { describe, expect, it } from 'vitest';
import {
  buildBrazilianPhoneLookupVariants,
  normalizeBrazilianPhone,
} from './phoneNormalizer.js';

describe('phoneNormalizer', () => {
  it('normalizes Brazilian mobile and landline formats to E.164', () => {
    expect(normalizeBrazilianPhone('(41) 99523-5132')).toBe('+5541995235132');
    expect(normalizeBrazilianPhone('+55 41 9523-5132')).toBe('+554195235132');
    expect(normalizeBrazilianPhone('041 3322-4455')).toBe('+554133224455');
    expect(normalizeBrazilianPhone('5511988776655@c.us')).toBe('+5511988776655');
  });

  it('rejects empty, 0800, 4004, invalid DDD, or malformed phone strings', () => {
    expect(normalizeBrazilianPhone(null)).toBeNull();
    expect(normalizeBrazilianPhone('')).toBeNull();
    expect(normalizeBrazilianPhone('0800 725 0001')).toBeNull();
    expect(normalizeBrazilianPhone('4004-0001')).toBeNull();
    expect(normalizeBrazilianPhone('(09) 99999-9999')).toBeNull();
    expect(normalizeBrazilianPhone('+1 415 555 2671')).toBeNull();
  });

  it('builds 8-digit and 9-digit lookup variants for Brazilian WhatsApp JIDs', () => {
    expect(buildBrazilianPhoneLookupVariants('554195235132@c.us')).toEqual([
      '+554195235132',
      '+5541995235132',
    ]);

    expect(buildBrazilianPhoneLookupVariants('+5541995235132')).toEqual([
      '+5541995235132',
      '+554195235132',
    ]);

    // Landline starting with 3 should not invent a 9th mobile digit
    expect(buildBrazilianPhoneLookupVariants('+554133224455')).toEqual(['+554133224455']);
  });
});

