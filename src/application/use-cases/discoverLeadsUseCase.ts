import type { NewLeadRecord } from '../../domain/entities/types.js';
import type { LeadDiscoveryPort, LeadRepositoryPort } from '../../domain/ports/ports.js';
import { evaluatePlaceCandidate } from '../../domain/services/leadScorer.js';

export type DiscoverLeadsOutcome =
  | {
      status: 'NO_ACTIVE_TARGETS';
    }
  | {
      status: 'COMPLETED';
      target: { id: string; niche: string; city: string; state: string };
      fetchedCount: number;
      qualifiedCount: number;
      disqualifiedCount: number;
      savedCount: number;
      hasMorePages: boolean;
    };

export class DiscoverLeadsUseCase {
  constructor(
    private readonly discoveryProvider: LeadDiscoveryPort,
    private readonly repository: LeadRepositoryPort,
    private readonly nowProvider: () => Date = () => new Date(),
  ) {}

  async execute(): Promise<DiscoverLeadsOutcome> {
    const target = await this.repository.getNextActiveSearchTarget();
    if (!target) {
      return { status: 'NO_ACTIVE_TARGETS' };
    }

    const query = `${target.niche} em ${target.city} - ${target.state}, Brasil`;
    const page = await this.discoveryProvider.searchPlaces({
      query,
      pageToken: target.nextPageToken,
    });

    const seenPlaceIds = new Set<string>();
    const seenPhones = new Set<string>();
    const recordsToSave: NewLeadRecord[] = [];
    let qualifiedCount = 0;
    let disqualifiedCount = 0;

    for (const candidate of page.places) {
      if (seenPlaceIds.has(candidate.placeId)) {
        continue;
      }
      seenPlaceIds.add(candidate.placeId);

      const evaluated = evaluatePlaceCandidate(candidate, target);

      // Avoid colliding on unique phone_e164 within the same discovery batch
      if (evaluated.phoneE164 && seenPhones.has(evaluated.phoneE164)) {
        continue;
      }
      if (evaluated.phoneE164) {
        seenPhones.add(evaluated.phoneE164);
      }

      if (evaluated.status === 'QUALIFIED') {
        qualifiedCount += 1;
      } else {
        disqualifiedCount += 1;
      }

      recordsToSave.push({
        placeId: candidate.placeId,
        businessName: candidate.businessName,
        niche: target.niche,
        city: target.city,
        state: target.state,
        formattedAddress: candidate.formattedAddress,
        phoneRaw: candidate.phoneRaw,
        phoneE164: evaluated.phoneE164,
        rating: candidate.rating,
        reviewCount: candidate.reviewCount,
        websiteUrl: candidate.websiteUrl,
        digitalPresence: evaluated.digitalPresence,
        leadScore: evaluated.leadScore,
        mapsUrl: candidate.mapsUrl,
        status: evaluated.status,
        searchTargetId: target.id,
      });
    }

    const { insertedOrUpdated } =
      recordsToSave.length > 0
        ? await this.repository.upsertDiscoveredLeads(recordsToSave)
        : { insertedOrUpdated: 0 };

    await this.repository.updateSearchTargetCursor({
      targetId: target.id,
      nextPageToken: page.nextPageToken,
      searchedAt: this.nowProvider(),
    });

    return {
      status: 'COMPLETED',
      target: {
        id: target.id,
        niche: target.niche,
        city: target.city,
        state: target.state,
      },
      fetchedCount: page.places.length,
      qualifiedCount,
      disqualifiedCount,
      savedCount: insertedOrUpdated,
      hasMorePages: Boolean(page.nextPageToken),
    };
  }
}

