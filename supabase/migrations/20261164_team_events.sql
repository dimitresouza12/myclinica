-- Eventos da equipe em tempo real: chegou, chamado, finalizado, agendado, remarcado, cancelado.
-- Um gatilho em appointments grava o evento; o app assina team_events pelo Realtime e mostra aviso com som.

create table if not exists public.team_events (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  appointment_id uuid,
  professional_id uuid,
  type text not null check (type in ('chegou','chamado','finalizado','agendado','remarcado','cancelado')),
  actor_user_id uuid,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists team_events_clinic_created_idx on public.team_events (clinic_id, created_at desc);

alter table public.team_events enable row level security;

-- Só leitura pelo app: quem grava é o gatilho.
drop policy if exists team_events_select on public.team_events;
create policy team_events_select on public.team_events
  for select to authenticated
  using (
    clinic_id = public.get_my_clinic_id()
    and (select public.has_module_perm('agenda', false))
    and (
      not public.clinic_scopes_by_professional()
      or public.is_admin_or_recepcao()
      or professional_id = public.get_my_professional_id()
    )
  );

create or replace function public.team_events_from_appointment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  n public.appointments;
  o public.appointments;
  v_type text;
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_new_today boolean := false;
  v_old_today boolean := false;
  v_patient text;
  v_prof text;
  v_actor text;
  v_row public.appointments;
begin
 -- um erro aqui nunca pode impedir o salvamento da consulta: o aviso é secundário
 begin
  if tg_op = 'DELETE' then
    o := old; v_row := old;
  elsif tg_op = 'INSERT' then
    n := new; v_row := new;
  else
    n := new; o := old; v_row := new;
  end if;

  if coalesce(v_row.status, '') = 'bloqueado' then return null; end if;
  if tg_op = 'UPDATE' and coalesce(o.status, '') = 'bloqueado' then return null; end if;

  if tg_op <> 'DELETE' then v_new_today := (n.scheduled_at at time zone 'America/Sao_Paulo')::date = v_today; end if;
  if tg_op <> 'INSERT' then v_old_today := (o.scheduled_at at time zone 'America/Sao_Paulo')::date = v_today; end if;
  if not (v_new_today or v_old_today) then return null; end if;

  if tg_op = 'INSERT' then
    v_type := 'agendado';
  elsif tg_op = 'DELETE' then
    if coalesce(o.status, '') in ('cancelado', 'faltou', 'concluido') then return null; end if;
    v_type := 'cancelado';
  else
    if n.status = 'concluido' and coalesce(o.status, '') <> 'concluido' then
      v_type := 'finalizado';
    elsif n.called_at is not null and o.called_at is distinct from n.called_at then
      v_type := 'chamado';
    elsif (n.status = 'arrived' and coalesce(o.status, '') not in ('arrived', 'in_progress'))
       or (n.arrived_at is not null and o.arrived_at is null and n.status in ('agendado', 'confirmado')) then
      v_type := 'chegou';
    elsif n.status in ('cancelado', 'faltou') and coalesce(o.status, '') not in ('cancelado', 'faltou') then
      v_type := 'cancelado';
    elsif (n.scheduled_at is distinct from o.scheduled_at or n.professional_id is distinct from o.professional_id)
       and coalesce(n.status, '') not in ('cancelado', 'faltou', 'concluido') then
      v_type := 'remarcado';
    else
      return null;
    end if;
  end if;

  select name into v_patient from public.patients where id = v_row.patient_id;
  select name into v_prof from public.professionals where id = v_row.professional_id;
  select coalesce(display_name, email) into v_actor
    from public.clinic_users where user_id = auth.uid() and clinic_id = v_row.clinic_id limit 1;

  insert into public.team_events (clinic_id, appointment_id, professional_id, type, actor_user_id, payload)
  values (
    v_row.clinic_id, v_row.id, v_row.professional_id, v_type, auth.uid(),
    jsonb_strip_nulls(jsonb_build_object(
      'patient_name', v_patient,
      'procedure_name', v_row.procedure_name,
      'professional_name', v_prof,
      'scheduled_at', v_row.scheduled_at,
      'old_scheduled_at', case when tg_op = 'UPDATE' then o.scheduled_at else null end,
      'actor_name', v_actor
    ))
  );

  -- limpeza: eventos com mais de 7 dias da mesma clínica
  delete from public.team_events where clinic_id = v_row.clinic_id and created_at < now() - interval '7 days';
  return null;
 exception when others then
  return null;
 end;
end;
$$;

revoke all on function public.team_events_from_appointment() from public, anon, authenticated;

drop trigger if exists trg_team_events_from_appointment on public.appointments;
create trigger trg_team_events_from_appointment
  after insert or update or delete on public.appointments
  for each row execute function public.team_events_from_appointment();

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'team_events') then
    alter publication supabase_realtime add table public.team_events;
  end if;
end $$;
