import { describe, expect, it, vi } from "vitest";
import {
  buildFallbackHumanMessage,
  GeminiMessageComposer,
} from "./geminiMessageComposer.js";
import type { Lead } from "../../domain/entities/types.js";

const sampleLead: Lead = {
  id: "lead-1",
  placeId: "place-1",
  businessName: "Odonto Max",
  niche: "Clínica Odontológica",
  city: "Curitiba",
  state: "PR",
  formattedAddress: "Curitiba, PR",
  phoneRaw: "(41) 99888-7766",
  phoneE164: "+5541998887766",
  hasWhatsapp: true,
  rating: 3.8,
  reviewCount: 48,
  websiteUrl: null,
  digitalPresence: "NO_WEBSITE",
  leadScore: 90,
  mapsUrl: "https://maps.google.com/?cid=1",
  status: "QUALIFIED",
  contactedByPhone: null,
  firstMessageText: null,
  contactedAt: null,
  repliedAt: null,
  firstReplyText: null,
  searchTargetId: "target-1",
};

describe("GeminiMessageComposer", () => {
  it("uses Gemini API output when key is present and response is valid", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: "Oi pessoal da Odonto Max! Aqui é o Rafael, da Alcateia Labs. Vi que vocês têm 48 avaliações em Curitiba mas ainda estão sem site próprio — posso te mandar uma prévia rápida sem compromisso?",
                },
              ],
            },
          },
        ],
      }),
    });

    const composer = new GeminiMessageComposer(
      { apiKey: "gemini-valid-key", model: "gemini-2.5-flash" },
      fetchMock as unknown as typeof fetch,
    );

    const message = await composer.composeFirstOutreach({
      lead: sampleLead,
      senderPersonName: "Rafael",
      studioName: "Alcateia Labs",
    });

    expect(message).toContain("Odonto Max");
    expect(message).not.toMatch(/https?:\/\//);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("falls back seamlessly to human templates when API key is missing or Gemini returns 429", async () => {
    const fetchFailing = vi.fn().mockResolvedValue({ ok: false, status: 429 });
    const composer = new GeminiMessageComposer(
      { apiKey: "gemini-key" },
      fetchFailing as unknown as typeof fetch,
    );

    const message = await composer.composeFirstOutreach({
      lead: { ...sampleLead, digitalPresence: "SOCIAL_LINK_ONLY" },
      senderPersonName: "Rafael",
      studioName: "Alcateia Labs",
    });

    expect(message).toContain("Odonto Max");
    expect(message).toContain("Alcateia Labs");
    expect(message).toContain("rede social");
  });

  it("generates varied deterministic fallback templates without links", () => {
    const msg0 = buildFallbackHumanMessage({
      lead: sampleLead,
      senderPersonName: "Rafael",
      studioName: "Alcateia Labs",
      variantSeed: 0,
    });
    const msg1 = buildFallbackHumanMessage({
      lead: sampleLead,
      senderPersonName: "Rafael",
      studioName: "Alcateia Labs",
      variantSeed: 1,
    });

    expect(msg0).not.toBe(msg1);
    expect(msg0).not.toMatch(/https?:\/\//);
  });
});
