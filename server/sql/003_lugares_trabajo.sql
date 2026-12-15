-- Lugares de trabajo de cada profesional (pueden ser varios; uno es el actual).
-- Ejecutar con el usuario administrador (dictasalud_admin). Es seguro volver a ejecutarlo.
create table if not exists public.lugares_trabajo (
  id             uuid primary key default gen_random_uuid(),
  profesional_id uuid not null references public.profesionales (id) on delete cascade,
  clave          text not null,                 -- "centro:<id>" o "particular:<nombre>", para no repetirlos
  datos          jsonb not null,                -- el lugar tal como lo usa la web
  actual         boolean not null default false,
  creado_en      timestamptz not null default now(),
  unique (profesional_id, clave)
);

-- Un solo lugar actual por profesional.
create unique index if not exists lugares_trabajo_actual_idx
  on public.lugares_trabajo (profesional_id) where actual;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'dictasalud_app') then
    grant select, insert, update, delete on public.lugares_trabajo to dictasalud_app;
  else
    raise notice 'Falta crear el usuario dictasalud_app (ver server/README.md). Vuelve a ejecutar este archivo después.';
  end if;
end $$;
