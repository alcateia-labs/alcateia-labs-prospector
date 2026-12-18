import { describe, expect, it, vi } from 'vitest';
import { DiscoverLeadsUseCase } from './discoverLeadsUseCase.js';
import type { LeadDiscoveryPort, LeadRepositoryPort } from '../../domain/ports/ports.js';

function createMockRepo(overrides: Partial<LeadRepositoryPort> = {}): LeadRepositoryPort {
  return {
    getNextActiveSearchTarget: vi.fn().mockResolvedValue(null),
    updateSearchTargetCursor: vi.fn().mockResolvedValue(undefined),
    upsertDiscoveredLeads: vi.fn().mockImplementation(async (leads) => ({
      insertedOrUpdated: leads.length,
    })),
    getActiveSenderProfile: vi.fn(),
    tryLockDispatchSlot: vi.fn(),
    releaseDispatchSlot: vi.fn(),
    registerDispatch: vi.fn(),
    claimDailyGoalAlert: vi.fn(),
    releaseDailyGoalAlert: vi.fn(),
    getTopQualifiedLead: vi.fn(),
    markLeadInvalidNumber: vi.fn(),
    markLeadContacted: vi.fn(),
    findContactedLeadByPhoneVariants: vi.fn(),
    markLeadReplied: vi.fn(),
    markLeadOptedOut: vi.fn(),
    appendDispatchLog: vi.fn(),
    ...overrides,
  };
}

describe('DiscoverLeadsUseCase', () => {
  it('returns NO_ACTIVE_TARGETS when no active search target exists', async () => {
    const discovery: LeadDiscoveryPort = { searchPlaces: vi.fn() };
    const repo = createMockRepo();
    const useCase = new DiscoverLeadsUseCase(discovery, repo);

    const outcome = await useCase.execute();
    expect(outcome).toEqual({ status: 'NO_ACTIVE_TARGETS' });
    expect(discovery.searchPlaces).not.toHaveBeenCalled();
  });

  it('evaluates, deduplicates phones in batch, persists leads, and updates pagination cursor', async () => {
    const fixedNow = new Date('2026-12-02T15:00:00.000Z');
    const discovery: LeadDiscoveryPort = {
      searchPlaces: vi.fn().mockResolvedValue({
        nextPageToken: 'next-token-abc',
        places: [
          {
            placeId: 'p1',
            businessName: 'Odonto Max',
            formattedAddress: 'Curitiba, PR',
            phoneRaw: '(41) 99523-1111',
            websiteUrl: null,
            rating: 4.1,
            reviewCount: 42,
            mapsUrl: 'https://maps.google.com/?cid=1',
            businessStatus: 'OPERATIONAL',
          },
          {
            // Duplicate phone in same batch -> should be skipped cleanly
            placeId: 'p2',
            businessName: 'Odonto Max Filial',
            formattedAddress: 'Curitiba, PR',
            phoneRaw: '+55 41 99523-1111',
            websiteUrl: null,
            rating: 4.0,
            reviewCount: 20,
            mapsUrl: 'https://maps.google.com/?cid=2',
            businessStatus: 'OPERATIONAL',
          },
          {
            // Already has website -> DISQUALIFIED
            placeId: 'p3',
            businessName: 'Sorriso VIP',
            formattedAddress: 'Curitiba, PR',
            phoneRaw: '(41) 99523-2222',
            websiteUrl: 'https://sorrisovip.com.br',
            rating: 4.9,
            reviewCount: 120,
            mapsUrl: 'https://maps.google.com/?cid=3',
            businessStatus: 'OPERATIONAL',
          },
        ],
      }),
    };

    const repo = createMockRepo({
      getNextActiveSearchTarget: vi.fn().mockResolvedValue({
        id: 'target-1',
        niche: 'Clínica Odontológica',
        city: 'Curitiba',
        state: 'PR',
        minReviews: 8,
        maxRating: null,
        isActive: true,
        nextPageToken: null,
        lastSearchedAt: null,
      }),
    });

    const useCase = new DiscoverLeadsUseCase(discovery, repo, () => fixedNow);
    const outcome = await useCase.execute();

    expect(discovery.searchPlaces).toHaveBeenCalledWith({
      query: 'Clínica Odontológica em Curitiba - PR, Brasil',
      pageToken: null,
    });

    expect(outcome).toEqual({
      status: 'COMPLETED',
      target: {
        id: 'target-1',
        niche: 'Clínica Odontológica',
        city: 'Curitiba',
        state: 'PR',
      },
      fetchedCount: 3,
      qualifiedCount: 1,
      disqualifiedCount: 1,
      savedCount: 2,
      hasMorePages: true,
    });

    expect(repo.updateSearchTargetCursor).toHaveBeenCalledWith({
      targetId: 'target-1',
      nextPageToken: 'next-token-abc',
      searchedAt: fixedNow,
    });
  });
});

