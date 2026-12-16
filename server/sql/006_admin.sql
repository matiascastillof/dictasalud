-- Panel de administración: última actividad de cada profesional (usuarios conectados).
-- Ejecutar con el usuario administrador (dictasalud_admin) ANTES de publicar la API nueva.
-- Es seguro volver a ejecutarlo.
alter table public.profesionales add column if not exists ultima_actividad timestamptz;

create index if not exists profesionales_actividad_idx on public.profesionales (ultima_actividad desc);

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'dictasalud_app') then
    grant update (ultima_actividad) on public.profesionales to dictasalud_app;
    -- El panel lee el resumen de las transcripciones de archivos (no su texto).
    grant select on public.transcripciones to dictasalud_app;
  else
    raise notice 'Falta crear el usuario dictasalud_app (ver server/README.md). Vuelve a ejecutar este archivo después.';
  end if;
end $$;
