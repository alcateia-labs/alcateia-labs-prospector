import { evaluatePlaceCandidate } from '../domain/services/leadScorer.js';
import { evaluateDispatchGate } from '../domain/services/warmupPolicy.js';
import { buildFallbackHumanMessage } from '../infrastructure/ai/geminiMessageComposer.js';
import type { Lead, PlaceCandidate, SenderProfile } from '../domain/entities/types.js';

const mockPlaces: PlaceCandidate[] = [
  {
    placeId: 'sim_1',
    businessName: 'Odonto Max',
    formattedAddress: 'Av. Sete de Setembro, 4100 - Curitiba, PR',
    phoneRaw: '(41) 99876-5432',
    websiteUrl: null,
    rating: 3.4,
    reviewCount: 48,
    mapsUrl: 'https://maps.google.com/?cid=101',
    businessStatus: 'OPERATIONAL',
  },
  {
    placeId: 'sim_2',
    businessName: 'Studio Belle Estética',
    formattedAddress: 'Rua XV de Novembro, 900 - Joinville, SC',
    phoneRaw: '(47) 99123-4567',
    websiteUrl: 'https://linktr.ee/studiobelle',
    rating: 4.6,
    reviewCount: 62,
    mapsUrl: 'https://maps.google.com/?cid=102',
    businessStatus: 'OPERATIONAL',
  },
  {
    placeId: 'sim_3',
    businessName: 'Clínica Já Tem Site',
    formattedAddress: 'Campinas, SP',
    phoneRaw: '(19) 99888-0000',
    websiteUrl: 'https://clinicajatemsite.com.br',
    rating: 4.9,
    reviewCount: 150,
    mapsUrl: 'https://maps.google.com/?cid=103',
    businessStatus: 'OPERATIONAL',
  },
];

const sender: SenderProfile = {
  id: 'sim-sender',
  phoneE164: '+554195235132',
  label: 'Alcateia Labs Principal',
  wahaSession: 'default',
  warmupStartedAt: '2026-12-01',
  dailyCapOverride: null,
  sentTodayCount: 1,
  sentTodayDate: '2026-12-02',
  nextAllowedSendAt: null,
  isActive: true,
};

console.log('=== ALCATEIA PROSPECTOR — DRY RUN SIMULATION ===\n');

const simulatedBusinessHour = new Date('2026-12-02T14:30:00.000Z'); // 11:30 BRT
const gate = evaluateDispatchGate({
  sender,
  now: simulatedBusinessHour,
  timeZone: 'America/Sao_Paulo',
});
console.log('[1] Anti-Ban Warm-up Gate (+55 41 9523-5132):', gate, '\n');

for (const place of mockPlaces) {
  const evaluated = evaluatePlaceCandidate(place, { minReviews: 8, maxRating: null });
  console.log(
    `[2] ${place.businessName} -> Status: ${evaluated.status} | Presença: ${evaluated.digitalPresence} | Score: ${evaluated.leadScore}`,
  );

  if (evaluated.status === 'QUALIFIED') {
    const sampleLead: Lead = {
      id: place.placeId,
      placeId: place.placeId,
      businessName: place.businessName,
      niche: 'Clínica de Saúde e Estética',
      city: 'Curitiba',
      state: 'PR',
      formattedAddress: place.formattedAddress,
      phoneRaw: place.phoneRaw,
      phoneE164: evaluated.phoneE164,
      hasWhatsapp: true,
      rating: place.rating,
      reviewCount: place.reviewCount,
      websiteUrl: place.websiteUrl,
      digitalPresence: evaluated.digitalPresence,
      leadScore: evaluated.leadScore,
      mapsUrl: place.mapsUrl,
      status: 'QUALIFIED',
      contactedByPhone: null,
      firstMessageText: null,
      contactedAt: null,
      repliedAt: null,
      firstReplyText: null,
      searchTargetId: null,
    };

    const preview = buildFallbackHumanMessage({
      lead: sampleLead,
      senderPersonName: 'Rafael',
      studioName: 'Alcateia Labs',
    });
    console.log(`    Mensagem gerada: "${preview}"\n`);
  }
}

