-- ═══════════════════════════════════════════════════════════════════════════
-- WHATSAPP — horário do relógio para confirmação "no dia" e lembrete
-- Criado em: 2026-11-30
-- ═══════════════════════════════════════════════════════════════════════════
--
-- Antes: "no dia" e lembrete saíam N horas antes da consulta (no_dia_hours_before).
-- Agora: a clínica escolhe a hora do relógio (ex.: lembrete às 08:00 do dia da consulta).
-- Se a consulta é antes dessa hora, o envio sai antes dela (pelo menos 1h de antecedência,
-- sempre dentro do horário permitido).
--
-- no_dia_hours_before continua na tabela, sem uso (nada é apagado). A confirmação na véspera
-- continua usando vespera_send_time. Nenhuma clínica tem os envios ligados hoje.

ALTER TABLE public.clinic_whatsapp
  ADD COLUMN IF NOT EXISTS no_dia_send_time   time NOT NULL DEFAULT '08:00',
  ADD COLUMN IF NOT EXISTS lembrete_send_time time NOT NULL DEFAULT '08:00';
