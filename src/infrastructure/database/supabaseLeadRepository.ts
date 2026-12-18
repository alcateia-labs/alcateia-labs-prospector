import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  DigitalPresence,
  Lead,
  LeadStatus,
  NewLeadRecord,
  SearchTarget,
  SenderProfile,
} from "../../domain/entities/types.js";
import type { LeadRepositoryPort } from "../../domain/ports/ports.js";

interface SearchTargetRow {
  id: string;
  niche: string;
  city: string;
  state: string;
  min_reviews: number;
  max_rating: number | null;
  is_active: boolean;
  next_page_token: string | null;
  last_searched_at: string | null;
}

interface LeadRow {
  id: string;
  place_id: string;
  business_name: string;
  niche: string;
  city: string;
  state: string;
  formatted_address: string | null;
  phone_raw: string | null;
  phone_e164: string | null;
  has_whatsapp: boolean | null;
  rating: number | null;
  review_count: number;
  website_url: string | null;
  digital_presence: DigitalPresence;
  lead_score: number;
  maps_url: string | null;
  status: LeadStatus;
  contacted_by_phone: string | null;
  first_message_text: string | null;
  contacted_at: string | null;
  replied_at: string | null;
  first_reply_text: string | null;
  search_target_id: string | null;
}

interface SenderProfileRow {
  id: string;
  phone_e164: string;
  label: string;
  waha_session: string;
  warmup_started_at: string;
  daily_cap_override: number | null;
  sent_today_count: number;
  sent_today_date: string;
  next_allowed_send_at: string | null;
  is_active: boolean;
}

function mapLeadRow(row: LeadRow): Lead {
  return {
    id: row.id,
    placeId: row.place_id,
    businessName: row.business_name,
    niche: row.niche,
    city: row.city,
    state: row.state,
    formattedAddress: row.formatted_address,
    phoneRaw: row.phone_raw,
    phoneE164: row.phone_e164,
    hasWhatsapp: row.has_whatsapp,
    rating: row.rating !== null ? Number(row.rating) : null,
    reviewCount: row.review_count,
    websiteUrl: row.website_url,
    digitalPresence: row.digital_presence,
    leadScore: row.lead_score,
    mapsUrl: row.maps_url,
    status: row.status,
    contactedByPhone: row.contacted_by_phone,
    firstMessageText: row.first_message_text,
    contactedAt: row.contacted_at ? new Date(row.contacted_at) : null,
    repliedAt: row.replied_at ? new Date(row.replied_at) : null,
    firstReplyText: row.first_reply_text,
    searchTargetId: row.search_target_id,
  };
}

function mapSenderRow(row: SenderProfileRow): SenderProfile {
  return {
    id: row.id,
    phoneE164: row.phone_e164,
    label: row.label,
    wahaSession: row.waha_session,
    warmupStartedAt: row.warmup_started_at,
    dailyCapOverride: row.daily_cap_override,
    sentTodayCount: row.sent_today_count,
    sentTodayDate: row.sent_today_date,
    nextAllowedSendAt: row.next_allowed_send_at
      ? new Date(row.next_allowed_send_at)
      : null,
    isActive: row.is_active,
  };
}

export class SupabaseLeadRepository implements LeadRepositoryPort {
  constructor(
    private readonly supabase: SupabaseClient,
    private readonly defaultWahaSession: string = "default",
  ) {}

  async getNextActiveSearchTarget(): Promise<SearchTarget | null> {
    const { data, error } = await this.supabase
      .from("search_targets")
      .select("*")
      .eq("is_active", true)
      .order("last_searched_at", { ascending: true, nullsFirst: true })
      .limit(1)
      .maybeSingle();

    if (error) {
      throw new Error(`Failed to fetch search target: ${error.message}`);
    }
    if (!data) return null;

    const row = data as SearchTargetRow;
    return {
      id: row.id,
      niche: row.niche,
      city: row.city,
      state: row.state,
      minReviews: row.min_reviews,
      maxRating: row.max_rating !== null ? Number(row.max_rating) : null,
      isActive: row.is_active,
      nextPageToken: row.next_page_token,
      lastSearchedAt: row.last_searched_at
        ? new Date(row.last_searched_at)
        : null,
    };
  }

  async updateSearchTargetCursor(params: {
    targetId: string;
    nextPageToken: string | null;
    searchedAt: Date;
  }): Promise<void> {
    const { error } = await this.supabase
      .from("search_targets")
      .update({
        next_page_token: params.nextPageToken,
        last_searched_at: params.searchedAt.toISOString(),
      })
      .eq("id", params.targetId);

    if (error) {
      throw new Error(
        `Failed to update search target cursor: ${error.message}`,
      );
    }
  }

  async upsertDiscoveredLeads(
    leads: NewLeadRecord[],
  ): Promise<{ insertedOrUpdated: number }> {
    if (leads.length === 0) {
      return { insertedOrUpdated: 0 };
    }

    // Prevent colliding on phone_e164 with leads already registered in the database
    const candidatePhones = leads
      .map((l) => l.phoneE164)
      .filter((p): p is string => Boolean(p));

    const existingPhones = new Set<string>();
    if (candidatePhones.length > 0) {
      const { data: existingRows, error: phoneCheckError } = await this.supabase
        .from("leads")
        .select("phone_e164")
        .in("phone_e164", candidatePhones);

      if (phoneCheckError) {
        throw new Error(
          `Failed checking existing phones: ${phoneCheckError.message}`,
        );
      }

      for (const row of (existingRows ?? []) as Array<{
        phone_e164: string | null;
      }>) {
        if (row.phone_e164) {
          existingPhones.add(row.phone_e164);
        }
      }
    }

    const freshLeads = leads.filter(
      (lead) => !lead.phoneE164 || !existingPhones.has(lead.phoneE164),
    );

    if (freshLeads.length === 0) {
      return { insertedOrUpdated: 0 };
    }

    const rows = freshLeads.map((lead) => ({
      place_id: lead.placeId,
      business_name: lead.businessName,
      niche: lead.niche,
      city: lead.city,
      state: lead.state,
      formatted_address: lead.formattedAddress,
      phone_raw: lead.phoneRaw,
      phone_e164: lead.phoneE164,
      rating: lead.rating,
      review_count: lead.reviewCount,
      website_url: lead.websiteUrl,
      digital_presence: lead.digitalPresence,
      lead_score: lead.leadScore,
      maps_url: lead.mapsUrl,
      status: lead.status,
      search_target_id: lead.searchTargetId,
    }));

    // ignoreDuplicates: true ensures already-contacted or opted-out leads are NEVER reset
    const { data, error } = await this.supabase
      .from("leads")
      .upsert(rows, { onConflict: "place_id", ignoreDuplicates: true })
      .select("id");

    if (error) {
      throw new Error(`Failed upserting discovered leads: ${error.message}`);
    }

    return { insertedOrUpdated: data?.length ?? 0 };
  }

  async getActiveSenderProfile(
    preferredPhoneE164: string,
  ): Promise<SenderProfile | null> {
    const { data, error } = await this.supabase
      .from("sender_profiles")
      .select("*")
      .eq("phone_e164", preferredPhoneE164)
      .maybeSingle();

    if (error) {
      throw new Error(`Failed loading sender profile: ${error.message}`);
    }

    if (data) {
      const profile = mapSenderRow(data as SenderProfileRow);
      return profile.isActive ? profile : null;
    }

    // Auto-provision new sender chip with Day-1 warm-up ramp when WHATSAPP_SENDER_PHONE changes
    const { data: created, error: insertError } = await this.supabase
      .from("sender_profiles")
      .insert({
        phone_e164: preferredPhoneE164,
        label: `Auto-registrado (${preferredPhoneE164})`,
        waha_session: this.defaultWahaSession,
        is_active: true,
      })
      .select("*")
      .single();

    if (insertError) {
      throw new Error(
        `Failed auto-registering sender profile: ${insertError.message}`,
      );
    }

    return mapSenderRow(created as SenderProfileRow);
  }

  async tryLockDispatchSlot(params: {
    senderId: string;
    now: Date;
    lockUntil: Date;
  }): Promise<boolean> {
    const { data, error } = await this.supabase.rpc("try_lock_dispatch_slot", {
      p_sender_id: params.senderId,
      p_now: params.now.toISOString(),
      p_lock_until: params.lockUntil.toISOString(),
    });

    if (error) {
      throw new Error(`Failed locking dispatch slot: ${error.message}`);
    }

    return data === true;
  }

  async releaseDispatchSlot(params: {
    senderId: string;
    lockUntil: Date;
  }): Promise<void> {
    const { error } = await this.supabase.rpc("release_dispatch_slot", {
      p_sender_id: params.senderId,
      p_lock_until: params.lockUntil.toISOString(),
    });

    if (error) {
      throw new Error(`Failed releasing dispatch slot: ${error.message}`);
    }
  }

  async registerDispatch(params: {
    senderId: string;
    localDate: string;
    nextAllowedSendAt: Date;
  }): Promise<number> {
    const { data, error } = await this.supabase.rpc("register_dispatch", {
      p_sender_id: params.senderId,
      p_local_date: params.localDate,
      p_next_allowed: params.nextAllowedSendAt.toISOString(),
    });

    if (error) {
      throw new Error(`Failed registering dispatch: ${error.message}`);
    }

    return Number(data);
  }

  async claimDailyGoalAlert(params: {
    senderId: string;
    localDate: string;
  }): Promise<boolean> {
    const { data, error } = await this.supabase.rpc("claim_daily_goal_alert", {
      p_sender_id: params.senderId,
      p_local_date: params.localDate,
    });

    if (error) {
      throw new Error(`Failed claiming daily goal alert: ${error.message}`);
    }

    return data === true;
  }

  async releaseDailyGoalAlert(params: {
    senderId: string;
    localDate: string;
  }): Promise<void> {
    const { error } = await this.supabase.rpc("release_daily_goal_alert", {
      p_sender_id: params.senderId,
      p_local_date: params.localDate,
    });

    if (error) {
      throw new Error(`Failed releasing daily goal alert: ${error.message}`);
    }
  }

  async getTopQualifiedLead(): Promise<Lead | null> {
    const { data, error } = await this.supabase
      .from("leads")
      .select("*")
      .eq("status", "QUALIFIED")
      .not("phone_e164", "is", null)
      .order("lead_score", { ascending: false })
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (error) {
      throw new Error(`Failed fetching top qualified lead: ${error.message}`);
    }

    return data ? mapLeadRow(data as LeadRow) : null;
  }

  async markLeadInvalidNumber(leadId: string): Promise<void> {
    const { error } = await this.supabase
      .from("leads")
      .update({
        status: "INVALID_NUMBER",
        has_whatsapp: false,
      })
      .eq("id", leadId);

    if (error) {
      throw new Error(`Failed marking lead invalid number: ${error.message}`);
    }
  }

  async markLeadContacted(params: {
    leadId: string;
    senderPhoneE164: string;
    messageText: string;
    contactedAt: Date;
  }): Promise<void> {
    const { error } = await this.supabase
      .from("leads")
      .update({
        status: "CONTACTED",
        has_whatsapp: true,
        contacted_by_phone: params.senderPhoneE164,
        first_message_text: params.messageText,
        contacted_at: params.contactedAt.toISOString(),
      })
      .eq("id", params.leadId);

    if (error) {
      throw new Error(`Failed marking lead contacted: ${error.message}`);
    }
  }

  async findContactedLeadByPhoneVariants(
    phoneVariantsE164: string[],
  ): Promise<Lead | null> {
    const { data, error } = await this.supabase
      .from("leads")
      .select("*")
      .eq("status", "CONTACTED")
      .in("phone_e164", phoneVariantsE164)
      .order("contacted_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      throw new Error(
        `Failed finding contacted lead by phone: ${error.message}`,
      );
    }

    return data ? mapLeadRow(data as LeadRow) : null;
  }

  async markLeadReplied(params: {
    leadId: string;
    replyText: string;
    repliedAt: Date;
  }): Promise<void> {
    const { error } = await this.supabase
      .from("leads")
      .update({
        status: "REPLIED",
        first_reply_text: params.replyText,
        replied_at: params.repliedAt.toISOString(),
      })
      .eq("id", params.leadId);

    if (error) {
      throw new Error(`Failed marking lead replied: ${error.message}`);
    }
  }

  async markLeadOptedOut(params: {
    leadId: string;
    replyText: string;
    repliedAt: Date;
  }): Promise<void> {
    const { error } = await this.supabase
      .from("leads")
      .update({
        status: "OPTED_OUT",
        first_reply_text: params.replyText,
        replied_at: params.repliedAt.toISOString(),
      })
      .eq("id", leadIdFrom(params));

    if (error) {
      throw new Error(`Failed marking lead opted out: ${error.message}`);
    }
  }

  async appendDispatchLog(params: {
    leadId: string;
    senderPhone?: string | null;
    direction: "OUTBOUND" | "INBOUND" | "SYSTEM";
    eventType: string;
    messageContent?: string | null;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    const { error } = await this.supabase.from("dispatch_logs").insert({
      lead_id: params.leadId,
      sender_phone: params.senderPhone ?? null,
      direction: params.direction,
      event_type: params.eventType,
      message_content: params.messageContent ?? null,
      metadata: params.metadata ?? {},
    });

    if (error) {
      throw new Error(`Failed appending dispatch log: ${error.message}`);
    }
  }
}

function leadIdFrom(params: { leadId: string }): string {
  return params.leadId;
}
