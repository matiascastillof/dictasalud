-- =====================================================================
-- Dictasalud · Informe ordenado con IA automático para los audios subidos.
-- Ejecutar con dictasalud_admin ANTES de publicar la API y el worker nuevos. Es seguro volver a ejecutarlo.
--
-- Al iniciar una transcripción, la API la marca con informe_estado = 'pendiente'. Cuando la
-- transcripción termina (Groq o Amazon Transcribe), el worker (dictasalud-transcriptor) toma el
-- texto, pide el informe al proveedor de informe (INFORME_PROVEEDOR) y lo guarda aquí.
--   pendiente → listo | fallido | omitido (cuota diaria agotada o texto muy corto/largo)
-- Las filas antiguas quedan con informe_estado null: se ven como texto corrido, igual que antes.
-- =====================================================================

alter table public.transcripciones
  add column if not exists informe jsonb,
  add column if not exists informe_estado text,
  add column if not exists informe_intentos integer not null default 0,
  add column if not exists informe_reintentar_en timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'transcripciones_informe_estado_check') then
    alter table public.transcripciones
      add constraint transcripciones_informe_estado_check
      check (informe_estado is null or informe_estado in ('pendiente', 'listo', 'fallido', 'omitido'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'transcripciones_informe_intentos_check') then
    alter table public.transcripciones
      add constraint transcripciones_informe_intentos_check check (informe_intentos between 0 and 20);
  end if;
end $$;

-- Cola del worker: transcripciones terminadas que esperan su informe.
create index if not exists transcripciones_cola_informe_idx
  on public.transcripciones (informe_reintentar_en, finalizado_en)
  where estado = 'completada' and informe_estado = 'pendiente';

-- ---------- Permisos ----------
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'dictasalud_app') then
    -- La API solo marca la fila como pendiente al iniciar; no escribe el informe.
    grant update (informe_estado) on public.transcripciones to dictasalud_app;
  else
    raise notice 'Falta el usuario dictasalud_app.';
  end if;

  if exists (select 1 from pg_roles where rolname = 'dictasalud_worker') then
    grant select (texto, finalizado_en, informe, informe_estado, informe_intentos, informe_reintentar_en)
      on public.transcripciones to dictasalud_worker;
    grant update (informe, informe_estado, informe_intentos, informe_reintentar_en)
      on public.transcripciones to dictasalud_worker;
    -- Cuota diaria de IA (la misma de «Ordenar con IA», tabla de sql/008).
    if to_regclass('public.consumo_ia') is not null then
      grant select, insert, update (llamadas, tokens_entrada, tokens_salida) on public.consumo_ia to dictasalud_worker;
    else
      raise notice 'Falta la tabla consumo_ia: ejecuta antes sql/008_informe_ia.sql.';
    end if;
  else
    raise notice 'Falta el usuario dictasalud_worker (lo usa src/tareas/transcriptor.js).';
  end if;
end $$;
