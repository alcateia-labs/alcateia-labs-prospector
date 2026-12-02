import type { Lead } from '../../domain/entities/types.js';
import type { HumanNotifierPort } from '../../domain/ports/ports.js';

export function escapeTelegramHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class TelegramNotifier implements HumanNotifierPort {
  constructor(
    private readonly botToken: string,
    private readonly chatId: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async notifyLeadReplied(params: { lead: Lead; replyText: string }): Promise<void> {
    const { lead, replyText } = params;
    const digits = (lead.phoneE164 ?? '').replace(/\D/g, '');
    const waLink = digits ? `https://wa.me/${digits}` : null;

    const presenceLabel: Record<Lead['digitalPresence'], string> = {
      NO_WEBSITE: 'Sem site próprio',
      SOCIAL_LINK_ONLY: 'Apenas Instagram / Linktree',
      INSECURE_HTTP: 'Site antigo sem HTTPS',
      HAS_WEBSITE: 'Possui site',
    };

    const lines = [
      '🐺 <b>Lead Respondeu — Alcateia Prospector</b>',
      '',
      `🏢 <b>Empresa:</b> ${escapeTelegramHtml(lead.businessName)}`,
      `📍 <b>Local / Nicho:</b> ${escapeTelegramHtml(`${lead.niche} — ${lead.city}/${lead.state}`)}`,
      `⭐ <b>Google:</b> ${lead.rating ?? 'S/N'} (${lead.reviewCount} aval.) • ${presenceLabel[lead.digitalPresence]}`,
      `📱 <b>Telefone:</b> <code>${escapeTelegramHtml(lead.phoneE164 ?? lead.phoneRaw ?? 'N/D')}</code>`,
      '',
      `📤 <b>Nossa abertura:</b>\n<i>"${escapeTelegramHtml(lead.firstMessageText ?? '-')}"</i>`,
      '',
      `💬 <b>Resposta do cliente:</b>\n<b>"${escapeTelegramHtml(replyText)}"</b>`,
    ];

    const actionLinks: string[] = [];
    if (waLink) {
      actionLinks.push(`<a href="${waLink}">👉 Abrir conversa no WhatsApp</a>`);
    }
    if (lead.mapsUrl) {
      actionLinks.push(`<a href="${escapeTelegramHtml(lead.mapsUrl)}">🗺️ Ver no Google Maps</a>`);
    }

    if (actionLinks.length > 0) {
      lines.push('', actionLinks.join('  |  '));
    }

    const endpoint = `https://api.telegram.org/bot${this.botToken}/sendMessage`;
    const response = await this.fetchFn(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: this.chatId,
        text: lines.join('\n'),
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`Telegram sendMessage failed (${response.status}): ${errText.slice(0, 200)}`);
    }
  }
}

