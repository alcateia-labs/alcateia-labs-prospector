-- ============================================================================
-- Meta diária compartilhada + alerta no Discord + trava entre máquinas
--
-- Vários devs rodam o prospector na própria máquina usando o MESMO número de
-- WhatsApp. Estas funções fazem o Supabase ser o único juiz de:
--   1. quem pode enviar agora (trava curta, para duas máquinas não dispararem juntas);
--   2. quantas mensagens o número já enviou hoje (contador atômico);
--   3. se o alerta "meta do dia atingida" já foi enviado ao Discord hoje.
-- Rode este arquivo uma vez no SQL Editor do Supabase.
-- ============================================================================

ALTER TABLE public.sender_profiles
  ADD COLUMN IF NOT EXISTS daily_goal_alerted_date DATE;

-- 1. Trava de envio: só passa se o cooldown já venceu. Quem conseguir a trava
--    ocupa o número até p_lock_until (ou até registrar o envio).
CREATE OR REPLACE FUNCTION public.try_lock_dispatch_slot(
  p_sender_id UUID,
  p_now TIMESTAMPTZ,
  p_lock_until TIMESTAMPTZ
) RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
DECLARE
  v_locked BOOLEAN;
BEGIN
  UPDATE public.sender_profiles
     SET next_allowed_send_at = p_lock_until
   WHERE id = p_sender_id
     AND is_active
     AND (next_allowed_send_at IS NULL OR next_allowed_send_at <= p_now)
  RETURNING TRUE INTO v_locked;

  RETURN COALESCE(v_locked, FALSE);
END;
$$;

-- 2. Libera a trava quando nada foi enviado (fila vazia, número inválido, erro).
CREATE OR REPLACE FUNCTION public.release_dispatch_slot(
  p_sender_id UUID,
  p_lock_until TIMESTAMPTZ
) RETURNS VOID
LANGUAGE sql
AS $$
  UPDATE public.sender_profiles
     SET next_allowed_send_at = NULL
   WHERE id = p_sender_id
     AND next_allowed_send_at = p_lock_until;
$$;

-- 3. Registra um envio: soma 1 no contador do dia (zera se o dia virou) e
--    agenda o próximo envio. Devolve quantas mensagens o número já enviou hoje.
CREATE OR REPLACE FUNCTION public.register_dispatch(
  p_sender_id UUID,
  p_local_date DATE,
  p_next_allowed TIMESTAMPTZ
) RETURNS INTEGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_count INTEGER;
BEGIN
  UPDATE public.sender_profiles
     SET sent_today_count = CASE
           WHEN sent_today_date = p_local_date THEN sent_today_count + 1
           ELSE 1
         END,
         sent_today_date = p_local_date,
         next_allowed_send_at = p_next_allowed
   WHERE id = p_sender_id
  RETURNING sent_today_count INTO v_count;

  IF v_count IS NULL THEN
    RAISE EXCEPTION 'sender_profile % not found', p_sender_id;
  END IF;

  RETURN v_count;
END;
$$;

-- 4. Garante um único alerta de meta por número e por dia, mesmo com várias
--    máquinas: só a primeira chamada do dia recebe TRUE.
CREATE OR REPLACE FUNCTION public.claim_daily_goal_alert(
  p_sender_id UUID,
  p_local_date DATE
) RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
DECLARE
  v_claimed BOOLEAN;
BEGIN
  UPDATE public.sender_profiles
     SET daily_goal_alerted_date = p_local_date
   WHERE id = p_sender_id
     AND daily_goal_alerted_date IS DISTINCT FROM p_local_date
  RETURNING TRUE INTO v_claimed;

  RETURN COALESCE(v_claimed, FALSE);
END;
$$;

-- 5. Devolve o direito de alertar se o Discord falhou, para a próxima rodada tentar de novo.
CREATE OR REPLACE FUNCTION public.release_daily_goal_alert(
  p_sender_id UUID,
  p_local_date DATE
) RETURNS VOID
LANGUAGE sql
AS $$
  UPDATE public.sender_profiles
     SET daily_goal_alerted_date = NULL
   WHERE id = p_sender_id
     AND daily_goal_alerted_date = p_local_date;
$$;

-- As funções só devem ser chamadas pelo backend (service_role).
REVOKE EXECUTE ON FUNCTION public.try_lock_dispatch_slot(UUID, TIMESTAMPTZ, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.release_dispatch_slot(UUID, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.register_dispatch(UUID, DATE, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.claim_daily_goal_alert(UUID, DATE) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.release_daily_goal_alert(UUID, DATE) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.try_lock_dispatch_slot(UUID, TIMESTAMPTZ, TIMESTAMPTZ) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_dispatch_slot(UUID, TIMESTAMPTZ) TO service_role;
GRANT EXECUTE ON FUNCTION public.register_dispatch(UUID, DATE, TIMESTAMPTZ) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_daily_goal_alert(UUID, DATE) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_daily_goal_alert(UUID, DATE) TO service_role;
