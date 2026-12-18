import type {
  DailyGoalNotifierPort,
  LeadRepositoryPort,
  MessageComposerPort,
  WhatsAppGatewayPort,
} from '../../domain/ports/ports.js';
import type { SenderProfile } from '../../domain/entities/types.js';
import {
  computeNextCooldownTimestamp,
  evaluateDispatchGate,
  getZonedParts,
} from '../../domain/services/warmupPolicy.js';

export interface DispatchConfig {
  preferredSenderPhoneE164: string;
  senderPersonName: string;
  studioName: string;
  timeZone: string;
  maxInvalidNumberSkips?: number;
  /** Quanto tempo uma máquina segura o número enquanto envia (padrão 3 min). */
  dispatchLockMs?: number;
}

const DEFAULT_DISPATCH_LOCK_MS = 3 * 60 * 1000;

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
    private readonly dailyGoalNotifier: DailyGoalNotifierPort | null = null,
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
      if (gate.reason === 'DAILY_CAP_REACHED') {
        // Cobre o caso de o alerta ter falhado no envio que bateu a meta.
        await this.alertDailyGoalOnce({
          sender,
          localDate: getZonedParts(now, this.config.timeZone).localDate,
          sentTodayCount: sender.sentTodayCount,
          dailyLimit: gate.dailyLimit,
        });
      }
      return {
        status: 'BLOCKED_BY_POLICY',
        reason: gate.reason,
        dailyLimit: gate.dailyLimit,
      };
    }

    // Várias máquinas usam o mesmo número: o banco decide quem envia agora.
    const lockUntil = new Date(
      now.getTime() + (this.config.dispatchLockMs ?? DEFAULT_DISPATCH_LOCK_MS),
    );
    const locked = await this.repository.tryLockDispatchSlot({
      senderId: sender.id,
      now,
      lockUntil,
    });
    if (!locked) {
      return {
        status: 'BLOCKED_BY_POLICY',
        reason: 'COOLDOWN_ACTIVE',
        dailyLimit: gate.dailyLimit,
      };
    }

    let messageSent = false;
    try {
      const outcome = await this.dispatchWithLock(sender, gate, () => {
        messageSent = true;
      });
      if (!messageSent) {
        await this.repository.releaseDispatchSlot({ senderId: sender.id, lockUntil });
      }
      return outcome;
    } catch (error) {
      if (!messageSent) {
        await this.repository
          .releaseDispatchSlot({ senderId: sender.id, lockUntil })
          .catch(() => undefined);
      }
      throw error;
    }
  }

  private async dispatchWithLock(
    sender: SenderProfile,
    gate: { localDate: string; dailyLimit: number },
    onMessageSent: () => void,
  ): Promise<DispatchLeadOutcome> {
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
      onMessageSent();

      const sentAt = this.nowProvider();
      const nextAllowedSendAt = computeNextCooldownTimestamp(sentAt, this.randomFn);

      await this.repository.markLeadContacted({
        leadId: lead.id,
        senderPhoneE164: sender.phoneE164,
        messageText: safeMessage,
        contactedAt: sentAt,
      });

      const newSentCount = await this.repository.registerDispatch({
        senderId: sender.id,
        localDate: gate.localDate,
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

      if (newSentCount >= gate.dailyLimit) {
        await this.alertDailyGoalOnce({
          sender,
          localDate: gate.localDate,
          sentTodayCount: newSentCount,
          dailyLimit: gate.dailyLimit,
        });
      }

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

  /**
   * Avisa no Discord uma única vez por dia que a meta do número foi atingida.
   * Falha no aviso nunca derruba o disparo: o claim é devolvido e a próxima
   * rodada tenta de novo.
   */
  private async alertDailyGoalOnce(params: {
    sender: SenderProfile;
    localDate: string;
    sentTodayCount: number;
    dailyLimit: number;
  }): Promise<void> {
    if (!this.dailyGoalNotifier) return;
    const { sender, localDate } = params;

    try {
      const claimed = await this.repository.claimDailyGoalAlert({
        senderId: sender.id,
        localDate,
      });
      if (!claimed) return;
    } catch (error) {
      console.error('[prospector] não foi possível verificar o alerta de meta:', error);
      return;
    }

    try {
      await this.dailyGoalNotifier.notifyDailyGoalReached({
        senderPhoneE164: sender.phoneE164,
        localDate,
        sentTodayCount: params.sentTodayCount,
        dailyLimit: params.dailyLimit,
      });
    } catch (error) {
      console.error('[prospector] falha ao avisar a meta no Discord:', error);
      await this.repository
        .releaseDailyGoalAlert({ senderId: sender.id, localDate })
        .catch(() => undefined);
    }
  }
}
