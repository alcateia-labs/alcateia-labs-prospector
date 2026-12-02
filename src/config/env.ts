import { z } from 'zod';

const envSchema = z.object({
  CRON_SECRET: z.string().min(16, 'CRON_SECRET must have at least 16 characters'),
  WEBHOOK_SECRET: z.string().min(16, 'WEBHOOK_SECRET must have at least 16 characters'),
  SUPABASE_URL: z.string().url('SUPABASE_URL must be a valid URL'),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20, 'SUPABASE_SERVICE_ROLE_KEY is required'),
  // Opcional: sem a chave, a busca automática no Google fica desligada e os leads
  // entram manualmente na tabela public.leads.
  GOOGLE_PLACES_API_KEY: z.string().min(10).optional(),
  GEMINI_API_KEY: z.string().min(10).optional(),
  GEMINI_MODEL: z.string().min(1).default('gemini-2.5-flash'),
  WHATSAPP_SENDER_PHONE: z
    .string()
    .regex(/^\+55\d{10,11}$/, 'WHATSAPP_SENDER_PHONE must be in E.164 format (+55...)')
    .default('+554195235132'),
  SENDER_PERSON_NAME: z.string().min(2).default('Rafael'),
  STUDIO_NAME: z.string().min(2).default('Alcateia Labs'),
  TIMEZONE: z.string().min(3).default('America/Sao_Paulo'),
  WAHA_BASE_URL: z.string().url('WAHA_BASE_URL must be a valid URL'),
  WAHA_API_KEY: z.string().optional(),
  WAHA_SESSION: z.string().min(1).default('default'),
  DISCORD_WEBHOOK_URL: z
    .string()
    .url('DISCORD_WEBHOOK_URL must be a valid URL')
    .regex(
      /^https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\//,
      'DISCORD_WEBHOOK_URL must be a Discord webhook URL',
    ),
});

export type AppEnv = z.infer<typeof envSchema>;

export function parseEnv(rawEnv: Record<string, string | undefined>): AppEnv {
  const result = envSchema.safeParse(rawEnv);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return result.data;
}

