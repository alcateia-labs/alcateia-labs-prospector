import { describe, expect, it, vi } from 'vitest';
import { HandleIncomingReplyUseCase } from './handleIncomingReplyUseCase.js';
import type { HumanNotifierPort, LeadRepositoryPort } from '../../domain/ports/ports.js';
import type { Lead } from '../../domain/entities/types.js';

const contactedLead: Lead = {
  id: 'lead-1',
  placeId: 'place-1',
  businessName: 'Odonto Max',
  niche: 'Clínica Odontológica',
  city: 'Curitiba',
  state: 'PR',
  formattedAddress: 'Curitiba, PR',
  phoneRaw: '(41) 99888-7766',
  phoneE164: '+5541998887766',
  hasWhatsapp: true,
  rating: 3.6,
  reviewCount: 48,
  websiteUrl: null,
  digitalPresence: 'NO_WEBSITE',
  leadScore: 92,
  mapsUrl: 'https://maps.google.com/?cid=1',
  status: 'CONTACTED',
  contactedByPhone: '+554195235132',
  firstMessageText: 'Oi pessoal da Odonto Max!',
  contactedAt: new Date('2026-12-02T14:00:00.000Z'),
  repliedAt: null,
  firstReplyText: null,
  searchTargetId: 'target-1',
};

describe('HandleIncomingReplyUseCase', () => {
  it('marks lead as REPLIED and triggers Telegram/human notification on positive or neutral reply', async () => {
    const repo = {
      findContactedLeadByPhoneVariants: vi.fn().mockResolvedValue(contactedLead),
      markLeadReplied: vi.fn().mockResolvedValue(undefined),
      markLeadOptedOut: vi.fn(),
      appendDispatchLog: vi.fn().mockResolvedValue(undefined),
    } as unknown as LeadRepositoryPort;

    const notifier: HumanNotifierPort = {
      notifyLeadReplied: vi.fn().mockResolvedValue(undefined),
    };

    const useCase = new HandleIncomingReplyUseCase(
      repo,
      notifier,
      () => new Date('2026-12-02T14:05:00.000Z'),
    );

    // Simulates legacy 8-digit WhatsApp JID matching 9-digit stored lead
    const outcome = await useCase.execute({
      fromJid: '554198887766@c.us',
      fromMe: false,
      body: 'Oi Rafael! Pode me mandar uma prévia sim, como funciona?',
      messageId: 'msg-in-1',
    });

    expect(repo.findContactedLeadByPhoneVariants).toHaveBeenCalledWith([
      '+554198887766',
      '+5541998887766',
    ]);
    expect(repo.markLeadReplied).toHaveBeenCalledWith({
      leadId: 'lead-1',
      replyText: 'Oi Rafael! Pode me mandar uma prévia sim, como funciona?',
      repliedAt: new Date('2026-12-02T14:05:00.000Z'),
    });
    expect(notifier.notifyLeadReplied).toHaveBeenCalledWith({
      lead: contactedLead,
      replyText: 'Oi Rafael! Pode me mandar uma prévia sim, como funciona?',
    });
    expect(outcome).toEqual({
      status: 'NOTIFIED_HUMAN',
      leadId: 'lead-1',
      businessName: 'Odonto Max',
    });
  });

  it('marks lead as OPTED_OUT silently without alerting sales when user asks to stop', async () => {
    const repo = {
      findContactedLeadByPhoneVariants: vi.fn().mockResolvedValue(contactedLead),
      markLeadReplied: vi.fn(),
      markLeadOptedOut: vi.fn().mockResolvedValue(undefined),
      appendDispatchLog: vi.fn().mockResolvedValue(undefined),
    } as unknown as LeadRepositoryPort;

    const notifier: HumanNotifierPort = {
      notifyLeadReplied: vi.fn(),
    };

    const useCase = new HandleIncomingReplyUseCase(repo, notifier);
    const outcome = await useCase.execute({
      fromJid: '5541998887766@c.us',
      fromMe: false,
      body: 'Não tenho interesse, obrigado',
    });

    expect(repo.markLeadOptedOut).toHaveBeenCalledOnce();
    expect(notifier.notifyLeadReplied).not.toHaveBeenCalled();
    expect(outcome).toEqual({
      status: 'OPTED_OUT',
      leadId: 'lead-1',
      businessName: 'Odonto Max',
    });
  });

  it('ignores own messages, groups, and unknown contacts', async () => {
    const repo = {
      findContactedLeadByPhoneVariants: vi.fn().mockResolvedValue(null),
    } as unknown as LeadRepositoryPort;
    const notifier: HumanNotifierPort = { notifyLeadReplied: vi.fn() };
    const useCase = new HandleIncomingReplyUseCase(repo, notifier);

    expect(
      await useCase.execute({ fromJid: '5541999999999@c.us', fromMe: true, body: 'Oi' }),
    ).toEqual({ status: 'IGNORED', reason: 'FROM_ME' });

    expect(
      await useCase.execute({ fromJid: '12036302@g.us', fromMe: false, body: 'Grupo' }),
    ).toEqual({ status: 'IGNORED', reason: 'GROUP_OR_BROADCAST' });

    expect(
      await useCase.execute({ fromJid: '5541911112222@c.us', fromMe: false, body: 'Quem é?' }),
    ).toEqual({ status: 'IGNORED', reason: 'NOT_AWAITING_FIRST_REPLY' });
  });
});

