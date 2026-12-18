import { describe, expect, it, vi } from 'vitest';
import { DiscordNotifier, sanitizeDiscordText } from './discordNotifier.js';
import type { Lead } from '../../domain/entities/types.js';

const sampleLead: Lead = {
  id: 'lead-1',
  placeId: 'place-1',
  businessName: 'Odonto & Cia @everyone',
  niche: 'Clínica Odontológica',
  city: 'Curitiba',
  state: 'PR',
  formattedAddress: 'Curitiba, PR',
  phoneRaw: '(41) 99888-7766',
  phoneE164: '+5541998887766',
  hasWhatsapp: true,
  rating: 3.4,
  reviewCount: 48,
  websiteUrl: null,
  digitalPresence: 'NO_WEBSITE',
  leadScore: 92,
  mapsUrl: 'https://maps.google.com/?cid=1',
  status: 'REPLIED',
  contactedByPhone: '+554195235132',
  firstMessageText: 'Oi pessoal!',
  contactedAt: new Date(),
  repliedAt: new Date(),
  firstReplyText: 'Como funciona?',
  searchTargetId: 'target-1',
};

describe('DiscordNotifier', () => {
  it('neutralizes mentions and markdown', () => {
    expect(sanitizeDiscordText('@everyone *oi*')).toBe('@​everyone \\*oi\\*');
  });

  it('posts an embed with wa.me link to the webhook and blocks mentions', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, text: async () => '' });
    const notifier = new DiscordNotifier(
      'https://discord.com/api/webhooks/1/abc',
      fetchMock as unknown as typeof fetch,
    );

    await notifier.notifyLeadReplied({ lead: sampleLead, replyText: 'Quero saber o preço' });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://discord.com/api/webhooks/1/abc');
    const body = JSON.parse(init.body);
    expect(body.allowed_mentions).toEqual({ parse: [] });
    const text = JSON.stringify(body.embeds[0]);
    expect(text).toContain('https://wa.me/5541998887766');
    expect(text).toContain('Quero saber o preço');
    expect(text).not.toContain('@everyone');
  });

  it('throws when Discord rejects the webhook', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 404, text: async () => 'Unknown Webhook' });
    const notifier = new DiscordNotifier('https://discord.com/api/webhooks/1/x', fetchMock as unknown as typeof fetch);
    await expect(
      notifier.notifyLeadReplied({ lead: sampleLead, replyText: 'oi' }),
    ).rejects.toThrow('Discord webhook failed (404)');
  });

  it('posts the daily goal alert without mentions', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, text: async () => '' });
    const notifier = new DiscordNotifier(
      'https://discord.com/api/webhooks/1/abc',
      fetchMock as unknown as typeof fetch,
    );

    await notifier.notifyDailyGoalReached({
      senderPhoneE164: '+554195235132',
      localDate: '2026-12-18',
      sentTodayCount: 18,
      dailyLimit: 18,
    });

    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(body.allowed_mentions).toEqual({ parse: [] });
    expect(body.embeds[0].title).toContain('Meta diária');
    expect(body.embeds[0].description).toContain('18 de 18');
    expect(body.embeds[0].description).toContain('18/12/2026');
  });
});
