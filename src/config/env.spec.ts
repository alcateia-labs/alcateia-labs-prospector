import { describe, expect, it } from 'vitest';
import { parseEnv } from './env.js';

const validBaseEnv: Record<string, string> = {
  CRON_SECRET: 'super-secret-cron-token-12345',
  WEBHOOK_SECRET: 'super-secret-webhook-token-12345',
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.valid-key',
  GOOGLE_PLACES_API_KEY: 'AIzaSyValidGoogleKey123',
  WAHA_BASE_URL: 'https://waha.example.com',
  TELEGRAM_BOT_TOKEN: '123456789:ABCDEFG_valid_token',
  TELEGRAM_CHAT_ID: '-100987654321',
};

describe('parseEnv', () => {
  it('applies Alcateia Labs defaults when optional settings are omitted', () => {
    const parsed = parseEnv(validBaseEnv);

    expect(parsed.WHATSAPP_SENDER_PHONE).toBe('+554195235132');
    expect(parsed.SENDER_PERSON_NAME).toBe('Rafael');
    expect(parsed.STUDIO_NAME).toBe('Alcateia Labs');
    expect(parsed.GEMINI_MODEL).toBe('gemini-2.5-flash');
    expect(parsed.WAHA_SESSION).toBe('default');
    expect(parsed.TIMEZONE).toBe('America/Sao_Paulo');
  });

  it('allows overriding sender phone with another Brazilian E.164 number', () => {
    const parsed = parseEnv({
      ...validBaseEnv,
      WHATSAPP_SENDER_PHONE: '+5541998887766',
      SENDER_PERSON_NAME: 'Equipe Comercial',
    });

    expect(parsed.WHATSAPP_SENDER_PHONE).toBe('+5541998887766');
    expect(parsed.SENDER_PERSON_NAME).toBe('Equipe Comercial');
  });

  it('throws descriptive error when required variables or phone format are invalid', () => {
    expect(() =>
      parseEnv({
        ...validBaseEnv,
        WHATSAPP_SENDER_PHONE: '4195235132',
        CRON_SECRET: 'short',
      }),
    ).toThrow(/Invalid environment configuration/);
  });
});

