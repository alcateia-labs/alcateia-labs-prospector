import { describe, expect, it, vi } from "vitest";
import { WahaWhatsAppGateway } from "./wahaGateway.js";

describe("WahaWhatsAppGateway", () => {
  it("checks number existence and returns canonical chatId from WAHA", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        numberExists: true,
        chatId: "554198887766@c.us",
      }),
    });

    const gateway = new WahaWhatsAppGateway(
      { baseUrl: "https://waha.example.com/", apiKey: "secret-waha" },
      fetchMock as unknown as typeof fetch,
    );

    const status = await gateway.checkNumberStatus({
      session: "default",
      phoneE164: "+5541998887766",
    });

    expect(status).toEqual({
      exists: true,
      chatId: "554198887766@c.us",
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://waha.example.com/api/contacts/check-exists?phone=5541998887766&session=default",
      expect.objectContaining({
        headers: expect.objectContaining({ "X-Api-Key": "secret-waha" }),
      }),
    );
  });

  it("simulates human typing before sending message via /api/sendText", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) }) // startTyping
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) }) // stopTyping
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          id: { _serialized: "true_5541998887766@c.us_ABC" },
        }),
      }); // sendText

    const sleepMock = vi.fn().mockResolvedValue(undefined);
    const gateway = new WahaWhatsAppGateway(
      { baseUrl: "https://waha.example.com" },
      fetchMock as unknown as typeof fetch,
      sleepMock,
    );

    const res = await gateway.sendHumanizedText({
      session: "default",
      chatId: "5541998887766@c.us",
      text: "Oi pessoal!",
      typingDurationMs: 3500,
    });

    expect(sleepMock).toHaveBeenCalledWith(3500);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(res).toEqual({ messageId: "true_5541998887766@c.us_ABC" });
  });
});
