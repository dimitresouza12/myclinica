-- Recepção (e qualquer usuário com editar na agenda) concluía o atendimento, mas a receita nunca era lançada:
-- a policy restrict_financeiro_insert exige financeiro.can_edit, que a recepção não tem, e o insert do app
-- falhava calado. Na INTEGRALLE isso deixou ~R$ 1.940 de 30/11 sem lançamento no Financeiro.
--
-- Estas duas funções deixam o app lançar a receita de um agendamento CONCLUÍDO e gravar a forma de pagamento
-- sem abrir o Financeiro para quem não tem a permissão: quem chama continua sem ler nem editar o módulo.
-- Só valem para a clínica do próprio usuário, com agenda.can_edit, e respeitam o escopo por profissional.
-- O valor lançado nunca passa do preço do agendamento; paciente e profissional vêm do agendamento, não do cliente.

CREATE OR REPLACE FUNCTION public.create_appointment_revenue(p_appointment_id uuid, p_parts jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_clinic uuid := public.get_my_clinic_id();
  v_appt public.appointments%ROWTYPE;
  v_part jsonb;
  v_price numeric;
  v_sum numeric := 0;
  v_proc uuid;
  v_pos integer;
  v_id uuid;
  v_created uuid[] := '{}';
  v_existing uuid[];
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
  IF jsonb_typeof(p_parts) IS DISTINCT FROM 'array' OR jsonb_array_length(p_parts) = 0 THEN
    RAISE EXCEPTION 'Nenhum valor para lançar' USING ERRCODE = '22023';
  END IF;

  FOR v_part IN SELECT * FROM jsonb_array_elements(p_parts) LOOP
    v_price := round((v_part ->> 'price')::numeric, 2);
    IF v_price IS NULL OR v_price <= 0 THEN
      RAISE EXCEPTION 'Valor inválido' USING ERRCODE = '22023';
    END IF;
    v_sum := v_sum + v_price;
  END LOOP;
  IF v_sum > COALESCE(v_appt.procedure_price, 0) + 0.005 THEN
    RAISE EXCEPTION 'Valor maior que o preço do agendamento' USING ERRCODE = '22023';
  END IF;

  FOR v_part IN SELECT * FROM jsonb_array_elements(p_parts) LOOP
    v_price := round((v_part ->> 'price')::numeric, 2);
    v_proc := NULLIF(v_part ->> 'procedure_id', '')::uuid;
    v_pos := NULLIF(v_part ->> 'position', '')::integer;
    IF v_proc IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.procedures WHERE id = v_proc AND clinic_id = v_clinic) THEN
      v_proc := NULL;
    END IF;
    INSERT INTO public.financial_records
      (clinic_id, patient_id, appointment_id, procedure_id, professional_id, total_amount, category, type, payment_method, notes, appointment_item_position)
    VALUES
      (v_clinic, v_appt.patient_id, v_appt.id, v_proc, v_appt.professional_id, v_price, 'Procedimento', 'receita', NULL,
       NULLIF(left(COALESCE(v_part ->> 'name', ''), 300), ''), v_pos)
    ON CONFLICT (appointment_id, (COALESCE(appointment_item_position, -1))) WHERE appointment_id IS NOT NULL DO NOTHING
    RETURNING id INTO v_id;
    IF v_id IS NOT NULL THEN
      v_created := v_created || v_id;
      v_id := NULL;
    END IF;
  END LOOP;

  SELECT COALESCE(array_agg(id ORDER BY appointment_item_position NULLS FIRST), '{}') INTO v_existing
    FROM public.financial_records WHERE appointment_id = v_appt.id AND clinic_id = v_clinic;

  RETURN jsonb_build_object('created', to_jsonb(v_created), 'all', to_jsonb(v_existing));
END;
$$;

-- Forma de pagamento logo depois de concluir ("Como o paciente pagou?"): só em lançamento de agendamento ainda sem forma.
CREATE OR REPLACE FUNCTION public.set_appointment_revenue_payment(p_record_ids uuid[], p_method text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_clinic uuid := public.get_my_clinic_id();
  v_count integer;
BEGIN
  IF auth.uid() IS NULL OR v_clinic IS NULL THEN
    RAISE EXCEPTION 'Não autenticado' USING ERRCODE = '42501';
  END IF;
  IF NOT public.has_module_perm('agenda', true) THEN
    RAISE EXCEPTION 'Sem permissão para editar a agenda' USING ERRCODE = '42501';
  END IF;
  IF p_method NOT IN ('pix', 'dinheiro', 'cartao_credito', 'cartao_debito') THEN
    RAISE EXCEPTION 'Forma de pagamento inválida' USING ERRCODE = '22023';
  END IF;
  UPDATE public.financial_records
     SET payment_method = p_method
   WHERE id = ANY(p_record_ids)
     AND clinic_id = v_clinic
     AND appointment_id IS NOT NULL
     AND type = 'receita'
     AND payment_method IS NULL
     AND (
       NOT public.clinic_scopes_by_professional()
       OR public.is_admin_or_recepcao()
       OR professional_id = public.get_my_professional_id()
     );
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.create_appointment_revenue(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_appointment_revenue_payment(uuid[], text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_appointment_revenue(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_appointment_revenue_payment(uuid[], text) TO authenticated;
