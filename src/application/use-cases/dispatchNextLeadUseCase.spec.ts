import { describe, expect, it, vi } from 'vitest';
import {
  DispatchNextLeadUseCase,
  sanitizeColdFirstMessage,
} from './dispatchNextLeadUseCase.js';
import type {
  LeadRepositoryPort,
  MessageComposerPort,
  WhatsAppGatewayPort,
} from '../../domain/ports/ports.js';
import type { Lead, SenderProfile } from '../../domain/entities/types.js';

const activeSender: SenderProfile = {
  id: 'sender-1',
  phoneE164: '+554195235132',
  label: 'Alcateia Principal',
  wahaSession: 'default',
  warmupStartedAt: '2026-12-01',
  dailyCapOverride: null,
  sentTodayCount: 1,
  sentTodayDate: '2026-12-02',
  nextAllowedSendAt: null,
  isActive: true,
};

const sampleLead: Lead = {
  id: 'lead-1',
  placeId: 'place-1',
  businessName: 'Odonto Max',
  niche: 'Clínica Odontológica',
  city: 'Curitiba',
  state: 'PR',
  formattedAddress: 'Curitiba, PR',
  phoneRaw: '(41) 99888-7766',
  phoneE164: '+5541998887766',
  hasWhatsapp: null,
  rating: 3.6,
  reviewCount: 48,
  websiteUrl: null,
  digitalPresence: 'NO_WEBSITE',
  leadScore: 92,
  mapsUrl: 'https://maps.google.com/?cid=1',
  status: 'QUALIFIED',
  contactedByPhone: null,
  firstMessageText: null,
  contactedAt: null,
  repliedAt: null,
  firstReplyText: null,
  searchTargetId: 'target-1',
};

describe('DispatchNextLeadUseCase', () => {
  it('strips accidental URLs from cold outreach messages', () => {
    expect(
      sanitizeColdFirstMessage('Oi pessoal! Veja https://alcateialabs.com.br e www.teste.com hoje!'),
    ).toBe('Oi pessoal! Veja e hoje!');
  });

  it('skips non-WhatsApp landline numbers and dispatches to next valid WhatsApp lead', async () => {
    const landlineLead: Lead = {
      ...sampleLead,
      id: 'lead-landline',
      phoneE164: '+554133221100',
    };

    const repo: LeadRepositoryPort = {
      getNextActiveSearchTarget: vi.fn(),
      updateSearchTargetCursor: vi.fn(),
      upsertDiscoveredLeads: vi.fn(),
      getActiveSenderProfile: vi.fn().mockResolvedValue(activeSender),
      updateSenderAfterDispatch: vi.fn().mockResolvedValue(undefined),
      getTopQualifiedLead: vi
        .fn()
        .mockResolvedValueOnce(landlineLead)
        .mockResolvedValueOnce(sampleLead),
      markLeadInvalidNumber: vi.fn().mockResolvedValue(undefined),
      markLeadContacted: vi.fn().mockResolvedValue(undefined),
      findContactedLeadByPhoneVariants: vi.fn(),
      markLeadReplied: vi.fn(),
      markLeadOptedOut: vi.fn(),
      appendDispatchLog: vi.fn().mockResolvedValue(undefined),
    };

    const whatsapp: WhatsAppGatewayPort = {
      checkNumberStatus: vi
        .fn()
        .mockResolvedValueOnce({ exists: false, chatId: null })
        .mockResolvedValueOnce({ exists: true, chatId: '5541998887766@c.us' }),
      sendHumanizedText: vi.fn().mockResolvedValue({ messageId: 'waha-msg-1' }),
    };

    const composer: MessageComposerPort = {
      composeFirstOutreach: vi
        .fn()
        .mockResolvedValue('Oi pessoal da Odonto Max, tudo bem? Aqui é o Rafael da Alcateia Labs.'),
    };

    // 14:00 BRT (17:00 UTC)
    const fixedNow = new Date('2026-12-02T17:00:00.000Z');
    const useCase = new DispatchNextLeadUseCase(
      repo,
      whatsapp,
      composer,
      {
        preferredSenderPhoneE164: '+554195235132',
        senderPersonName: 'Rafael',
        studioName: 'Alcateia Labs',
        timeZone: 'America/Sao_Paulo',
      },
      () => fixedNow,
      () => 0.5,
    );

    const outcome = await useCase.execute();

    expect(repo.markLeadInvalidNumber).toHaveBeenCalledWith('lead-landline');
    expect(whatsapp.sendHumanizedText).toHaveBeenCalledWith({
      session: 'default',
      chatId: '5541998887766@c.us',
      text: 'Oi pessoal da Odonto Max, tudo bem? Aqui é o Rafael da Alcateia Labs.',
      typingDurationMs: 4350,
    });
    expect(outcome).toEqual({
      status: 'SENT',
      leadId: 'lead-1',
      businessName: 'Odonto Max',
      recipientPhoneE164: '+5541998887766',
      senderPhoneE164: '+554195235132',
      sentTodayCount: 2,
      dailyLimit: 4,
      nextAllowedSendAt: '2026-12-02T17:13:00.000Z',
      skippedInvalidNumbers: 1,
    });
  });

  it('aborts immediately without touching WhatsApp when blocked by warm-up / business-hours policy', async () => {
    const repo = {
      getActiveSenderProfile: vi.fn().mockResolvedValue(activeSender),
      getTopQualifiedLead: vi.fn(),
    } as unknown as LeadRepositoryPort;
    const whatsapp = { checkNumberStatus: vi.fn() } as unknown as WhatsAppGatewayPort;
    const composer = { composeFirstOutreach: vi.fn() } as unknown as MessageComposerPort;

    // 22:00 BRT (01:00 UTC next day) -> outside business hours
    const nightUtc = new Date('2026-12-03T01:00:00.000Z');
    const useCase = new DispatchNextLeadUseCase(
      repo,
      whatsapp,
      composer,
      {
        preferredSenderPhoneE164: '+554195235132',
        senderPersonName: 'Rafael',
        studioName: 'Alcateia Labs',
        timeZone: 'America/Sao_Paulo',
      },
      () => nightUtc,
    );

    const outcome = await useCase.execute();
    expect(outcome).toEqual({
      status: 'BLOCKED_BY_POLICY',
      reason: 'OUTSIDE_BUSINESS_HOURS',
      dailyLimit: 4,
    });
    expect(whatsapp.checkNumberStatus).not.toHaveBeenCalled();
  });
});

