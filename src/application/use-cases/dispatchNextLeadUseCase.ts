import type {
  LeadRepositoryPort,
  MessageComposerPort,
  WhatsAppGatewayPort,
} from '../../domain/ports/ports.js';
import {
  computeNextCooldownTimestamp,
  evaluateDispatchGate,
} from '../../domain/services/warmupPolicy.js';

export interface DispatchConfig {
  preferredSenderPhoneE164: string;
  senderPersonName: string;
  studioName: string;
  timeZone: string;
  maxInvalidNumberSkips?: number;
}

export type DispatchLeadOutcome =
  | { status: 'NO_SENDER_PROFILE' }
  | {
      status: 'BLOCKED_BY_POLICY';
      reason:
        | 'OUTSIDE_BUSINESS_HOURS'
        | 'COOLDOWN_ACTIVE'
        | 'DAILY_CAP_REACHED'
        | 'SENDER_INACTIVE';
      dailyLimit: number;
    }
  | { status: 'QUEUE_EMPTY'; skippedInvalidNumbers: number }
  | {
      status: 'SENT';
      leadId: string;
      businessName: string;
      recipientPhoneE164: string;
      senderPhoneE164: string;
      sentTodayCount: number;
      dailyLimit: number;
      nextAllowedSendAt: string;
      skippedInvalidNumbers: number;
    };

/**
 * Strips any accidental URLs so cold first messages never trigger Meta's
 * cold-link heuristic.
 */
export function sanitizeColdFirstMessage(rawText: string): string {
  return rawText
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\bwww\.\S+/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export class DispatchNextLeadUseCase {
  constructor(
    private readonly repository: LeadRepositoryPort,
    private readonly whatsappGateway: WhatsAppGatewayPort,
    private readonly messageComposer: MessageComposerPort,
    private readonly config: DispatchConfig,
    private readonly nowProvider: () => Date = () => new Date(),
    private readonly randomFn: () => number = Math.random,
  ) {}

  async execute(): Promise<DispatchLeadOutcome> {
    const sender = await this.repository.getActiveSenderProfile(
      this.config.preferredSenderPhoneE164,
    );
    if (!sender) {
      return { status: 'NO_SENDER_PROFILE' };
    }

    const now = this.nowProvider();
    const gate = evaluateDispatchGate({
      sender,
      now,
      timeZone: this.config.timeZone,
    });

    if (!gate.allowed) {
      return {
        status: 'BLOCKED_BY_POLICY',
        reason: gate.reason,
        dailyLimit: gate.dailyLimit,
      };
    }

    const maxAttempts = (this.config.maxInvalidNumberSkips ?? 3) + 1;
    let skippedInvalidNumbers = 0;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const lead = await this.repository.getTopQualifiedLead();
      if (!lead || !lead.phoneE164) {
        return { status: 'QUEUE_EMPTY', skippedInvalidNumbers };
      }

      const check = await this.whatsappGateway.checkNumberStatus({
        session: sender.wahaSession,
        phoneE164: lead.phoneE164,
      });

      if (!check.exists || !check.chatId) {
        skippedInvalidNumbers += 1;
        await this.repository.markLeadInvalidNumber(lead.id);
        await this.repository.appendDispatchLog({
          leadId: lead.id,
          senderPhone: sender.phoneE164,
          direction: 'SYSTEM',
          eventType: 'NUMBER_NOT_ON_WHATSAPP',
          metadata: { phoneE164: lead.phoneE164 },
        });
        continue;
      }

      const rawComposed = await this.messageComposer.composeFirstOutreach({
        lead,
        senderPersonName: this.config.senderPersonName,
        studioName: this.config.studioName,
      });
      const safeMessage = sanitizeColdFirstMessage(rawComposed);

      const typingDurationMs = Math.floor(3200 + this.randomFn() * 2300);
      const sendResult = await this.whatsappGateway.sendHumanizedText({
        session: sender.wahaSession,
        chatId: check.chatId,
        text: safeMessage,
        typingDurationMs,
      });

      const sentAt = this.nowProvider();
      const nextAllowedSendAt = computeNextCooldownTimestamp(sentAt, this.randomFn);
      const newSentCount = gate.effectiveSentToday + 1;

      await this.repository.markLeadContacted({
        leadId: lead.id,
        senderPhoneE164: sender.phoneE164,
        messageText: safeMessage,
        contactedAt: sentAt,
      });

      await this.repository.updateSenderAfterDispatch({
        senderId: sender.id,
        sentTodayDate: gate.localDate,
        sentTodayCount: newSentCount,
        nextAllowedSendAt,
      });

      await this.repository.appendDispatchLog({
        leadId: lead.id,
        senderPhone: sender.phoneE164,
        direction: 'OUTBOUND',
        eventType: 'FIRST_OUTREACH_SENT',
        messageContent: safeMessage,
        metadata: {
          chatId: check.chatId,
          wahaMessageId: sendResult.messageId,
          nextAllowedSendAt: nextAllowedSendAt.toISOString(),
        },
      });

      return {
        status: 'SENT',
        leadId: lead.id,
        businessName: lead.businessName,
        recipientPhoneE164: lead.phoneE164,
        senderPhoneE164: sender.phoneE164,
        sentTodayCount: newSentCount,
        dailyLimit: gate.dailyLimit,
        nextAllowedSendAt: nextAllowedSendAt.toISOString(),
        skippedInvalidNumbers,
      };
    }

    return { status: 'QUEUE_EMPTY', skippedInvalidNumbers };
  }
}

