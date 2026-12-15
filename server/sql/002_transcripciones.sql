-- =====================================================================
-- Dictasalud · Transcripciones con Amazon Transcribe (batch)
-- Ejecutar con dictasalud_admin DESPUÉS de 001_esquema.sql:
--   psql "host=... dbname=dictasalud user=dictasalud_admin sslmode=require" -f sql/002_transcripciones.sql
-- Es seguro volver a ejecutarlo.
--
-- Flujo: la API crea la fila y entrega una subida firmada a S3 → el navegador sube el
-- audio → la API inicia Transcribe → EventBridge → SQS → Lambda guarda el texto aquí.
-- =====================================================================

do $$
begin
  if not exists (select 1 from pg_type where typname = 'estado_transcripcion') then
    create type public.estado_transcripcion as enum
      ('pendiente_subida', 'procesando', 'completada', 'fallida', 'expirada');
  end if;
end $$;

create table if not exists public.transcripciones (
  id               uuid primary key,
  profesional_id   uuid not null references public.profesionales (id) on delete cascade,
  estado           public.estado_transcripcion not null default 'pendiente_subida',
  clave_audio      text not null unique,
  clave_resultado  text,
  nombre_job       text unique,
  content_type     text not null,
  tamano_bytes     bigint check (tamano_bytes > 0),
  duracion_seg     numeric(10, 2),
  texto            text check (length(texto) <= 1000000),
  motivo_fallo     text check (length(motivo_fallo) <= 100),
  creado_en        timestamptz not null default now(),
  iniciado_en      timestamptz,
  finalizado_en    timestamptz,
  -- Las claves de S3 siempre llevan el id del dueño: una fila nunca apunta al audio de otro.
  check (clave_audio like 'audios/' || profesional_id::text || '/%'),
  check (clave_resultado is null or clave_resultado like 'transcripciones/' || profesional_id::text || '/%')
);

create index if not exists transcripciones_listado_idx
  on public.transcripciones (profesional_id, creado_en desc, id desc);
create index if not exists transcripciones_pendientes_idx
  on public.transcripciones (estado, creado_en) where estado in ('pendiente_subida', 'procesando');

-- Consumo diario por profesional (hora de Chile). No se borra al borrar transcripciones,
-- así la cuota diaria no se puede evadir creando y borrando.
create table if not exists public.consumo_transcripcion (
  profesional_id  uuid not null references public.profesionales (id) on delete cascade,
  dia             date not null,
  creadas         integer not null default 0 check (creadas >= 0),
  primary key (profesional_id, dia)
);

-- ---------- Permisos ----------
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'dictasalud_app') then
    grant usage on type public.estado_transcripcion to dictasalud_app;
    grant select, insert, delete on public.transcripciones to dictasalud_app;
    grant update (estado, nombre_job, clave_resultado, tamano_bytes, iniciado_en, finalizado_en, motivo_fallo)
      on public.transcripciones to dictasalud_app;
    grant select, insert, update on public.consumo_transcripcion to dictasalud_app;
  else
    raise notice 'Falta el usuario dictasalud_app.';
  end if;

  -- La Lambda solo lee lo necesario para ubicar el resultado y escribe el texto.
  if exists (select 1 from pg_roles where rolname = 'dictasalud_lambda') then
    grant usage on schema public to dictasalud_lambda;
    grant usage on type public.estado_transcripcion to dictasalud_lambda;
    grant select (id, profesional_id, estado, nombre_job, clave_resultado) on public.transcripciones to dictasalud_lambda;
    grant update (estado, texto, duracion_seg, motivo_fallo, finalizado_en) on public.transcripciones to dictasalud_lambda;
  else
    raise notice 'Falta el usuario dictasalud_lambda (lo usa la Lambda de transcripciones con autenticación IAM).';
  end if;
end $$;
