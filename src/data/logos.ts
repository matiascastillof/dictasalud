// Logos de las principales redes de salud de Chile, en public/logos/.
// Fuentes: sitios oficiales de cada red y Wikimedia Commons (diciembre 2026).
// Se elige la red por el nombre del establecimiento del listado DEIS.

import type { Lugar } from '../components/LugarTrabajo'

export type Red = {
  id: string
  nombre: string
  archivo: string
  /** Coincide con el nombre del establecimiento. */
  patron: RegExp
  /** Nombres que contienen el patrón pero no son de la red. */
  excluir?: RegExp
}

/** Redes privadas, mutuales y universidades. El orden importa: gana la primera que coincide. */
export const REDES: Red[] = [
  { id: 'achs', nombre: 'ACHS', archivo: 'achs.svg', patron: /\bachs\b|asociaci[oó]n chilena de seguridad|hospital del trabajador/i },
  { id: 'mutual', nombre: 'Mutual de Seguridad', archivo: 'mutual.png', patron: /\bmutual\b/i },
  { id: 'ist', nombre: 'IST', archivo: 'ist.png', patron: /\bist\b|instituto de seguridad del trabaj/i },
  { id: 'integramedica', nombre: 'IntegraMédica', archivo: 'integramedica.svg', patron: /integra ?m[eé]dica/i },
  { id: 'bupa', nombre: 'Bupa', archivo: 'bupa.svg', patron: /\bbupa\b/i },
  { id: 'redsalud', nombre: 'RedSalud', archivo: 'redsalud.svg', patron: /\bred ?salud\b/i },
  { id: 'ucchristus', nombre: 'UC Christus', archivo: 'ucchristus.png', patron: /christus/i },
  { id: 'davila', nombre: 'Clínica Dávila', archivo: 'davila.png', patron: /\bd[aá]vila\b/i },
  {
    id: 'santamaria',
    nombre: 'Clínica Santa María',
    archivo: 'santamaria.png',
    patron: /cl[ií]nica santa mar[ií]a|santa mar[ií]a la dehesa|servicios m[eé]dicos santa mar[ií]a/i,
  },
  {
    id: 'alemana',
    nombre: 'Clínica Alemana',
    archivo: 'alemana.svg',
    patron: /\balemana\b/i,
    // Villa Alemana es una comuna; las clínicas alemanas del sur son otras instituciones.
    excluir: /villa alemana|alemana (de )?(temuco|valdivia|osorno|puerto montt)/i,
  },
  { id: 'clinicalascondes', nombre: 'Clínica Las Condes', archivo: 'clinicalascondes.png', patron: /cl[ií]nica las condes/i },
  { id: 'meds', nombre: 'MEDS', archivo: 'meds.png', patron: /\bmeds\b/i },
  { id: 'uandes', nombre: 'Clínica Universidad de los Andes', archivo: 'uandes.png', patron: /universidad de los andes/i },
  { id: 'andessalud', nombre: 'Andes Salud', archivo: 'andessalud.png', patron: /\bandes salud\b/i },
  { id: 'vidaintegra', nombre: 'Vida Integra', archivo: 'vidaintegra.png', patron: /\bvida ?integra\b/i },
  { id: 'davita', nombre: 'DaVita', archivo: 'davita.svg', patron: /\bdavita\b/i },
  { id: 'teleton', nombre: 'Teletón', archivo: 'teleton.svg', patron: /\btelet[oó]n\b/i },
  // Solo la clínica: el CESFAM y el SAPU de Reñaca Alto son públicos.
  { id: 'renaca', nombre: 'Clínica Reñaca', archivo: 'renaca.svg', patron: /cl[ií]nica re[ñn]aca/i },

  // Agregadas en diciembre 2026. Mientras falte el archivo en public/logos/, se usa el emblema.
  // MegaSalud hoy es parte de RedSalud: sus centros usan el logo de RedSalud.
  { id: 'megasalud', nombre: 'RedSalud', archivo: 'redsalud.svg', patron: /\bmega ?salud\b/i },
  { id: 'unosalud', nombre: 'Uno Salud Dental', archivo: 'unosalud.png', patron: /\buno salud\b/i },
  { id: 'indisa', nombre: 'Clínica Indisa', archivo: 'indisa.png', patron: /\bindisa\b/i },
  { id: 'falp', nombre: 'Fundación Arturo López Pérez', archivo: 'falp.png', patron: /arturo l[oó]pez|\bfalp\b/i },
  { id: 'uchile', nombre: 'Universidad de Chile', archivo: 'uchile.png', patron: /universidad de chile/i },
  { id: 'hcvm', nombre: 'Hospital Clínico Viña del Mar', archivo: 'hcvm.png', patron: /hospital cl[ií]nico vi[ñn]a del mar/i },
  { id: 'ciudaddelmar', nombre: 'Clínica Ciudad del Mar', archivo: 'ciudaddelmar.png', patron: /cl[ií]nica ciudad del mar/i },
  { id: 'alemanatemuco', nombre: 'Clínica Alemana de Temuco', archivo: 'alemanavaldivia.png', patron: /cl[ií]nica alemana (de )?temuco/i },
  { id: 'alemanavaldivia', nombre: 'Clínica Alemana de Valdivia', archivo: 'alemanavaldivia.png', patron: /cl[ií]nica alemana (de )?valdivia/i },
  { id: 'alemanaosorno', nombre: 'Clínica Alemana de Osorno', archivo: 'alemanaosorno.png', patron: /cl[ií]nica alemana (de )?osorno/i },
  { id: 'sanatorioaleman', nombre: 'Clínica Sanatorio Alemán', archivo: 'sanatorioaleman.png', patron: /sanatorio alem[aá]n/i },
  { id: 'nephrocare', nombre: 'Fresenius Medical Care (NephroCare)', archivo: 'nephrocare.png', patron: /\bnephrocare\b/i },
  { id: 'cruzroja', nombre: 'Cruz Roja Chilena', archivo: 'cruzroja.png', patron: /\bcruz roja\b/i },
  { id: 'coaniquem', nombre: 'Coaniquem', archivo: 'coaniquem.png', patron: /\bcoaniquem\b/i },
  { id: 'conin', nombre: 'Fundación CONIN', archivo: 'conin.png', patron: /\bconin\b/i },
  { id: 'codelco', nombre: 'Codelco', archivo: 'codelco.png', patron: /\bcodelco\b|hospital del cobre/i },
  { id: 'ust', nombre: 'Universidad Santo Tomás', archivo: 'ust.png', patron: /universidad santo tom[aá]s/i },
  { id: 'uss', nombre: 'Universidad San Sebastián', archivo: 'uss.png', patron: /universidad san sebasti[aá]n/i },
  // Agregadas el 18-12-2026 (segunda ronda): clínicas y cadenas sin logo.
  { id: 'clinicabiobio', nombre: 'Clínica Biobío', archivo: 'clinicabiobio.png', patron: /cl[ií]nica bio ?b[ií]o/i },
  { id: 'clinicaiquique', nombre: 'RedSalud', archivo: 'redsalud.svg', patron: /cl[ií]nica iquique/i },
  { id: 'tarapaca', nombre: 'Interclínica', archivo: 'interclinica.png', patron: /cl[ií]nica tarapac[aá]/i },
  { id: 'laportada', nombre: 'ACHS Salud', archivo: 'achs.svg', patron: /cl[ií]nica la portada/i },
  { id: 'cumbresdelnorte', nombre: 'Clínica Cumbres del Norte', archivo: 'cumbresdelnorte.png', patron: /cumbres del norte/i },
  { id: 'uantofagasta', nombre: 'Universidad de Antofagasta', archivo: 'uantofagasta.png', patron: /universidad de antofagasta/i },
  { id: 'regionalelqui', nombre: 'RedSalud', archivo: 'redsalud.svg', patron: /cl[ií]nica regional elqui/i },
  { id: 'loscarrera', nombre: 'Interclínica', archivo: 'interclinica.png', patron: /cl[ií]nica los carrera/i },
  { id: 'miraflores', nombre: 'Clínica Miraflores', archivo: 'miraflores.png', patron: /cl[ií]nica miraflores/i },
  { id: 'clinicavalparaiso', nombre: 'RedSalud', archivo: 'redsalud.svg', patron: /cl[ií]nica valpara[ií]so/i },
  { id: 'sanatoriomaritimo', nombre: 'Sanatorio Marítimo San Juan de Dios', archivo: 'sanatoriomaritimo.png', patron: /sanatorio mar[ií]timo/i },
  { id: 'rioblanco', nombre: 'Clínica Río Blanco', archivo: 'rioblanco.png', patron: /cl[ií]nica r[ií]o blanco/i },
  { id: 'isamedica', nombre: 'Andes Salud', archivo: 'andessalud.png', patron: /isam[eé]dica/i },
  // Interclínica: Los Leones (La Calera) y San José (Arica). RedSalud: Clínica Integral de Rancagua.
  { id: 'losleones', nombre: 'Interclínica', archivo: 'interclinica.png', patron: /cl[ií]nica los leones/i },
  { id: 'sanjosearica', nombre: 'Interclínica', archivo: 'interclinica.png', patron: /^cl[ií]nica san jos[eé]$/i },
  { id: 'integralrancagua', nombre: 'RedSalud', archivo: 'redsalud.svg', patron: /cl[ií]nica de salud integral/i },
  { id: 'fusat', nombre: 'Hospital Clínico Fusat', archivo: 'fusat.png', patron: /\bfusat\b/i },
  { id: 'lircay', nombre: 'ACHS Salud', archivo: 'achs.svg', patron: /cl[ií]nica (regional )?lircay/i },
  { id: 'ucm', nombre: 'Universidad Católica del Maule', archivo: 'ucm.png', patron: /cat[oó]lica del maule/i },
  { id: 'adventista', nombre: 'Clínica Adventista Los Ángeles', archivo: 'adventista.png', patron: /cl[ií]nica adventista/i },
  // Solo la de Los Ángeles: no la Clínica Oftalmológica Los Andes ni la de la Universidad de los Andes.
  { id: 'clinicalosandes', nombre: 'ACHS Salud', archivo: 'achs.svg', patron: /^cl[ií]nica los andes$/i },
  { id: 'clinicapuertomontt', nombre: 'Clínica Puerto Montt', archivo: 'clinicapuertomontt.png', patron: /cl[ií]nica puerto montt/i },
  { id: 'puertovaras', nombre: 'Interclínica', archivo: 'interclinica.png', patron: /cl[ií]nica (de )?puerto varas/i },
  { id: 'magallanes', nombre: 'RedSalud', archivo: 'redsalud.svg', patron: /cl[ií]nica magallanes/i },
  { id: 'hospitalprofesor', nombre: 'Clínica Hospital del Profesor', archivo: 'hospitalprofesor.png', patron: /hospital del profesor/i },
  { id: 'cordillera', nombre: 'Interclínica', archivo: 'interclinica.png', patron: /cl[ií]nica cordillera/i },
  { id: 'juanpablo', nombre: 'Clínica Juan Pablo II', archivo: 'juanpablo.png', patron: /cl[ií]nica juan pablo ii/i },
  { id: 'astra', nombre: 'Clínica Astra', archivo: 'astra.png', patron: /cl[ií]nica astra/i },
  { id: 'monteblanco', nombre: 'Clínica Monteblanco', archivo: 'monteblanco.png', patron: /cl[ií]nica monteblanco/i },
  { id: 'gantz', nombre: 'Fundación Gantz', archivo: 'gantz.png', patron: /fundaci[oó]n gantz/i },
  { id: 'lasamapolas', nombre: 'Clínica Las Amapolas', archivo: 'lasamapolas.png', patron: /cl[ií]nica las amapolas/i },
  { id: 'oas', nombre: 'Odontología Avanzada Sonríe (OAS)', archivo: 'oas.png', patron: /odontolog[ií]a avanzada sonr[ií]e/i },
  { id: 'nuara', nombre: 'Nuara', archivo: 'nuara.png', patron: /\bnuara\b/i },
  { id: 'imatecsalud', nombre: 'ImatecSalud', archivo: 'imatecsalud.png', patron: /imatec ?salud/i },
  { id: 'medicenter', nombre: 'Medicenter', archivo: 'medicenter.png', patron: /\bmedicenter\b/i },
  { id: 'cmtsalud', nombre: 'CMT Salud', archivo: 'cmtsalud.png', patron: /\bcmt salud\b/i },
]

/** Logo de la red pública: Ministerio de Salud, Gobierno de Chile. */
export const MINSAL: Red = { id: 'minsal', nombre: 'Ministerio de Salud', archivo: 'minsal.svg', patron: /$^/ }

/** Red a la que pertenece el lugar, o null si no hay logo conocido (se usa un emblema). */
export function redDeLugar(lugar: Lugar): Red | null {
  if (lugar.tipo !== 'centro') return null
  const { nombre, sistema } = lugar.centro
  const red = REDES.find((r) => r.patron.test(nombre) && !r.excluir?.test(nombre))
  if (red) return red
  return sistema === 'publico' ? MINSAL : null
}
