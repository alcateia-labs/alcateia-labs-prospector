import type { HumanNotifierPort, LeadRepositoryPort } from '../../domain/ports/ports.js';
import { isOptOutReply } from '../../domain/services/optOutDetector.js';
import { buildBrazilianPhoneLookupVariants } from '../../domain/services/phoneNormalizer.js';

export interface IncomingWhatsAppMessage {
  fromJid: string;
  fromMe: boolean;
  body: string;
  messageId?: string | null;
}

export type IncomingReplyOutcome =
  | { status: 'IGNORED'; reason: 'FROM_ME' | 'GROUP_OR_BROADCAST' | 'EMPTY_BODY' | 'UNRECOGNIZED_PHONE' | 'NOT_AWAITING_FIRST_REPLY' }
  | { status: 'OPTED_OUT'; leadId: string; businessName: string }
  | { status: 'NOTIFIED_HUMAN'; leadId: string; businessName: string };

export class HandleIncomingReplyUseCase {
  constructor(
    private readonly repository: LeadRepositoryPort,
    private readonly humanNotifier: HumanNotifierPort,
    private readonly nowProvider: () => Date = () => new Date(),
  ) {}

  async execute(incoming: IncomingWhatsAppMessage): Promise<IncomingReplyOutcome> {
    if (incoming.fromMe) {
      return { status: 'IGNORED', reason: 'FROM_ME' };
    }

    if (
      incoming.fromJid.endsWith('@g.us') ||
      incoming.fromJid === 'status@broadcast' ||
      incoming.fromJid.endsWith('@newsletter')
    ) {
      return { status: 'IGNORED', reason: 'GROUP_OR_BROADCAST' };
    }

    const replyText = incoming.body.trim();
    if (!replyText) {
      return { status: 'IGNORED', reason: 'EMPTY_BODY' };
    }

    const phoneVariants = buildBrazilianPhoneLookupVariants(incoming.fromJid);
    if (phoneVariants.length === 0) {
      return { status: 'IGNORED', reason: 'UNRECOGNIZED_PHONE' };
    }

    const lead = await this.repository.findContactedLeadByPhoneVariants(phoneVariants);
    if (!lead) {
      return { status: 'IGNORED', reason: 'NOT_AWAITING_FIRST_REPLY' };
    }

    const repliedAt = this.nowProvider();

    if (isOptOutReply(replyText)) {
      await this.repository.markLeadOptedOut({
        leadId: lead.id,
        replyText,
        repliedAt,
      });

      await this.repository.appendDispatchLog({
        leadId: lead.id,
        direction: 'INBOUND',
        eventType: 'LEAD_OPTED_OUT',
        messageContent: replyText,
        metadata: { fromJid: incoming.fromJid, messageId: incoming.messageId ?? null },
      });

      return {
        status: 'OPTED_OUT',
        leadId: lead.id,
        businessName: lead.businessName,
      };
    }

    await this.repository.markLeadReplied({
      leadId: lead.id,
      replyText,
      repliedAt,
    });

    await this.repository.appendDispatchLog({
      leadId: lead.id,
      direction: 'INBOUND',
      eventType: 'FIRST_REPLY_RECEIVED',
      messageContent: replyText,
      metadata: { fromJid: incoming.fromJid, messageId: incoming.messageId ?? null },
    });

    await this.humanNotifier.notifyLeadReplied({
      lead,
      replyText,
    });

    return {
      status: 'NOTIFIED_HUMAN',
      leadId: lead.id,
      businessName: lead.businessName,
    };
  }
}

