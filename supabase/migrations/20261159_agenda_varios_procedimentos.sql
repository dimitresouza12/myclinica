  -- Um agendamento com vários procedimentos (ex.: dois ultrassons do mesmo paciente no mesmo dia).
  -- Aditiva: o agendamento continua com procedure_name ("A + B"), procedure_price (soma), duration_minutes (soma)
  -- e procedure_id (o principal), então agenda, confirmações, relatórios e agendamento online seguem iguais.
  -- Esta tabela guarda os itens; sem ela (ou sem itens) o agendamento funciona como sempre, com um procedimento só.
  
  CREATE TABLE IF NOT EXISTS public.appointment_procedures (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    clinic_id      uuid NOT NULL REFERENCES public.clinics(id) ON DELETE CASCADE,
    appointment_id uuid NOT NULL REFERENCES public.appointments(id) ON DELETE CASCADE,
    procedure_id   uuid REFERENCES public.procedures(id) ON DELETE SET NULL,
    name           text NOT NULL,
    price          numeric(12,2) NOT NULL DEFAULT 0 CHECK (price >= 0),
    duration_minutes integer CHECK (duration_minutes IS NULL OR duration_minutes > 0),
    position       integer NOT NULL DEFAULT 0,
    created_at     timestamptz NOT NULL DEFAULT now()
  );
  
  CREATE INDEX IF NOT EXISTS idx_appointment_procedures_appointment
    ON public.appointment_procedures (appointment_id, position);
  CREATE INDEX IF NOT EXISTS idx_appointment_procedures_clinic
    ON public.appointment_procedures (clinic_id);
  
  ALTER TABLE public.appointment_procedures ENABLE ROW LEVEL SECURITY;
  
  -- mesma regra da agenda: só a clínica do usuário, e escrita só com permissão de edição da agenda
  DROP POLICY IF EXISTS tenant_read_appointment_procedures ON public.appointment_procedures;
  CREATE POLICY tenant_read_appointment_procedures ON public.appointment_procedures
    FOR SELECT USING (public.is_superadmin() OR (clinic_id = public.get_my_clinic_id() AND public.has_module_perm('agenda', false)));
  
  DROP POLICY IF EXISTS tenant_insert_appointment_procedures ON public.appointment_procedures;
  CREATE POLICY tenant_insert_appointment_procedures ON public.appointment_procedures
    FOR INSERT WITH CHECK (public.is_superadmin() OR (clinic_id = public.get_my_clinic_id() AND public.has_module_perm('agenda', true)));
  
  DROP POLICY IF EXISTS tenant_update_appointment_procedures ON public.appointment_procedures;
  CREATE POLICY tenant_update_appointment_procedures ON public.appointment_procedures
    FOR UPDATE USING (public.is_superadmin() OR (clinic_id = public.get_my_clinic_id() AND public.has_module_perm('agenda', true)))
    WITH CHECK (public.is_superadmin() OR (clinic_id = public.get_my_clinic_id() AND public.has_module_perm('agenda', true)));
  
  DROP POLICY IF EXISTS tenant_delete_appointment_procedures ON public.appointment_procedures;
  CREATE POLICY tenant_delete_appointment_procedures ON public.appointment_procedures
    FOR DELETE USING (public.is_superadmin() OR (clinic_id = public.get_my_clinic_id() AND public.has_module_perm('agenda', true)));
  
  COMMENT ON TABLE public.appointment_procedures IS
    'Procedimentos de um agendamento (um ou mais). appointments.procedure_name/price/duration guardam o resumo (soma).';
