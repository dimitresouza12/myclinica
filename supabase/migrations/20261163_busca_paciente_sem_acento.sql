-- Busca de paciente sem acento: "joao" passa a achar "João". ilike não ignora acento e o unaccent
-- não é chamável dentro de um filtro do PostgREST, então o nome normalizado fica numa coluna
-- mantida por trigger (a busca usa ilike nela com o termo já sem acento).
create extension if not exists unaccent with schema extensions;

alter table public.patients
  add column if not exists name_norm text,
  add column if not exists pet_name_norm text;

create or replace function public.patients_set_norm()
returns trigger
language plpgsql
set search_path = public, extensions
as $$
begin
  new.name_norm := lower(unaccent(coalesce(new.name, '')));
  new.pet_name_norm := lower(unaccent(coalesce(new.pet_name, '')));
  return new;
end;
$$;

drop trigger if exists trg_patients_set_norm on public.patients;
create trigger trg_patients_set_norm
  before insert or update of name, pet_name on public.patients
  for each row execute function public.patients_set_norm();

update public.patients
   set name_norm = lower(extensions.unaccent(coalesce(name, ''))),
       pet_name_norm = lower(extensions.unaccent(coalesce(pet_name, '')))
 where name_norm is null or pet_name_norm is null;
