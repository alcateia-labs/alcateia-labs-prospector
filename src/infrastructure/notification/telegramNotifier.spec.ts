import { describe, expect, it, vi } from "vitest";
import { escapeTelegramHtml, TelegramNotifier } from "./telegramNotifier.js";
import type { Lead } from "../../domain/entities/types.js";

const sampleLead: Lead = {
  id: "lead-1",
  placeId: "place-1",
  businessName: "Odonto & Cia <Curitiba>",
  niche: "Clínica Odontológica",
  city: "Curitiba",
  state: "PR",
  formattedAddress: "Curitiba, PR",
  phoneRaw: "(41) 99888-7766",
  phoneE164: "+5541998887766",
  hasWhatsapp: true,
  rating: 3.4,
  reviewCount: 48,
  websiteUrl: null,
  digitalPresence: "NO_WEBSITE",
  leadScore: 92,
  mapsUrl: "https://maps.google.com/?cid=1",
  status: "REPLIED",
  contactedByPhone: "+554195235132",
  firstMessageText: "Oi pessoal!",
  contactedAt: new Date(),
  repliedAt: new Date(),
  firstReplyText: "Como funciona?",
  searchTargetId: "target-1",
};

describe("TelegramNotifier", () => {
  it("escapes HTML special characters safely", () => {
    expect(escapeTelegramHtml('A & B <script>"ok"</script>')).toBe(
      "A &amp; B &lt;script&gt;&quot;ok&quot;&lt;/script&gt;",
    );
  });

  it("sends formatted lead alert with wa.me deep link to Telegram Bot API", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true }),
    });

    const notifier = new TelegramNotifier(
      "12345:BOT_TOKEN",
      "-100999",
      fetchMock as unknown as typeof fetch,
    );

    await notifier.notifyLeadReplied({
      lead: sampleLead,
      replyText: "Oi! Quanto custa <mais ou menos>?",
    });

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.telegram.org/bot12345:BOT_TOKEN/sendMessage");

    const body = JSON.parse(init.body as string) as {
      chat_id: string;
      text: string;
    };
    expect(body.chat_id).toBe("-100999");
    expect(body.text).toContain("Odonto &amp; Cia &lt;Curitiba&gt;");
    expect(body.text).toContain("https://wa.me/5541998887766");
    expect(body.text).toContain("Quanto custa &lt;mais ou menos&gt;?");
  });
});
