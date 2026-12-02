export type DigitalPresence =
  | 'NO_WEBSITE'
  | 'SOCIAL_LINK_ONLY'
  | 'INSECURE_HTTP'
  | 'HAS_WEBSITE';

export type LeadStatus =
  | 'QUALIFIED'
  | 'DISQUALIFIED'
  | 'INVALID_NUMBER'
  | 'CONTACTED'
  | 'REPLIED'
  | 'OPTED_OUT'
  | 'CONVERTED';

export interface SearchTarget {
  id: string;
  niche: string;
  city: string;
  state: string;
  minReviews: number;
  maxRating: number | null;
  isActive: boolean;
  nextPageToken: string | null;
  lastSearchedAt: Date | null;
}

export interface PlaceCandidate {
  placeId: string;
  businessName: string;
  formattedAddress: string | null;
  phoneRaw: string | null;
  websiteUrl: string | null;
  rating: number | null;
  reviewCount: number;
  mapsUrl: string | null;
  businessStatus: 'OPERATIONAL' | 'CLOSED_TEMPORARILY' | 'CLOSED_PERMANENTLY' | string;
}

export interface Lead {
  id: string;
  placeId: string;
  businessName: string;
  niche: string;
  city: string;
  state: string;
  formattedAddress: string | null;
  phoneRaw: string | null;
  phoneE164: string | null;
  hasWhatsapp: boolean | null;
  rating: number | null;
  reviewCount: number;
  websiteUrl: string | null;
  digitalPresence: DigitalPresence;
  leadScore: number;
  mapsUrl: string | null;
  status: LeadStatus;
  contactedByPhone: string | null;
  firstMessageText: string | null;
  contactedAt: Date | null;
  repliedAt: Date | null;
  firstReplyText: string | null;
  searchTargetId: string | null;
}

export interface NewLeadRecord {
  placeId: string;
  businessName: string;
  niche: string;
  city: string;
  state: string;
  formattedAddress: string | null;
  phoneRaw: string | null;
  phoneE164: string | null;
  rating: number | null;
  reviewCount: number;
  websiteUrl: string | null;
  digitalPresence: DigitalPresence;
  leadScore: number;
  mapsUrl: string | null;
  status: LeadStatus;
  searchTargetId: string;
}

export interface SenderProfile {
  id: string;
  phoneE164: string;
  label: string;
  wahaSession: string;
  warmupStartedAt: string; // YYYY-MM-DD
  dailyCapOverride: number | null;
  sentTodayCount: number;
  sentTodayDate: string; // YYYY-MM-DD
  nextAllowedSendAt: Date | null;
  isActive: boolean;
}

