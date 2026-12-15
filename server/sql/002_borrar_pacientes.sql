-- Elimina las tablas de pacientes e informes (ya no se usan).
-- Ejecutar una vez con el usuario administrador (dictasalud_admin). Es seguro volver a ejecutarlo.
-- ATENCIÓN: borra los datos de forma permanente.
drop table if exists public.informes;
drop table if exists public.pacientes;
drop function if exists public.limitar_informes();
drop function if exists public.marcar_actualizado();
