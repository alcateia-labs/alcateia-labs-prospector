import type {
  Lead,
  NewLeadRecord,
  PlaceCandidate,
  SearchTarget,
  SenderProfile,
} from '../entities/types.js';

export interface DiscoveryPageResult {
  places: PlaceCandidate[];
  nextPageToken: string | null;
}

export interface LeadDiscoveryPort {
  searchPlaces(params: {
    query: string;
    pageToken?: string | null;
  }): Promise<DiscoveryPageResult>;
}

export interface LeadRepositoryPort {
  getNextActiveSearchTarget(): Promise<SearchTarget | null>;
  updateSearchTargetCursor(params: {
    targetId: string;
    nextPageToken: string | null;
    searchedAt: Date;
  }): Promise<void>;
  upsertDiscoveredLeads(leads: NewLeadRecord[]): Promise<{ insertedOrUpdated: number }>;

  getActiveSenderProfile(preferredPhoneE164: string): Promise<SenderProfile | null>;
  /**
   * Tenta ocupar o número para um envio. Atômico no banco: com várias máquinas
   * usando o mesmo número, só uma recebe true enquanto o cooldown não vencer.
   */
  tryLockDispatchSlot(params: {
    senderId: string;
    now: Date;
    lockUntil: Date;
  }): Promise<boolean>;
  /** Libera a trava quando nada foi enviado. */
  releaseDispatchSlot(params: { senderId: string; lockUntil: Date }): Promise<void>;
  /** Soma 1 no contador do dia e agenda o próximo envio. Devolve o total enviado hoje. */
  registerDispatch(params: {
    senderId: string;
    localDate: string;
    nextAllowedSendAt: Date;
  }): Promise<number>;
  /** true só para a primeira chamada do dia: garante um único alerta de meta por dia. */
  claimDailyGoalAlert(params: { senderId: string; localDate: string }): Promise<boolean>;
  /** Desfaz o claim se o alerta não pôde ser entregue. */
  releaseDailyGoalAlert(params: { senderId: string; localDate: string }): Promise<void>;

  getTopQualifiedLead(): Promise<Lead | null>;
  markLeadInvalidNumber(leadId: string): Promise<void>;
  markLeadContacted(params: {
    leadId: string;
    senderPhoneE164: string;
    messageText: string;
    contactedAt: Date;
  }): Promise<void>;

  findContactedLeadByPhoneVariants(phoneVariantsE164: string[]): Promise<Lead | null>;
  markLeadReplied(params: {
    leadId: string;
    replyText: string;
    repliedAt: Date;
  }): Promise<void>;
  markLeadOptedOut(params: {
    leadId: string;
    replyText: string;
    repliedAt: Date;
  }): Promise<void>;

  appendDispatchLog(params: {
    leadId: string;
    senderPhone?: string | null;
    direction: 'OUTBOUND' | 'INBOUND' | 'SYSTEM';
    eventType: string;
    messageContent?: string | null;
    metadata?: Record<string, unknown>;
  }): Promise<void>;
}

export interface WhatsAppCheckResult {
  exists: boolean;
  chatId: string | null;
}

export interface WhatsAppGatewayPort {
  checkNumberStatus(params: {
    session: string;
    phoneE164: string;
  }): Promise<WhatsAppCheckResult>;
  sendHumanizedText(params: {
    session: string;
    chatId: string;
    text: string;
    typingDurationMs: number;
  }): Promise<{ messageId: string | null }>;
}

export interface MessageComposerPort {
  composeFirstOutreach(params: {
    lead: Lead;
    senderPersonName: string;
    studioName: string;
  }): Promise<string>;
}

export interface HumanNotifierPort {
  notifyLeadReplied(params: {
    lead: Lead;
    replyText: string;
  }): Promise<void>;
}


export interface DailyGoalNotifierPort {
  notifyDailyGoalReached(params: {
    senderPhoneE164: string;
    localDate: string;
    sentTodayCount: number;
    dailyLimit: number;
  }): Promise<void>;
}
