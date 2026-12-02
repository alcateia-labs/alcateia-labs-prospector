import type {
  DigitalPresence,
  LeadStatus,
  PlaceCandidate,
  SearchTarget,
} from '../entities/types.js';
import { normalizeBrazilianPhone } from './phoneNormalizer.js';
import { classifyWebsitePresence } from './websiteClassifier.js';

export interface EvaluatedLeadCandidate {
  phoneE164: string | null;
  digitalPresence: DigitalPresence;
  leadScore: number;
  status: Extract<LeadStatus, 'QUALIFIED' | 'DISQUALIFIED'>;
}

export function evaluatePlaceCandidate(
  candidate: PlaceCandidate,
  target: Pick<SearchTarget, 'minReviews' | 'maxRating'>,
): EvaluatedLeadCandidate {
  const phoneE164 = normalizeBrazilianPhone(candidate.phoneRaw);
  const digitalPresence = classifyWebsitePresence(candidate.websiteUrl);

  const isOperational = candidate.businessStatus === 'OPERATIONAL';
  const meetsMinReviews = candidate.reviewCount >= target.minReviews;
  const meetsMaxRating =
    target.maxRating === null ||
    candidate.rating === null ||
    candidate.rating <= target.maxRating;
  const needsWebsiteUpgrade = digitalPresence !== 'HAS_WEBSITE';

  if (!isOperational || !phoneE164 || !meetsMinReviews || !meetsMaxRating || !needsWebsiteUpgrade) {
    return {
      phoneE164,
      digitalPresence,
      leadScore: 0,
      status: 'DISQUALIFIED',
    };
  }

  let score = 0;

  // 1. Digital Opportunity Weight (up to 45 pts)
  if (digitalPresence === 'NO_WEBSITE') {
    score += 45;
  } else if (digitalPresence === 'SOCIAL_LINK_ONLY') {
    score += 42;
  } else if (digitalPresence === 'INSECURE_HTTP') {
    score += 30;
  }

  // 2. Active Customer Volume / Review Count Weight (up to 35 pts)
  if (candidate.reviewCount >= 80) {
    score += 35;
  } else if (candidate.reviewCount >= 30) {
    score += 28;
  } else if (candidate.reviewCount >= 15) {
    score += 20;
  } else {
    score += 12;
  }

  // 3. Mobile Phone Likelihood (up to 10 pts) - 9-digit mobile almost always has WhatsApp
  const subscriberLength = phoneE164.slice(5).length;
  if (subscriberLength === 9) {
    score += 10;
  } else {
    score += 5;
  }

  // 4. Rating Sweet Spot (up to 10 pts) - active business that cares about reputation
  if (candidate.rating !== null) {
    if (candidate.rating >= 3.2 && candidate.rating <= 4.8) {
      score += 10;
    } else {
      score += 6;
    }
  }

  return {
    phoneE164,
    digitalPresence,
    leadScore: Math.min(100, score),
    status: 'QUALIFIED',
  };
}

