import { describe, expect, it } from "vitest";
import { parseWahaWebhookPayload } from "./wahaWebhookParser.js";

describe("parseWahaWebhookPayload", () => {
  it("parses standard WAHA message webhook event", () => {
    const parsed = parseWahaWebhookPayload({
      event: "message",
      session: "default",
      payload: {
        id: "false_5541998887766@c.us_AAA",
        from: "5541998887766@c.us",
        fromMe: false,
        body: "Oi, quero saber mais!",
      },
    });

    expect(parsed).toEqual({
      fromJid: "5541998887766@c.us",
      fromMe: false,
      body: "Oi, quero saber mais!",
      messageId: "false_5541998887766@c.us_AAA",
    });
  });

  it("resolves @lid sender using NOWEB SenderAlt phone JID when available", () => {
    const parsed = parseWahaWebhookPayload({
      event: "message",
      payload: {
        from: "192837465@lid",
        fromMe: false,
        body: "Olá!",
        _data: {
          Info: {
            SenderAlt: "5541998887766@s.whatsapp.net",
          },
        },
      },
    });

    expect(parsed?.fromJid).toBe("5541998887766@s.whatsapp.net");
  });

  it("returns null for non-message session status events or invalid bodies", () => {
    expect(
      parseWahaWebhookPayload({ event: "session.status", payload: {} }),
    ).toBeNull();
    expect(parseWahaWebhookPayload(null)).toBeNull();
  });
});
