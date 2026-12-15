-- Minutos de transcripción usados por cada profesional (uno por cada transcripción).
-- Ejecutar con el usuario administrador (dictasalud_admin) ANTES de publicar la API nueva.
-- Es seguro volver a ejecutarlo.
create table if not exists public.uso_transcripcion (
  id             uuid primary key default gen_random_uuid(),
  profesional_id uuid not null references public.profesionales (id) on delete cascade,
  segundos       integer not null check (segundos between 1 and 14400),
  creado_en      timestamptz not null default now()
);

create index if not exists uso_transcripcion_profesional_idx
  on public.uso_transcripcion (profesional_id, creado_en);

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'dictasalud_app') then
    grant select, insert on public.uso_transcripcion to dictasalud_app;
  else
    raise notice 'Falta crear el usuario dictasalud_app (ver server/README.md). Vuelve a ejecutar este archivo después.';
  end if;
end $$;
