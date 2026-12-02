import { describe, expect, it } from 'vitest';
import { buildContainer } from './container.js';

describe('buildContainer', () => {
  it('wires all use cases cleanly from validated environment variables', () => {
    const container = buildContainer({
      CRON_SECRET: 'cron-secret-token-valid-123',
      WEBHOOK_SECRET: 'webhook-secret-token-valid-123',
      SUPABASE_URL: 'https://test-project.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.valid-service-role',
      GOOGLE_PLACES_API_KEY: 'AIzaSyGooglePlacesKey123',
      WAHA_BASE_URL: 'https://waha.alcateialabs.com.br',
      TELEGRAM_BOT_TOKEN: '123456789:TelegramBotToken',
      TELEGRAM_CHAT_ID: '987654321',
    });

    expect(container.env.WHATSAPP_SENDER_PHONE).toBe('+554195235132');
    expect(container.discoverLeadsUseCase).toBeDefined();
    expect(container.dispatchNextLeadUseCase).toBeDefined();
    expect(container.handleIncomingReplyUseCase).toBeDefined();
  });
});

