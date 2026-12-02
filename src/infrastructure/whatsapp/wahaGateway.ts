import type {
  WhatsAppCheckResult,
  WhatsAppGatewayPort,
} from '../../domain/ports/ports.js';

interface WahaCheckExistsResponse {
  numberExists?: boolean;
  chatId?: string;
}

interface WahaSendTextResponse {
  id?: string | { id?: string; _serialized?: string };
}

export class WahaWhatsAppGateway implements WhatsAppGatewayPort {
  private readonly baseUrl: string;

  constructor(
    options: {
      baseUrl: string;
      apiKey?: string | undefined;
    },
    private readonly fetchFn: typeof fetch = fetch,
    private readonly sleepFn: (ms: number) => Promise<void> = (ms) =>
      new Promise((resolve) => setTimeout(resolve, ms)),
  ) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.apiKey = options.apiKey?.trim();
  }

  private readonly apiKey?: string | undefined;

  private buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.apiKey) {
      headers['X-Api-Key'] = this.apiKey;
    }
    return headers;
  }

  async checkNumberStatus(params: {
    session: string;
    phoneE164: string;
  }): Promise<WhatsAppCheckResult> {
    const digitsOnly = params.phoneE164.replace(/\D/g, '');
    const url = `${this.baseUrl}/api/contacts/check-exists?phone=${encodeURIComponent(digitsOnly)}&session=${encodeURIComponent(params.session)}`;

    const response = await this.fetchFn(url, {
      method: 'GET',
      headers: this.buildHeaders(),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`WAHA check-exists failed (${response.status}): ${errText.slice(0, 200)}`);
    }

    const data = (await response.json()) as WahaCheckExistsResponse;
    const exists = Boolean(data.numberExists);

    return {
      exists,
      chatId: exists ? (data.chatId ?? `${digitsOnly}@c.us`) : null,
    };
  }

  async sendHumanizedText(params: {
    session: string;
    chatId: string;
    text: string;
    typingDurationMs: number;
  }): Promise<{ messageId: string | null }> {
    const headers = this.buildHeaders();

    // Best-effort typing simulation (does not abort send if engine ignores typing indicator)
    await this.fetchFn(`${this.baseUrl}/api/startTyping`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ session: params.session, chatId: params.chatId }),
    }).catch(() => undefined);

    if (params.typingDurationMs > 0) {
      await this.sleepFn(params.typingDurationMs);
    }

    await this.fetchFn(`${this.baseUrl}/api/stopTyping`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ session: params.session, chatId: params.chatId }),
    }).catch(() => undefined);

    const response = await this.fetchFn(`${this.baseUrl}/api/sendText`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        session: params.session,
        chatId: params.chatId,
        text: params.text,
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`WAHA sendText failed (${response.status}): ${errText.slice(0, 200)}`);
    }

    const payload = (await response.json()) as WahaSendTextResponse;
    const rawId = payload.id;
    const messageId =
      typeof rawId === 'string'
        ? rawId
        : (rawId?._serialized ?? rawId?.id ?? null);

    return { messageId };
  }
}

