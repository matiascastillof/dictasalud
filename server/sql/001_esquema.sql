-- =====================================================================
-- Dictasalud · Esquema de la base en Amazon RDS (PostgreSQL)
-- Ejecutar con el usuario administrador (dictasalud_admin):
--   psql "host=... dbname=dictasalud user=dictasalud_admin sslmode=require" -f sql/001_esquema.sql
-- Es seguro volver a ejecutarlo.
--
-- Reemplaza lo que hacía Supabase:
--   * El id de cada profesional es el "sub" de su cuenta en Cognito.
--   * En vez de RLS, la API filtra siempre por el profesional con sesión.
--   * Máximo 2 informes por paciente: al guardar un tercero se borra el más antiguo.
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

-- ---------- Pacientes ----------
create table if not exists public.pacientes (
  id              uuid primary key default gen_random_uuid(),
  profesional_id  uuid not null references public.profesionales (id) on delete cascade,
  -- RUT sin puntos ni guion, con dígito verificador: "123456785" o "12345678K".
  rut             text not null check (rut ~ '^[0-9]{7,8}[0-9K]$'),
  nombre          text not null check (length(trim(nombre)) between 1 and 200),
  nacimiento      date,
  sexo            text not null default '',
  alergias        text not null default '',
  creado_en       timestamptz not null default now(),
  actualizado_en  timestamptz not null default now(),
  unique (profesional_id, rut)
);

-- ---------- Informes ----------
create table if not exists public.informes (
  id              uuid primary key default gen_random_uuid(),
  profesional_id  uuid not null references public.profesionales (id) on delete cascade,
  paciente_id     uuid not null references public.pacientes (id) on delete cascade,
  folio           text not null,
  motivo          text not null default '',
  desarrollo      text not null default '',
  -- Escalas clínicas ya calculadas: [{ titulo, filas, total, interpretacion }]
  escalas         jsonb not null default '[]'::jsonb,
  diagnostico     text not null default '',
  indicaciones    text not null default '',
  lugar           text not null default '',
  creado_en       timestamptz not null default now(),
  actualizado_en  timestamptz not null default now(),
  unique (profesional_id, folio)
);

create index if not exists informes_paciente_idx on public.informes (paciente_id, creado_en desc);

-- ---------- Fecha de actualización automática ----------
create or replace function public.marcar_actualizado()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.actualizado_en := now();
  return new;
end $$;

drop trigger if exists pacientes_actualizado on public.pacientes;
create trigger pacientes_actualizado before update on public.pacientes
  for each row execute function public.marcar_actualizado();

drop trigger if exists informes_actualizado on public.informes;
create trigger informes_actualizado before update on public.informes
  for each row execute function public.marcar_actualizado();

-- ---------- Máximo 2 informes por paciente ----------
create or replace function public.limitar_informes()
returns trigger language plpgsql set search_path = '' as $$
begin
  -- Bloquea al paciente para que dos guardados simultáneos no dejen 3 informes.
  perform 1 from public.pacientes where id = new.paciente_id for update;

  delete from public.informes
  where paciente_id = new.paciente_id
    and id not in (
      select id from public.informes
      where paciente_id = new.paciente_id
      order by creado_en desc, id desc
      limit 2
    );
  return null;
end $$;

drop trigger if exists informes_maximo_dos on public.informes;
create trigger informes_maximo_dos after insert on public.informes
  for each row execute function public.limitar_informes();

-- ---------- Permisos del usuario de la API (dictasalud_app) ----------
-- Solo lo necesario: no puede borrar tablas ni crear usuarios.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'dictasalud_app') then
    grant usage on schema public to dictasalud_app;
    grant select, insert, update on public.profesionales to dictasalud_app;
    grant select, insert, update, delete on public.pacientes, public.informes to dictasalud_app;
  else
    raise notice 'Falta crear el usuario dictasalud_app (ver server/README.md). Vuelve a ejecutar este archivo después.';
  end if;
end $$;
