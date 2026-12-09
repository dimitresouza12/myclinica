-- Recebimento de pagamento pela recepção (pedido da INTEGRALLE, 2026-12-08).
--
-- Hoje o profissional conclui o atendimento e, na pergunta "Como o paciente pagou?", clica em "Definir depois":
-- a receita fica sem forma de pagamento e a recepção (que não lê o Financeiro) não tem onde registrar nada.
--
-- 1) financial_records.payment_parts: pagamento dividido. Pagamento simples continua em payment_method (pix, dinheiro,
--    cartao_credito, cartao_debito). Pagamento dividido grava payment_method = 'misto' e as partes em
--    payment_parts = [{"method":"pix","amount":100},{"method":"dinheiro","amount":50}] (soma = total_amount).
-- 2) receive_appointment_payment: recepção/quem edita a agenda informa o valor recebido e as formas.
-- 3) list_appointments_pending_payment: atendimentos concluídos sem receita OU com receita sem forma de pagamento.
-- 4) get_appointment_payment_summary: situação do pagamento por agendamento (a recepção não lê financial_records).

ALTER TABLE public.financial_records
  ADD COLUMN IF NOT EXISTS payment_parts jsonb;

COMMENT ON COLUMN public.financial_records.payment_parts IS
  'Pagamento dividido: [{"method":"pix","amount":100},...]. Só preenchido quando payment_method = ''misto''.';

-- ---------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.receive_appointment_payment(
  p_appointment_id uuid,
  p_total numeric,
  p_parts jsonb
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_clinic uuid := public.get_my_clinic_id();
  v_appt public.appointments%ROWTYPE;
  v_total numeric := round(COALESCE(p_total, 0), 2);
  v_part jsonb;
  v_method text;
  v_amount numeric;
  v_sum numeric := 0;
  v_n integer;
  v_rec record;
  v_old_sum numeric;
  v_new_amount numeric;
  v_alloc numeric := 0;
  v_idx integer := 0;
  v_count integer;
  v_rec_parts jsonb;
  v_part_alloc numeric;
  v_part_acc numeric;
  v_j integer;
  v_cu uuid;
  v_updated integer := 0;
BEGIN
  IF auth.uid() IS NULL OR v_clinic IS NULL THEN
    RAISE EXCEPTION 'Não autenticado' USING ERRCODE = '42501';
  END IF;
  IF NOT public.has_module_perm('agenda', true) THEN
    RAISE EXCEPTION 'Sem permissão para editar a agenda' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_appt FROM public.appointments WHERE id = p_appointment_id AND clinic_id = v_clinic;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Agendamento não encontrado' USING ERRCODE = '42501';
  END IF;
  IF v_appt.status IS DISTINCT FROM 'concluido' THEN
    RAISE EXCEPTION 'O agendamento precisa estar concluído' USING ERRCODE = '22023';
  END IF;
  IF NOT (
    NOT public.clinic_scopes_by_professional()
    OR public.is_admin_or_recepcao()
    OR v_appt.professional_id = public.get_my_professional_id()
  ) THEN
    RAISE EXCEPTION 'Agendamento de outro profissional' USING ERRCODE = '42501';
  END IF;

  IF v_total <= 0 THEN
    RAISE EXCEPTION 'Valor inválido' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p_parts) IS DISTINCT FROM 'array' OR jsonb_array_length(p_parts) = 0 THEN
    RAISE EXCEPTION 'Informe a forma de pagamento' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_parts) > 6 THEN
    RAISE EXCEPTION 'Formas de pagamento demais' USING ERRCODE = '22023';
  END IF;

  FOR v_part IN SELECT * FROM jsonb_array_elements(p_parts) LOOP
    v_method := v_part ->> 'method';
    v_amount := round((v_part ->> 'amount')::numeric, 2);
    IF v_method IS NULL OR v_method NOT IN ('pix', 'dinheiro', 'cartao_credito', 'cartao_debito') THEN
      RAISE EXCEPTION 'Forma de pagamento inválida' USING ERRCODE = '22023';
    END IF;
    IF v_amount IS NULL OR v_amount <= 0 THEN
      RAISE EXCEPTION 'Valor inválido' USING ERRCODE = '22023';
    END IF;
    v_sum := v_sum + v_amount;
  END LOOP;
  IF abs(v_sum - v_total) > 0.005 THEN
    RAISE EXCEPTION 'A soma das formas de pagamento deve ser igual ao valor' USING ERRCODE = '22023';
  END IF;

  SELECT count(*), COALESCE(sum(total_amount), 0) INTO v_n, v_old_sum
    FROM public.financial_records
   WHERE appointment_id = v_appt.id AND clinic_id = v_clinic AND type = 'receita';
  IF v_n = 0 THEN
    RAISE EXCEPTION 'Este atendimento ainda não tem receita lançada' USING ERRCODE = '22023';
  END IF;

  SELECT id INTO v_cu FROM public.clinic_users WHERE user_id = auth.uid() AND clinic_id = v_clinic LIMIT 1;

  v_count := v_n;
  FOR v_rec IN
    SELECT id, COALESCE(total_amount, 0) AS amt
      FROM public.financial_records
     WHERE appointment_id = v_appt.id AND clinic_id = v_clinic AND type = 'receita'
     ORDER BY appointment_item_position NULLS FIRST, created_at, id
  LOOP
    v_idx := v_idx + 1;
    -- reparte o valor recebido entre os itens, proporcional ao valor de cada um (o último fica com a sobra)
    IF v_idx = v_count THEN
      v_new_amount := v_total - v_alloc;
    ELSIF v_old_sum > 0 THEN
      v_new_amount := round(v_total * v_rec.amt / v_old_sum, 2);
    ELSE
      v_new_amount := round(v_total / v_count, 2);
    END IF;
    v_alloc := v_alloc + v_new_amount;

    IF jsonb_array_length(p_parts) = 1 THEN
      UPDATE public.financial_records
         SET total_amount = v_new_amount,
             payment_method = p_parts -> 0 ->> 'method',
             payment_parts = NULL,
             received_by = COALESCE(v_cu, received_by)
       WHERE id = v_rec.id;
    ELSE
      -- divide as partes proporcionalmente ao item (a última parte absorve a sobra do arredondamento)
      v_rec_parts := '[]'::jsonb;
      v_part_acc := 0;
      FOR v_j IN 0 .. jsonb_array_length(p_parts) - 1 LOOP
        IF v_j = jsonb_array_length(p_parts) - 1 THEN
          v_part_alloc := v_new_amount - v_part_acc;
        ELSE
          v_part_alloc := round(((p_parts -> v_j ->> 'amount')::numeric) * v_new_amount / v_total, 2);
        END IF;
        v_part_acc := v_part_acc + v_part_alloc;
        IF v_part_alloc > 0 THEN
          v_rec_parts := v_rec_parts || jsonb_build_array(
            jsonb_build_object('method', p_parts -> v_j ->> 'method', 'amount', v_part_alloc)
          );
        END IF;
      END LOOP;
      UPDATE public.financial_records
         SET total_amount = v_new_amount,
             payment_method = 'misto',
             payment_parts = v_rec_parts,
             received_by = COALESCE(v_cu, received_by)
       WHERE id = v_rec.id;
    END IF;
    v_updated := v_updated + 1;
  END LOOP;

  RETURN v_updated;
END;
$$;

-- ---------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.list_appointments_pending_payment(p_days integer DEFAULT 90)
RETURNS TABLE (appointment_id uuid, has_revenue boolean)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_clinic uuid := public.get_my_clinic_id();
BEGIN
  IF auth.uid() IS NULL OR v_clinic IS NULL THEN
    RAISE EXCEPTION 'Não autenticado' USING ERRCODE = '42501';
  END IF;
  IF NOT public.has_module_perm('agenda', true) THEN
    RAISE EXCEPTION 'Sem permissão para editar a agenda' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT a.id,
         EXISTS (SELECT 1 FROM public.financial_records f WHERE f.appointment_id = a.id AND f.clinic_id = a.clinic_id AND f.type = 'receita')
    FROM public.appointments a
   WHERE a.clinic_id = v_clinic
     AND a.status = 'concluido'
     AND a.revenue_skipped_at IS NULL
     AND a.scheduled_at >= now() - make_interval(days => LEAST(GREATEST(COALESCE(p_days, 90), 1), 365))
     AND a.package_id IS NULL
     AND NOT EXISTS (SELECT 1 FROM public.patient_credits c WHERE c.appointment_id = a.id AND c.clinic_id = a.clinic_id)
     AND (
       -- sem receita lançada
       NOT EXISTS (SELECT 1 FROM public.financial_records f WHERE f.appointment_id = a.id AND f.clinic_id = a.clinic_id)
       -- ou com receita ainda sem forma de pagamento (convênio não é cobrado na recepção)
       OR EXISTS (
         SELECT 1 FROM public.financial_records f
          WHERE f.appointment_id = a.id AND f.clinic_id = a.clinic_id AND f.type = 'receita'
            AND f.payment_method IS NULL AND f.convenio IS NULL
       )
     )
     AND (
       NOT public.clinic_scopes_by_professional()
       OR public.is_admin_or_recepcao()
       OR a.professional_id = public.get_my_professional_id()
     )
   ORDER BY a.scheduled_at DESC;
END;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- Situação do pagamento por agendamento. method = null: ainda não recebido. parts: valor por forma de pagamento.
CREATE OR REPLACE FUNCTION public.get_appointment_payment_summary(p_appointment_ids uuid[])
RETURNS TABLE (appointment_id uuid, total numeric, paid boolean, parts jsonb)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_clinic uuid := public.get_my_clinic_id();
BEGIN
  IF auth.uid() IS NULL OR v_clinic IS NULL THEN
    RAISE EXCEPTION 'Não autenticado' USING ERRCODE = '42501';
  END IF;
  IF NOT public.has_module_perm('agenda', false) THEN
    RAISE EXCEPTION 'Sem permissão para ver a agenda' USING ERRCODE = '42501';
  END IF;
  IF p_appointment_ids IS NULL OR cardinality(p_appointment_ids) = 0 OR cardinality(p_appointment_ids) > 500 THEN
    RETURN;
  END IF;
  RETURN QUERY
  WITH recs AS (
    SELECT f.appointment_id AS aid, f.total_amount, f.payment_method, f.payment_parts
      FROM public.financial_records f
      JOIN public.appointments a ON a.id = f.appointment_id AND a.clinic_id = f.clinic_id
     WHERE f.clinic_id = v_clinic
       AND f.type = 'receita'
       AND f.appointment_id = ANY(p_appointment_ids)
       AND (
         NOT public.clinic_scopes_by_professional()
         OR public.is_admin_or_recepcao()
         OR a.professional_id = public.get_my_professional_id()
       )
  ),
  flat AS (
    -- cada receita vira uma ou mais linhas (forma, valor)
    SELECT r.aid, r.total_amount AS amt, r.payment_method AS method FROM recs r
     WHERE r.payment_method IS DISTINCT FROM 'misto'
    UNION ALL
    SELECT r.aid, (e ->> 'amount')::numeric, e ->> 'method'
      FROM recs r, LATERAL jsonb_array_elements(COALESCE(r.payment_parts, '[]'::jsonb)) e
     WHERE r.payment_method = 'misto'
  ),
  by_method AS (
    SELECT aid, method, sum(amt) AS amt FROM flat WHERE method IS NOT NULL GROUP BY aid, method
  )
  SELECT r.aid,
         COALESCE(sum(r.total_amount), 0),
         bool_and(r.payment_method IS NOT NULL),
         COALESCE((SELECT jsonb_agg(jsonb_build_object('method', b.method, 'amount', b.amt) ORDER BY b.method)
                     FROM by_method b WHERE b.aid = r.aid), '[]'::jsonb)
    FROM recs r
   GROUP BY r.aid;
END;
$$;

REVOKE ALL ON FUNCTION public.receive_appointment_payment(uuid, numeric, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.list_appointments_pending_payment(integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_appointment_payment_summary(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.receive_appointment_payment(uuid, numeric, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_appointments_pending_payment(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_appointment_payment_summary(uuid[]) TO authenticated;
