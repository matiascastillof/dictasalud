-- Plan que el profesional eligió al registrarse (mismos id que src/data/planes.ts).
-- Ejecutar con el usuario administrador (dictasalud_admin) ANTES de publicar la API nueva.
-- Es seguro volver a ejecutarlo.
alter table public.profesionales add column if not exists plan text;

alter table public.profesionales drop constraint if exists profesionales_plan_check;
alter table public.profesionales add constraint profesionales_plan_check
  check (plan is null or plan in ('horas-5', 'horas-15', 'mensual'));
