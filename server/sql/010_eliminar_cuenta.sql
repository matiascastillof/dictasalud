-- Permite que el profesional elimine su cuenta desde la web (DELETE /api/perfil).
-- Al borrar la ficha se borran en cascada sus lugares, minutos y transcripciones.
-- Ejecutar con el usuario administrador (dictasalud_admin) ANTES de publicar la API nueva.
-- Es seguro volver a ejecutarlo.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'dictasalud_app') then
    grant delete on public.profesionales to dictasalud_app;
  else
    raise notice 'Falta crear el usuario dictasalud_app (ver server/README.md). Vuelve a ejecutar este archivo después.';
  end if;
end $$;
