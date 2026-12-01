-- Agendamento com vários procedimentos lança um financeiro por procedimento (cada exame tem a sua comissão).
-- Antes, financial_records_appointment_uniq impedia mais de um lançamento por agendamento (proteção contra lançar
-- a mesma receita duas vezes). Agora a unicidade é por (agendamento, posição do procedimento): agendamento comum
-- continua com um lançamento só (posição nula); o com vários tem um por posição. Sem chave estrangeira de propósito:
-- ao regravar os itens do agendamento a posição continua valendo e a receita já lançada não some.

ALTER TABLE public.financial_records
  ADD COLUMN IF NOT EXISTS appointment_item_position integer;

CREATE UNIQUE INDEX IF NOT EXISTS financial_records_appointment_item_uniq
  ON public.financial_records (appointment_id, (COALESCE(appointment_item_position, -1)))
  WHERE appointment_id IS NOT NULL;

DROP INDEX IF EXISTS public.financial_records_appointment_uniq;

COMMENT ON COLUMN public.financial_records.appointment_item_position IS
  'Posição do procedimento em appointment_procedures quando o agendamento tem vários; nulo no agendamento comum.';
