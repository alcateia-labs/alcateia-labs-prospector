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
      tryLockDispatchSlot: vi.fn().mockResolvedValue(true),
      releaseDispatchSlot: vi.fn().mockResolvedValue(undefined),
      registerDispatch: vi.fn().mockResolvedValue(2),
      claimDailyGoalAlert: vi.fn().mockResolvedValue(true),
      releaseDailyGoalAlert: vi.fn().mockResolvedValue(undefined),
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
    expect(repo.registerDispatch).toHaveBeenCalledWith({
      senderId: 'sender-1',
      localDate: '2026-12-02',
      nextAllowedSendAt: new Date('2026-12-02T17:13:00.000Z'),
    });
    expect(repo.releaseDispatchSlot).not.toHaveBeenCalled();
    expect(repo.claimDailyGoalAlert).not.toHaveBeenCalled();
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

  const config = {
    preferredSenderPhoneE164: '+554195235132',
    senderPersonName: 'Rafael',
    studioName: 'Alcateia Labs',
    timeZone: 'America/Sao_Paulo',
  };
  // 14:00 BRT
  const businessHoursNow = new Date('2026-12-02T17:00:00.000Z');

  function buildRepo(overrides: Partial<LeadRepositoryPort> = {}): LeadRepositoryPort {
    return {
      getNextActiveSearchTarget: vi.fn(),
      updateSearchTargetCursor: vi.fn(),
      upsertDiscoveredLeads: vi.fn(),
      getActiveSenderProfile: vi.fn().mockResolvedValue(activeSender),
      tryLockDispatchSlot: vi.fn().mockResolvedValue(true),
      releaseDispatchSlot: vi.fn().mockResolvedValue(undefined),
      registerDispatch: vi.fn().mockResolvedValue(2),
      claimDailyGoalAlert: vi.fn().mockResolvedValue(true),
      releaseDailyGoalAlert: vi.fn().mockResolvedValue(undefined),
      getTopQualifiedLead: vi.fn().mockResolvedValue(sampleLead),
      markLeadInvalidNumber: vi.fn().mockResolvedValue(undefined),
      markLeadContacted: vi.fn().mockResolvedValue(undefined),
      findContactedLeadByPhoneVariants: vi.fn(),
      markLeadReplied: vi.fn(),
      markLeadOptedOut: vi.fn(),
      appendDispatchLog: vi.fn().mockResolvedValue(undefined),
      ...overrides,
    };
  }

  function buildWhatsapp(): WhatsAppGatewayPort {
    return {
      checkNumberStatus: vi.fn().mockResolvedValue({ exists: true, chatId: '5541998887766@c.us' }),
      sendHumanizedText: vi.fn().mockResolvedValue({ messageId: 'waha-msg-1' }),
    };
  }

  const composer: MessageComposerPort = {
    composeFirstOutreach: async () => 'Oi pessoal da Odonto Max!',
  };

  it('does not send when another machine holds the shared sender lock', async () => {
    const repo = buildRepo({ tryLockDispatchSlot: vi.fn().mockResolvedValue(false) });
    const whatsapp = buildWhatsapp();
    const useCase = new DispatchNextLeadUseCase(repo, whatsapp, composer, config, () => businessHoursNow);

    const outcome = await useCase.execute();

    expect(outcome).toEqual({ status: 'BLOCKED_BY_POLICY', reason: 'COOLDOWN_ACTIVE', dailyLimit: 4 });
    expect(repo.getTopQualifiedLead).not.toHaveBeenCalled();
    expect(whatsapp.sendHumanizedText).not.toHaveBeenCalled();
  });

  it('releases the lock when the queue is empty', async () => {
    const repo = buildRepo({ getTopQualifiedLead: vi.fn().mockResolvedValue(null) });
    const useCase = new DispatchNextLeadUseCase(repo, buildWhatsapp(), composer, config, () => businessHoursNow);

    const outcome = await useCase.execute();

    expect(outcome).toEqual({ status: 'QUEUE_EMPTY', skippedInvalidNumbers: 0 });
    expect(repo.releaseDispatchSlot).toHaveBeenCalledWith({
      senderId: 'sender-1',
      lockUntil: new Date('2026-12-02T17:03:00.000Z'),
    });
  });

  it('releases the lock and rethrows when sending fails', async () => {
    const repo = buildRepo();
    const whatsapp = buildWhatsapp();
    whatsapp.sendHumanizedText = vi.fn().mockRejectedValue(new Error('WAHA offline'));
    const useCase = new DispatchNextLeadUseCase(repo, whatsapp, composer, config, () => businessHoursNow);

    await expect(useCase.execute()).rejects.toThrow('WAHA offline');
    expect(repo.releaseDispatchSlot).toHaveBeenCalledTimes(1);
    expect(repo.registerDispatch).not.toHaveBeenCalled();
  });

  it('alerts Discord once when the send reaches the daily goal', async () => {
    const repo = buildRepo({ registerDispatch: vi.fn().mockResolvedValue(4) });
    const notifier = { notifyDailyGoalReached: vi.fn().mockResolvedValue(undefined) };
    const useCase = new DispatchNextLeadUseCase(
      repo, buildWhatsapp(), composer, config, () => businessHoursNow, () => 0.5, notifier,
    );

    const outcome = await useCase.execute();

    expect(outcome).toMatchObject({ status: 'SENT', sentTodayCount: 4, dailyLimit: 4 });
    expect(repo.claimDailyGoalAlert).toHaveBeenCalledWith({ senderId: 'sender-1', localDate: '2026-12-02' });
    expect(notifier.notifyDailyGoalReached).toHaveBeenCalledWith({
      senderPhoneE164: '+554195235132',
      localDate: '2026-12-02',
      sentTodayCount: 4,
      dailyLimit: 4,
    });
  });

  it('skips the alert when another machine already sent it today', async () => {
    const repo = buildRepo({
      registerDispatch: vi.fn().mockResolvedValue(4),
      claimDailyGoalAlert: vi.fn().mockResolvedValue(false),
    });
    const notifier = { notifyDailyGoalReached: vi.fn() };
    const useCase = new DispatchNextLeadUseCase(
      repo, buildWhatsapp(), composer, config, () => businessHoursNow, () => 0.5, notifier,
    );

    await useCase.execute();

    expect(notifier.notifyDailyGoalReached).not.toHaveBeenCalled();
  });

  it('gives the alert back when Discord fails, without failing the dispatch', async () => {
    const repo = buildRepo({ registerDispatch: vi.fn().mockResolvedValue(4) });
    const notifier = { notifyDailyGoalReached: vi.fn().mockRejectedValue(new Error('discord down')) };
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const useCase = new DispatchNextLeadUseCase(
      repo, buildWhatsapp(), composer, config, () => businessHoursNow, () => 0.5, notifier,
    );

    const outcome = await useCase.execute();

    expect(outcome.status).toBe('SENT');
    expect(repo.releaseDailyGoalAlert).toHaveBeenCalledWith({ senderId: 'sender-1', localDate: '2026-12-02' });
    errorSpy.mockRestore();
  });

  it('retries the alert on a later tick when the daily cap is already reached', async () => {
    const repo = buildRepo({
      getActiveSenderProfile: vi
        .fn()
        .mockResolvedValue({ ...activeSender, sentTodayCount: 4, sentTodayDate: '2026-12-02' }),
    });
    const notifier = { notifyDailyGoalReached: vi.fn().mockResolvedValue(undefined) };
    const useCase = new DispatchNextLeadUseCase(
      repo, buildWhatsapp(), composer, config, () => businessHoursNow, () => 0.5, notifier,
    );

    const outcome = await useCase.execute();

    expect(outcome).toEqual({ status: 'BLOCKED_BY_POLICY', reason: 'DAILY_CAP_REACHED', dailyLimit: 4 });
    expect(repo.tryLockDispatchSlot).not.toHaveBeenCalled();
    expect(notifier.notifyDailyGoalReached).toHaveBeenCalledTimes(1);
  });
});
