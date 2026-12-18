-- =====================================================================
-- Dictasalud · Proveedores de transcripción intercambiables (AWS Transcribe, Groq, ...)
-- Ejecutar con dictasalud_admin DESPUÉS de 002_transcripciones.sql y ANTES de publicar la API nueva.
-- Es seguro volver a ejecutarlo. No cambia nada para las filas existentes (quedan como 'aws').
--
-- - proveedor: motor que procesa (o procesó) cada transcripción. Los trabajos en curso terminan
--   con su motor aunque se cambie TRANSCRIPCION_PROVEEDOR.
-- - intentos / reintentar_en: cola del worker (src/tareas/transcriptor.js) para los proveedores
--   que responden en el momento, como Groq. reintentar_en también sirve de "arriendo": si el
--   worker se cae a mitad de un trabajo, otro lo retoma cuando vence.
-- =====================================================================

alter table public.transcripciones
  add column if not exists proveedor text not null default 'aws',
  add column if not exists intentos integer not null default 0,
  add column if not exists reintentar_en timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'transcripciones_proveedor_formato') then
    alter table public.transcripciones
      add constraint transcripciones_proveedor_formato check (proveedor ~ '^[a-z0-9_-]{1,20}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'transcripciones_intentos_rango') then
    alter table public.transcripciones
      add constraint transcripciones_intentos_rango check (intentos between 0 and 20);
  end if;
end $$;

-- Cola del worker: solo filas en proceso de proveedores sin evento de fin.
create index if not exists transcripciones_cola_idx
  on public.transcripciones (proveedor, reintentar_en, iniciado_en) where estado = 'procesando';

-- ---------- Permisos ----------
-- El worker usa su propio usuario (dictasalud_worker): así el usuario de la API sigue sin poder
-- escribir el texto clínico, igual que antes. Crearlo una vez como dictasalud_admin:
--   create user dictasalud_worker with password '...';   -- guardar en Secrets Manager: dictasalud/db-worker
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'dictasalud_app') then
    -- La API marca el proveedor al iniciar; el barrido cierra filas atascadas.
    grant update (proveedor, intentos, reintentar_en) on public.transcripciones to dictasalud_app;
  else
    raise notice 'Falta el usuario dictasalud_app.';
  end if;

  if exists (select 1 from pg_roles where rolname = 'dictasalud_worker') then
    grant usage on schema public to dictasalud_worker;
    grant usage on type public.estado_transcripcion to dictasalud_worker;
    grant select (id, profesional_id, estado, clave_audio, content_type, proveedor, intentos, reintentar_en, iniciado_en)
      on public.transcripciones to dictasalud_worker;
    grant update (estado, texto, duracion_seg, motivo_fallo, finalizado_en, intentos, reintentar_en,
                  proveedor, nombre_job, clave_resultado, iniciado_en)
      on public.transcripciones to dictasalud_worker;
  else
    raise notice 'Falta el usuario dictasalud_worker (lo usa el worker de Groq, src/tareas/transcriptor.js).';
  end if;
end $$;
