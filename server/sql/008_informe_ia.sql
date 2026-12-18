-- =====================================================================
-- Dictasalud · «Ordenar con IA» en Finalizar informe (POST /api/informes/estructurar).
-- Ejecutar con dictasalud_admin ANTES de publicar la API nueva. Es seguro volver a ejecutarlo.
--
-- consumo_ia: llamadas por profesional y día (hora de Chile), para la cuota diaria
-- (IA_CUOTA_DIARIA) y para medir el costo real (tokens de entrada y salida).
-- No guarda texto clínico.
-- =====================================================================

create table if not exists public.consumo_ia (
  profesional_id uuid    not null references public.profesionales (id) on delete cascade,
  dia            date    not null,
  llamadas       integer not null default 0 check (llamadas >= 0),
  tokens_entrada bigint  not null default 0 check (tokens_entrada >= 0),
  tokens_salida  bigint  not null default 0 check (tokens_salida >= 0),
  primary key (profesional_id, dia)
);

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'dictasalud_app') then
    grant select, insert, update (llamadas, tokens_entrada, tokens_salida) on public.consumo_ia to dictasalud_app;
  else
    raise notice 'Falta el usuario dictasalud_app.';
  end if;
end $$;
