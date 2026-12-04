-- =====================================================================
-- Dictasalud · Pacientes e informes
-- Ejecutar una vez en Supabase → SQL Editor → New query → Run.
-- Es seguro volver a ejecutarlo (usa "if not exists" / "or replace").
--
-- Reglas:
--   * Cada profesional ve y modifica SOLO sus propios pacientes e informes (RLS).
--   * Un paciente se identifica por su RUT dentro de cada profesional.
--   * Máximo 2 informes por paciente: al guardar un tercero se elimina el más antiguo.
-- =====================================================================

-- ---------- Pacientes ----------
create table if not exists public.pacientes (
  id              uuid primary key default gen_random_uuid(),
  profesional_id  uuid not null default auth.uid() references auth.users (id) on delete cascade,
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
  profesional_id  uuid not null default auth.uid() references auth.users (id) on delete cascade,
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

-- ---------- Seguridad (RLS): cada profesional solo ve lo suyo ----------
alter table public.pacientes enable row level security;
alter table public.informes  enable row level security;

drop policy if exists "pacientes propios" on public.pacientes;
create policy "pacientes propios" on public.pacientes
  for all to authenticated
  using (profesional_id = auth.uid())
  with check (profesional_id = auth.uid());

drop policy if exists "informes propios" on public.informes;
create policy "informes propios" on public.informes
  for all to authenticated
  using (profesional_id = auth.uid())
  with check (
    profesional_id = auth.uid()
    -- El paciente también debe ser del mismo profesional.
    and exists (select 1 from public.pacientes p where p.id = paciente_id and p.profesional_id = auth.uid())
  );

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
-- Después de insertar, deja solo los 2 más recientes del paciente.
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
