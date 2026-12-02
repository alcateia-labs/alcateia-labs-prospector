import type { IncomingWhatsAppMessage } from "../../application/use-cases/handleIncomingReplyUseCase.js";

interface WahaWebhookEnvelope {
  event?: string;
  payload?: {
    id?: string;
    from?: string;
    fromMe?: boolean;
    body?: string;
    _data?: {
      Info?: {
        SenderAlt?: string;
      };
    };
  };
}

export function parseWahaWebhookPayload(
  rawBody: unknown,
): IncomingWhatsAppMessage | null {
  if (!rawBody || typeof rawBody !== "object") {
    return null;
  }

  const envelope = rawBody as WahaWebhookEnvelope;
  if (envelope.event && envelope.event !== "message") {
    return null;
  }

  const payload = envelope.payload;
  if (!payload || typeof payload !== "object") {
    return null;
  }

  // Handle WhatsApp LID JIDs by preferring SenderAlt phone JID when WAHA NOWEB provides it
  const rawFrom =
    payload.from?.endsWith("@lid") && payload._data?.Info?.SenderAlt
      ? payload._data.Info.SenderAlt
      : payload.from;

  if (!rawFrom || typeof rawFrom !== "string") {
    return null;
  }

  return {
    fromJid: rawFrom,
    fromMe: Boolean(payload.fromMe),
    body: typeof payload.body === "string" ? payload.body : "",
    messageId: typeof payload.id === "string" ? payload.id : null,
  };
}
