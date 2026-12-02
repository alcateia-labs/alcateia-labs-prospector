-- ============================================================================
-- Modo lista manual: permite cadastrar leads à mão no Table Editor do Supabase
-- sem precisar do Google Places. Basta preencher nome, nicho, cidade, UF e
-- telefone (phone_e164 no formato +55DDDNUMERO). O resto tem valor padrão.
-- ============================================================================

ALTER TABLE public.leads
  ALTER COLUMN place_id SET DEFAULT ('manual-' || gen_random_uuid()::text),
  ALTER COLUMN digital_presence SET DEFAULT 'NO_WEBSITE',
  ALTER COLUMN lead_score SET DEFAULT 50;

-- Exemplo:
-- INSERT INTO public.leads (business_name, niche, city, state, phone_e164)
-- VALUES ('Clínica Exemplo', 'Clínica Odontológica', 'Curitiba', 'PR', '+5541999999999');
