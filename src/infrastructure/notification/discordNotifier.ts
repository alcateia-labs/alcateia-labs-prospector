import type { Lead } from '../../domain/entities/types.js';
import type { DailyGoalNotifierPort, HumanNotifierPort } from '../../domain/ports/ports.js';

/** Neutraliza menções (@everyone/@here) e markdown em texto vindo de terceiros. */
export function sanitizeDiscordText(text: string): string {
  return text
    .replace(/([\\*_~`|>])/g, '\\$1')
    .replace(/@/g, '@​');
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

const presenceLabel: Record<Lead['digitalPresence'], string> = {
  NO_WEBSITE: 'Sem site próprio',
  SOCIAL_LINK_ONLY: 'Apenas Instagram / Linktree',
  INSECURE_HTTP: 'Site antigo sem HTTPS',
  HAS_WEBSITE: 'Possui site',
};

export class DiscordNotifier implements HumanNotifierPort, DailyGoalNotifierPort {
  constructor(
    private readonly webhookUrl: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async notifyDailyGoalReached(params: {
    senderPhoneE164: string;
    localDate: string;
    sentTodayCount: number;
    dailyLimit: number;
  }): Promise<void> {
    const [year, month, day] = params.localDate.split('-');
    await this.postEmbed({
      title: '🎯 Meta diária de mensagens atingida',
      color: 0x2e9e5b,
      description:
        `O número \`${params.senderPhoneE164.replace(/`/g, '')}\` já enviou ` +
        `**${params.sentTodayCount} de ${params.dailyLimit}** mensagens hoje (${day}/${month}/${year}). ` +
        'Os disparos ficam pausados até amanhã em todas as máquinas.',
      fields: [],
    });
  }

  async notifyLeadReplied(params: { lead: Lead; replyText: string }): Promise<void> {
    const { lead, replyText } = params;
    const digits = (lead.phoneE164 ?? '').replace(/\D/g, '');
    const waLink = digits ? `https://wa.me/${digits}` : null;

    const links: string[] = [];
    if (waLink) links.push(`[👉 Abrir conversa no WhatsApp](${waLink})`);
    if (lead.mapsUrl) links.push(`[🗺️ Ver no Google Maps](${lead.mapsUrl})`);

    const fields = [
      { name: '🏢 Empresa', value: truncate(sanitizeDiscordText(lead.businessName), 1024), inline: false },
      {
        name: '📍 Local / Nicho',
        value: truncate(sanitizeDiscordText(`${lead.niche} — ${lead.city}/${lead.state}`), 1024),
        inline: true,
      },
      {
        name: '⭐ Google',
        value: `${lead.rating ?? 'S/N'} (${lead.reviewCount} aval.) • ${presenceLabel[lead.digitalPresence]}`,
        inline: true,
      },
      {
        name: '📱 Telefone',
        value: `\`${(lead.phoneE164 ?? lead.phoneRaw ?? 'N/D').replace(/`/g, '')}\``,
        inline: true,
      },
      {
        name: '📤 Nossa abertura',
        value: truncate(`*"${sanitizeDiscordText(lead.firstMessageText ?? '-')}"*`, 1024),
        inline: false,
      },
      {
        name: '💬 Resposta do cliente',
        value: truncate(`**"${sanitizeDiscordText(replyText)}"**`, 1024),
        inline: false,
      },
    ];
    if (links.length > 0) {
      fields.push({ name: 'Ações', value: links.join('  |  '), inline: false });
    }

    await this.postEmbed({
      title: '🐺 Lead Respondeu — Alcateia Prospector',
      color: 0xf26b1d,
      fields,
    });
  }

  private async postEmbed(embed: {
    title: string;
    color: number;
    description?: string;
    fields: { name: string; value: string; inline: boolean }[];
  }): Promise<void> {
    const response = await this.fetchFn(this.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'Alcateia Prospector',
        allowed_mentions: { parse: [] },
        embeds: [{ ...embed, timestamp: new Date().toISOString() }],
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`Discord webhook failed (${response.status}): ${errText.slice(0, 200)}`);
    }
  }
}
