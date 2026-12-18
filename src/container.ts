import { createClient, type SupabaseClientOptions } from '@supabase/supabase-js';
import { parseEnv, type AppEnv } from './config/env.js';
import { DiscoverLeadsUseCase } from './application/use-cases/discoverLeadsUseCase.js';
import { DispatchNextLeadUseCase } from './application/use-cases/dispatchNextLeadUseCase.js';
import { HandleIncomingReplyUseCase } from './application/use-cases/handleIncomingReplyUseCase.js';
import { SupabaseLeadRepository } from './infrastructure/database/supabaseLeadRepository.js';
import { GooglePlacesProvider } from './infrastructure/google/googlePlacesProvider.js';
import { GeminiMessageComposer } from './infrastructure/ai/geminiMessageComposer.js';
import { WahaWhatsAppGateway } from './infrastructure/whatsapp/wahaGateway.js';
import { DiscordNotifier } from './infrastructure/notification/discordNotifier.js';

export interface ProspectorContainer {
  env: AppEnv;
  /** null quando GOOGLE_PLACES_API_KEY não está configurada (modo lista manual). */
  discoverLeadsUseCase: DiscoverLeadsUseCase | null;
  dispatchNextLeadUseCase: DispatchNextLeadUseCase;
  handleIncomingReplyUseCase: HandleIncomingReplyUseCase;
}

export function buildContainer(
  rawEnv: Record<string, string | undefined> = process.env,
): ProspectorContainer {
  const env = parseEnv(rawEnv);

  // Node 20 compatibility: @supabase/supabase-js initializes RealtimeClient eagerly
  // even when only PostgREST is used; provide globalThis.WebSocket or a safe no-op stub.
  type RealtimeTransport = NonNullable<
    NonNullable<SupabaseClientOptions<'public'>['realtime']>['transport']
  >;
  const wsTransport = (
    typeof globalThis.WebSocket !== 'undefined'
      ? globalThis.WebSocket
      : class NoopWebSocket {}
  ) as unknown as RealtimeTransport;

  const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    realtime: { transport: wsTransport },
  });

  const repository = new SupabaseLeadRepository(supabase, env.WAHA_SESSION);
  const whatsappGateway = new WahaWhatsAppGateway({
    baseUrl: env.WAHA_BASE_URL,
    apiKey: env.WAHA_API_KEY,
  });
  const messageComposer = new GeminiMessageComposer({
    apiKey: env.GEMINI_API_KEY,
    model: env.GEMINI_MODEL,
  });
  const humanNotifier = new DiscordNotifier(env.DISCORD_WEBHOOK_URL);

  return {
    env,
    discoverLeadsUseCase: env.GOOGLE_PLACES_API_KEY
      ? new DiscoverLeadsUseCase(new GooglePlacesProvider(env.GOOGLE_PLACES_API_KEY), repository)
      : null,
    dispatchNextLeadUseCase: new DispatchNextLeadUseCase(
      repository,
      whatsappGateway,
      messageComposer,
      {
        preferredSenderPhoneE164: env.WHATSAPP_SENDER_PHONE,
        senderPersonName: env.SENDER_PERSON_NAME,
        studioName: env.STUDIO_NAME,
        timeZone: env.TIMEZONE,
      },
      undefined,
      undefined,
      humanNotifier,
    ),
    handleIncomingReplyUseCase: new HandleIncomingReplyUseCase(repository, humanNotifier),
  };
}
