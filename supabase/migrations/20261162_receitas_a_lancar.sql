-- "Receitas a lançar": atendimentos concluídos que ficaram sem receita no Financeiro (esqueceram na correria, ou a
-- pessoa que concluiu não tinha Financeiro) podem ser lançados depois, por quem edita a agenda, sem abrir o módulo.
--
-- A recepção não lê financial_records (restrict_financeiro_select), então o app não consegue saber sozinho quais
-- agendamentos já têm lançamento. A função abaixo responde só com os ids dos pendentes; o lançamento em si usa
-- create_appointment_revenue (migration 20261161).
--
-- revenue_skipped_at: "não cobrar" (cortesia, retorno, já lançado à mão em outro lugar). Tira o atendimento da lista.

ALTER TABLE public.appointments
  ADD COLUMN IF NOT EXISTS revenue_skipped_at timestamptz;

COMMENT ON COLUMN public.appointments.revenue_skipped_at IS
  'Quando alguém marcou este atendimento concluído como "não cobrar": ele sai da lista de receitas a lançar.';

CREATE OR REPLACE FUNCTION public.list_appointments_pending_revenue(p_days integer DEFAULT 90)
RETURNS TABLE (appointment_id uuid)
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
  SELECT a.id
    FROM public.appointments a
   WHERE a.clinic_id = v_clinic
     AND a.status = 'concluido'
     AND a.revenue_skipped_at IS NULL
     AND a.scheduled_at >= now() - make_interval(days => LEAST(GREATEST(COALESCE(p_days, 90), 1), 365))
     -- consulta de pacote de sessões não gera receita própria (a venda do pacote já foi lançada)
     AND a.package_id IS NULL
     AND NOT EXISTS (SELECT 1 FROM public.financial_records f WHERE f.appointment_id = a.id AND f.clinic_id = a.clinic_id)
     -- atendimento pago só com saldo de crédito do paciente
     AND NOT EXISTS (SELECT 1 FROM public.patient_credits c WHERE c.appointment_id = a.id AND c.clinic_id = a.clinic_id)
     AND (
       NOT public.clinic_scopes_by_professional()
       OR public.is_admin_or_recepcao()
       OR a.professional_id = public.get_my_professional_id()
     )
   ORDER BY a.scheduled_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.list_appointments_pending_revenue(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_appointments_pending_revenue(integer) TO authenticated;
