-- Chat da equipe liberado para toda clínica, em qualquer plano.
-- Antes só valia com 3 ou mais profissionais cadastrados, o que escondia o chat de clínicas
-- pequenas (ex.: 2 profissionais + recepção), justamente quem conversa entre médico e atendentes.
CREATE OR REPLACE FUNCTION public.team_clinic_has_chat(p_clinic uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT p_clinic IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.clinics c WHERE c.id = p_clinic);
$function$;

-- Cria o canal Geral (e os de área, se houver 2+ áreas) para as clínicas que antes ficavam abaixo do mínimo.
SELECT public.team_sync_clinic(id) FROM public.clinics;
