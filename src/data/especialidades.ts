// El id 'medico' se mantiene porque así está guardado en las fichas existentes.
// Los id se guardan en la ficha: si se agrega uno, actualizar también la API (rutas/perfil.js) y la base (sql/009_profesiones.sql).
export type Profesion =
  | 'medico'
  | 'odontologo'
  | 'enfermero'
  | 'matrona'
  | 'kinesiologo'
  | 'nutricionista'
  | 'psicologo'
  | 'fonoaudiologo'
  | 'tecnologo'
  | 'terapeuta'
  | 'quimico'
  | 'tens'
  | 'podologo'

export const PROFESIONES: { id: Profesion; nombre: string; detalle: string }[] = [
  { id: 'medico', nombre: 'Médico/a cirujano/a', detalle: 'Medicina general o especialidades: psiquiatría, pediatría, cardiología y más' },
  { id: 'odontologo', nombre: 'Odontólogo/a', detalle: 'Cirujano dentista: general o especialista' },
  { id: 'enfermero', nombre: 'Enfermero/a', detalle: 'Enfermería universitaria' },
  { id: 'matrona', nombre: 'Matrón/a', detalle: 'Obstetricia y puericultura' },
  { id: 'kinesiologo', nombre: 'Kinesiólogo/a', detalle: 'Kinesiología y rehabilitación' },
  { id: 'nutricionista', nombre: 'Nutricionista', detalle: 'Nutrición y dietética' },
  { id: 'psicologo', nombre: 'Psicólogo/a', detalle: 'Psicología clínica y de la salud' },
  { id: 'fonoaudiologo', nombre: 'Fonoaudiólogo/a', detalle: 'Voz, habla, lenguaje, audición y deglución' },
  { id: 'tecnologo', nombre: 'Tecnólogo/a médico/a', detalle: 'Laboratorio, imagenología, oftalmología y más' },
  { id: 'terapeuta', nombre: 'Terapeuta ocupacional', detalle: 'Rehabilitación y desempeño ocupacional' },
  { id: 'quimico', nombre: 'Químico/a farmacéutico/a', detalle: 'Farmacia clínica y comunitaria' },
  { id: 'tens', nombre: 'TENS', detalle: 'Técnico en Enfermería de Nivel Superior' },
  { id: 'podologo', nombre: 'Podólogo/a', detalle: 'Podología clínica' },
]

// Especialidades médicas reconocidas en Chile (CONACEM / Superintendencia de Salud).
const MEDICO = [
  'Medicina General',
  'Anatomía Patológica',
  'Anestesiología',
  'Cardiología',
  'Cirugía Cardiovascular',
  'Cirugía Coloproctológica',
  'Cirugía de Cabeza, Cuello y Maxilofacial',
  'Cirugía de Tórax',
  'Cirugía General',
  'Cirugía Pediátrica',
  'Cirugía Plástica y Reparadora',
  'Cirugía Vascular Periférica',
  'Dermatología',
  'Diabetología',
  'Endocrinología',
  'Endocrinología Pediátrica',
  'Enfermedades Respiratorias (Neumología)',
  'Enfermedades Respiratorias Pediátricas',
  'Gastroenterología',
  'Gastroenterología Pediátrica',
  'Genética Clínica',
  'Geriatría',
  'Ginecología y Obstetricia',
  'Ginecología Pediátrica y de la Adolescencia',
  'Hematología',
  'Hemato-Oncología Pediátrica',
  'Imagenología',
  'Infectología',
  'Infectología Pediátrica',
  'Inmunología',
  'Laboratorio Clínico',
  'Medicina del Deporte',
  'Medicina del Trabajo',
  'Medicina de Urgencia',
  'Medicina Familiar',
  'Medicina Física y Rehabilitación',
  'Medicina Intensiva Adulto',
  'Medicina Intensiva Pediátrica',
  'Medicina Interna',
  'Medicina Legal',
  'Medicina Materno Fetal',
  'Medicina Nuclear',
  'Medicina Paliativa',
  'Nefrología',
  'Nefrología Pediátrica',
  'Neonatología',
  'Neurocirugía',
  'Neurología',
  'Neurología Pediátrica',
  'Nutriología',
  'Oftalmología',
  'Oncología Médica',
  'Ortopedia y Traumatología',
  'Otorrinolaringología',
  'Pediatría',
  'Psiquiatría Adulto',
  'Psiquiatría Infantil y de la Adolescencia',
  'Radioterapia Oncológica',
  'Reumatología',
  'Salud Pública',
  'Urología',
]

const ENFERMERO = [
  'Atención Primaria de Salud (APS)',
  'Cuidados Intensivos Adulto',
  'Cuidados Intensivos Pediátricos',
  'Cuidados Intensivos Neonatales',
  'Cuidados Paliativos',
  'Diálisis y Nefrología',
  'Enfermería Médico-Quirúrgica',
  'Enfermería Oncológica',
  'Enfermería Pediátrica',
  'Gerontología y Geriatría',
  'Gestión y Administración en Salud',
  'Heridas, Ostomías y Pie Diabético',
  'Hospitalización Domiciliaria',
  'Neonatología',
  'Pabellón y Recuperación',
  'Prevención y Control de IAAS',
  'Salud Familiar y Comunitaria',
  'Salud Mental y Psiquiatría',
  'Salud Ocupacional',
  'Urgencia y Emergencia',
  'Docencia e Investigación',
]

const TENS = [
  'Atención Primaria de Salud (APS)',
  'Arsenalería y Pabellón',
  'Atención Domiciliaria',
  'Cuidados Intensivos (UCI / UTI)',
  'Diálisis',
  'Esterilización',
  'Farmacia',
  'Geriatría y ELEAM',
  'Hospitalización Adulto',
  'Imagenología',
  'Laboratorio Clínico',
  'Odontología',
  'Pediatría y Neonatología',
  'Rehabilitación',
  'Salud Mental',
  'Toma de Muestras',
  'Urgencia (SAPU / SAR / SU)',
  'Vacunatorio',
]

// Especialidades odontológicas reconocidas en Chile (CONACEO / Superintendencia de Salud).
const ODONTOLOGO = [
  'Odontología General',
  'Cirugía y Traumatología Bucal y Maxilofacial',
  'Endodoncia',
  'Imagenología Oral y Maxilofacial',
  'Implantología Bucomaxilofacial',
  'Odontogeriatría',
  'Odontología Legal y Forense',
  'Odontopediatría',
  'Ortodoncia y Ortopedia Dentomaxilofacial',
  'Patología Bucomaxilofacial',
  'Periodoncia',
  'Rehabilitación Oral',
  'Salud Pública Odontológica',
  'Trastornos Temporomandibulares y Dolor Orofacial',
]

const MATRONA = [
  'Atención Primaria de Salud (APS)',
  'Alto Riesgo Obstétrico',
  'Ecografía Obstétrica y Ginecológica',
  'Ginecología',
  'Neonatología',
  'Partos y Preparto',
  'Puerperio',
  'Salud Sexual y Reproductiva',
  'Urgencia Ginecobstétrica',
]

const KINESIOLOGO = [
  'Kinesiología General',
  'Kinesiología Cardiorrespiratoria',
  'Kinesiología Deportiva',
  'Kinesiología Intensiva (UCI)',
  'Kinesiología Musculoesquelética y Traumatológica',
  'Kinesiología Neurológica',
  'Kinesiología Pediátrica',
  'Rehabilitación Geriátrica',
  'Rehabilitación de Piso Pélvico',
  'Atención Primaria de Salud (APS)',
]

const NUTRICIONISTA = [
  'Nutrición Clínica Adulto',
  'Nutrición Clínica Pediátrica',
  'Nutrición Deportiva',
  'Nutrición en Enfermedades Crónicas',
  'Nutrición Oncológica',
  'Nutrición Renal',
  'Soporte Nutricional (UCI)',
  'Trastornos de la Conducta Alimentaria',
  'Atención Primaria de Salud (APS)',
]

const PSICOLOGO = [
  'Psicología Clínica Adultos',
  'Psicología Clínica Infanto-Juvenil',
  'Neuropsicología',
  'Psicología de la Salud',
  'Psicología en Adicciones',
  'Psicooncología',
  'Salud Mental Comunitaria',
  'Terapia de Pareja y Familia',
  'Atención Primaria de Salud (APS)',
]

const FONOAUDIOLOGO = [
  'Audiología',
  'Deglución y Disfagia',
  'Lenguaje Infantil',
  'Motricidad Orofacial',
  'Neurorrehabilitación',
  'Voz',
  'Atención Primaria de Salud (APS)',
]

const TECNOLOGO = [
  'Bioanálisis Clínico, Hematología y Banco de Sangre',
  'Imagenología y Física Médica',
  'Morfofisiopatología y Citodiagnóstico',
  'Oftalmología y Optometría',
  'Otorrinolaringología',
  'Perfusión',
]

const TERAPEUTA = [
  'Rehabilitación Física',
  'Neurorrehabilitación',
  'Salud Mental',
  'Pediatría e Integración Sensorial',
  'Geriatría',
  'Atención Primaria de Salud (APS)',
]

const QUIMICO = [
  'Farmacia Clínica Hospitalaria',
  'Farmacia Comunitaria',
  'Farmacia Oncológica',
  'Farmacovigilancia',
  'Atención Primaria de Salud (APS)',
]

const PODOLOGO = ['Podología Clínica', 'Pie Diabético', 'Podología Deportiva', 'Podología Geriátrica']

export const ESPECIALIDADES: Record<Profesion, string[]> = {
  medico: MEDICO,
  odontologo: ODONTOLOGO,
  enfermero: ENFERMERO,
  matrona: MATRONA,
  kinesiologo: KINESIOLOGO,
  nutricionista: NUTRICIONISTA,
  psicologo: PSICOLOGO,
  fonoaudiologo: FONOAUDIOLOGO,
  tecnologo: TECNOLOGO,
  terapeuta: TERAPEUTA,
  quimico: QUIMICO,
  tens: TENS,
  podologo: PODOLOGO,
}

export const OTRA = 'Otra'
