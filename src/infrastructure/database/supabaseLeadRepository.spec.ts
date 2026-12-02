import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SupabaseLeadRepository } from "./supabaseLeadRepository.js";

describe("SupabaseLeadRepository", () => {
  it("filters already-stored phone_e164 numbers and uses ignoreDuplicates on place_id so contacted leads are never reset", async () => {
    const upsertSelectMock = vi.fn().mockResolvedValue({
      data: [{ id: "new-lead-id" }],
      error: null,
    });
    const upsertMock = vi.fn().mockReturnValue({ select: upsertSelectMock });
    const inMock = vi.fn().mockResolvedValue({
      data: [{ phone_e164: "+5541991111111" }],
      error: null,
    });

    const supabaseMock = {
      from: vi.fn((table: string) => {
        if (table === "leads") {
          return {
            select: vi.fn().mockReturnValue({ in: inMock }),
            upsert: upsertMock,
          };
        }
        throw new Error(`Unexpected table ${table}`);
      }),
    } as unknown as SupabaseClient;

    const repo = new SupabaseLeadRepository(supabaseMock);
    const result = await repo.upsertDiscoveredLeads([
      {
        placeId: "already-contacted-phone",
        businessName: "Clínica Antiga",
        niche: "Odonto",
        city: "Curitiba",
        state: "PR",
        formattedAddress: null,
        phoneRaw: "41991111111",
        phoneE164: "+5541991111111",
        rating: 4.2,
        reviewCount: 30,
        websiteUrl: null,
        digitalPresence: "NO_WEBSITE",
        leadScore: 85,
        mapsUrl: null,
        status: "QUALIFIED",
        searchTargetId: "target-1",
      },
      {
        placeId: "brand-new-place",
        businessName: "Clínica Nova",
        niche: "Odonto",
        city: "Curitiba",
        state: "PR",
        formattedAddress: null,
        phoneRaw: "41992222222",
        phoneE164: "+5541992222222",
        rating: 4.0,
        reviewCount: 40,
        websiteUrl: null,
        digitalPresence: "NO_WEBSITE",
        leadScore: 90,
        mapsUrl: null,
        status: "QUALIFIED",
        searchTargetId: "target-1",
      },
    ]);

    expect(upsertMock).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          place_id: "brand-new-place",
          phone_e164: "+5541992222222",
        }),
      ],
      { onConflict: "place_id", ignoreDuplicates: true },
    );
    expect(result).toEqual({ insertedOrUpdated: 1 });
  });

  it("auto-registers a new sender chip with fresh warm-up state when WHATSAPP_SENDER_PHONE changes", async () => {
    const maybeSingleMock = vi
      .fn()
      .mockResolvedValue({ data: null, error: null });
    const insertSingleMock = vi.fn().mockResolvedValue({
      data: {
        id: "sender-new",
        phone_e164: "+5541997776655",
        label: "Auto-registrado (+5541997776655)",
        waha_session: "chip2",
        warmup_started_at: "2026-12-02",
        daily_cap_override: null,
        sent_today_count: 0,
        sent_today_date: "2026-12-02",
        next_allowed_send_at: null,
        is_active: true,
      },
      error: null,
    });

    const supabaseMock = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({ maybeSingle: maybeSingleMock }),
        }),
        insert: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({ single: insertSingleMock }),
        }),
      }),
    } as unknown as SupabaseClient;

    const repo = new SupabaseLeadRepository(supabaseMock, "chip2");
    const profile = await repo.getActiveSenderProfile("+5541997776655");

    expect(profile).toMatchObject({
      id: "sender-new",
      phoneE164: "+5541997776655",
      wahaSession: "chip2",
      sentTodayCount: 0,
      isActive: true,
    });
  });
});
