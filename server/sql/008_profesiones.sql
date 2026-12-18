-- Más profesiones de la salud en el registro (mismos id que src/data/especialidades.ts).
-- Ejecutar con el usuario administrador (dictasalud_admin) ANTES de publicar la API nueva.
-- Es seguro volver a ejecutarlo.
alter table public.profesionales drop constraint if exists profesionales_profesion_check;
alter table public.profesionales add constraint profesionales_profesion_check
  check (profesion in (
    'medico', 'odontologo', 'enfermero', 'matrona', 'kinesiologo', 'nutricionista', 'psicologo',
    'fonoaudiologo', 'tecnologo', 'terapeuta', 'quimico', 'tens', 'podologo'
  ));
