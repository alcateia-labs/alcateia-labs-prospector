import { describe, expect, it } from 'vitest';
import { evaluatePlaceCandidate } from './leadScorer.js';
import type { PlaceCandidate } from '../entities/types.js';

const basePlace: PlaceCandidate = {
  placeId: 'place_odonto_max',
  businessName: 'Odonto Max',
  formattedAddress: 'Rua XV de Novembro, 100 - Curitiba, PR',
  phoneRaw: '(41) 99876-5432',
  websiteUrl: null,
  rating: 3.8,
  reviewCount: 48,
  mapsUrl: 'https://maps.google.com/?cid=123',
  businessStatus: 'OPERATIONAL',
};

describe('evaluatePlaceCandidate', () => {
  it('qualifies active business without website and assigns high lead score', () => {
    const result = evaluatePlaceCandidate(basePlace, { minReviews: 8, maxRating: null });

    expect(result.status).toBe('QUALIFIED');
    expect(result.digitalPresence).toBe('NO_WEBSITE');
    expect(result.phoneE164).toBe('+5541998765432');
    expect(result.leadScore).toBeGreaterThanOrEqual(85);
  });

  it('qualifies active business using only Instagram/Linktree as website', () => {
    const result = evaluatePlaceCandidate(
      { ...basePlace, websiteUrl: 'https://linktr.ee/odontomax' },
      { minReviews: 8, maxRating: null },
    );

    expect(result.status).toBe('QUALIFIED');
    expect(result.digitalPresence).toBe('SOCIAL_LINK_ONLY');
    expect(result.leadScore).toBeGreaterThanOrEqual(80);
  });

  it('disqualifies businesses that already own an HTTPS website, are closed, or lack valid phone', () => {
    expect(
      evaluatePlaceCandidate(
        { ...basePlace, websiteUrl: 'https://odontomax.com.br' },
        { minReviews: 8, maxRating: null },
      ).status,
    ).toBe('DISQUALIFIED');

    expect(
      evaluatePlaceCandidate(
        { ...basePlace, businessStatus: 'CLOSED_PERMANENTLY' },
        { minReviews: 8, maxRating: null },
      ).status,
    ).toBe('DISQUALIFIED');

    expect(
      evaluatePlaceCandidate(
        { ...basePlace, phoneRaw: null },
        { minReviews: 8, maxRating: null },
      ).status,
    ).toBe('DISQUALIFIED');

    expect(
      evaluatePlaceCandidate(
        { ...basePlace, reviewCount: 2 },
        { minReviews: 8, maxRating: null },
      ).status,
    ).toBe('DISQUALIFIED');
  });
});

