-- =====================================================================
-- Dictasalud · Esquema de la base en Amazon RDS (PostgreSQL)
-- Ejecutar con el usuario administrador (dictasalud_admin):
--   psql "host=... dbname=dictasalud user=dictasalud_admin sslmode=require" -f sql/001_esquema.sql
-- Es seguro volver a ejecutarlo.
--
-- Reemplaza lo que hacía Supabase:
--   * El id de cada profesional es el "sub" de su cuenta en Cognito.
--   * En vez de RLS, la API filtra siempre por el profesional con sesión.
-- =====================================================================

-- ---------- Profesionales ----------
create table if not exists public.profesionales (
  id           uuid primary key,                -- "sub" del usuario en Cognito
  nombre       text not null,
  apellidos    text not null,
  rut          text not null unique,
  correo       text not null,
  profesion    text not null,
  especialidad text not null,
  region       text not null,
  comuna       text not null,
  verificado   boolean not null default false,  -- validado en el RNPI
  creado_en    timestamptz not null default now()
);

create unique index if not exists profesionales_correo_idx on public.profesionales (lower(correo));

-- La web también ofrece odontólogo/a: se actualiza la regla de profesiones.
alter table public.profesionales drop constraint if exists profesionales_profesion_check;
alter table public.profesionales add constraint profesionales_profesion_check
  check (profesion in ('medico', 'odontologo', 'enfermero', 'tens'));

-- ---------- Permisos del usuario de la API (dictasalud_app) ----------
-- Solo lo necesario: no puede borrar tablas ni crear usuarios.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'dictasalud_app') then
    grant usage on schema public to dictasalud_app;
    grant select, insert, update on public.profesionales to dictasalud_app;
  else
    raise notice 'Falta crear el usuario dictasalud_app (ver server/README.md). Vuelve a ejecutar este archivo después.';
  end if;
end $$;
