-- ============================================================================
-- Alcateia Labs — Prospector Initial Database Schema (Supabase / PostgreSQL)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Matriz parametrizável de buscas em todo o Brasil
CREATE TABLE IF NOT EXISTS public.search_targets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  niche TEXT NOT NULL,
  city TEXT NOT NULL,
  state CHAR(2) NOT NULL,
  min_reviews INTEGER NOT NULL DEFAULT 5 CHECK (min_reviews >= 0),
  max_rating NUMERIC(2, 1) CHECK (max_rating IS NULL OR (max_rating >= 1.0 AND max_rating <= 5.0)),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  next_page_token TEXT,
  last_searched_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_search_target_niche_city_state UNIQUE (niche, city, state)
);

-- 2. Base central deduplicada de oportunidades (Leads)
CREATE TABLE IF NOT EXISTS public.leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  place_id TEXT NOT NULL UNIQUE,
  business_name TEXT NOT NULL,
  niche TEXT NOT NULL,
  city TEXT NOT NULL,
  state CHAR(2) NOT NULL,
  formatted_address TEXT,
  phone_raw TEXT,
  phone_e164 TEXT UNIQUE,
  has_whatsapp BOOLEAN,
  rating NUMERIC(2, 1),
  review_count INTEGER NOT NULL DEFAULT 0,
  website_url TEXT,
  digital_presence TEXT NOT NULL CHECK (
    digital_presence IN ('NO_WEBSITE', 'SOCIAL_LINK_ONLY', 'INSECURE_HTTP', 'HAS_WEBSITE')
  ),
  lead_score INTEGER NOT NULL DEFAULT 0 CHECK (lead_score >= 0 AND lead_score <= 100),
  maps_url TEXT,
  status TEXT NOT NULL DEFAULT 'QUALIFIED' CHECK (
    status IN (
      'QUALIFIED',
      'DISQUALIFIED',
      'INVALID_NUMBER',
      'CONTACTED',
      'REPLIED',
      'OPTED_OUT',
      'CONVERTED'
    )
  ),
  contacted_by_phone TEXT,
  first_message_text TEXT,
  contacted_at TIMESTAMPTZ,
  replied_at TIMESTAMPTZ,
  first_reply_text TEXT,
  search_target_id UUID REFERENCES public.search_targets(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_leads_dispatch_queue
  ON public.leads (status, lead_score DESC, created_at ASC)
  WHERE status = 'QUALIFIED';

CREATE INDEX IF NOT EXISTS idx_leads_phone_e164
  ON public.leads (phone_e164);

-- 3. Perfis de chip remetente (permite trocar +55 41 9523-5132 sem alterar código)
CREATE TABLE IF NOT EXISTS public.sender_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_e164 TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL DEFAULT 'Comercial Principal Alcateia Labs',
  waha_session TEXT NOT NULL DEFAULT 'default',
  warmup_started_at DATE NOT NULL DEFAULT CURRENT_DATE,
  daily_cap_override INTEGER CHECK (daily_cap_override IS NULL OR daily_cap_override >= 0),
  sent_today_count INTEGER NOT NULL DEFAULT 0 CHECK (sent_today_count >= 0),
  sent_today_date DATE NOT NULL DEFAULT CURRENT_DATE,
  next_allowed_send_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Log auditável de disparos e respostas recebidas
CREATE TABLE IF NOT EXISTS public.dispatch_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID REFERENCES public.leads(id) ON DELETE CASCADE,
  sender_phone TEXT,
  direction TEXT NOT NULL CHECK (direction IN ('OUTBOUND', 'INBOUND', 'SYSTEM')),
  event_type TEXT NOT NULL,
  message_content TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_dispatch_logs_lead_id
  ON public.dispatch_logs (lead_id, created_at DESC);

-- Trigger automática de updated_at
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_search_targets_updated_at ON public.search_targets;
CREATE TRIGGER trg_search_targets_updated_at
  BEFORE UPDATE ON public.search_targets
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_leads_updated_at ON public.leads;
CREATE TRIGGER trg_leads_updated_at
  BEFORE UPDATE ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_sender_profiles_updated_at ON public.sender_profiles;
CREATE TRIGGER trg_sender_profiles_updated_at
  BEFORE UPDATE ON public.sender_profiles
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- ============================================================================
-- SEED INICIAL PARAMETRIZÁVEL
-- ============================================================================

INSERT INTO public.sender_profiles (phone_e164, label, waha_session, warmup_started_at, is_active)
VALUES ('+554195235132', 'Alcateia Labs Principal', 'default', CURRENT_DATE, TRUE)
ON CONFLICT (phone_e164) DO NOTHING;

INSERT INTO public.search_targets (niche, city, state, min_reviews, is_active)
VALUES
  ('Clínica Odontológica', 'Curitiba', 'PR', 8, TRUE),
  ('Clínica de Estética', 'Curitiba', 'PR', 8, TRUE),
  ('Escritório de Advocacia', 'Curitiba', 'PR', 5, TRUE),
  ('Clínica Odontológica', 'Joinville', 'SC', 8, TRUE),
  ('Clínica Veterinária', 'Campinas', 'SP', 10, TRUE),
  ('Fisioterapia e Pilates', 'Belo Horizonte', 'MG', 8, TRUE)
ON CONFLICT (niche, city, state) DO NOTHING;

