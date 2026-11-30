-- Intervalo da agenda por profissional (grade de horários de 5 a 60 min).
-- Antes a grade era fixa em 30 min para todos; exames curtos (ex.: ultrassom de 10 min) não conseguiam
-- marcar o próximo paciente logo em seguida. Aditiva: quem não configura continua em 30.
alter table public.professionals
  add column if not exists slot_minutes integer not null default 30;

alter table public.professionals
  drop constraint if exists professionals_slot_minutes_check;
alter table public.professionals
  add constraint professionals_slot_minutes_check check (slot_minutes in (5, 10, 15, 20, 30, 60));

comment on column public.professionals.slot_minutes is
  'Intervalo da grade de horários da agenda deste profissional, em minutos (5, 10, 15, 20, 30 ou 60). Padrão 30.';
