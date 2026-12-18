# Prueba Groq: Whisper + estructuración del informe (2026-12-16)

Audio: dictado de prueba (caso ficticio de insuficiencia cardíaca, 104 s, WhatsApp .ogg),
el mismo que se pasó por AWS Transcribe (`resultados/transcribe.txt`). Texto leído: `resultados/original.txt`.
Precios oficiales de console.groq.com/docs/models al 2026-12-16.

## 1. Transcripción

"Con prompt" = se le pasa a Whisper una frase con ~20 términos del mismo vocabulario
que usa Transcribe (`dictasalud-medico`); ninguno es exclusivo de este caso.

| | Transcribe (vocabulario) | Whisper v3 sin prompt | Whisper v3 con prompt | Turbo sin prompt | Turbo con prompt |
|---|---|---|---|---|---|
| Error por palabra (WER) | **19,5 %** | 63,5 % | 27,0 % | 35,8 % | 27,0 % |
| Errores clínicos (de 15 datos críticos) | 8 | se come los primeros 30 s | **6** | 10 | 8 |
| Tiempo | no medido (batch) | 1,5 s | 2,2 s | 1,1 s | 1,2 s |
| Costo de este audio (USD) | 0,0104 | 0,0032 | 0,0032 | 0,0012 | 0,0012 |
| Costo por hora (USD) | 0,36 | 0,111 | 0,111 | 0,04 | 0,04 |

El WER castiga igual a todos por "dos" → "2", "III/VI" → "3-4", etc.

### Datos críticos, uno por uno

| Dato dictado | Transcribe | Whisper v3 + prompt | Turbo + prompt |
|---|---|---|---|
| saturación 91 % | ✅ | ❌ **21 %** | ✅ |
| creatinina 2,1 mg/dL | ❌ "Cretirizina" | ✅ | ✅ |
| potasio 5,4 mEq/L | ❌ unidad ("Eso, eso") | ❌ sin unidad | ❌ sin unidad |
| NT-proBNP 4.850 pg/mL | ⚠️ "4,850" (en Chile se lee 4,85) | ✅ 4850 | ✅ 4850 |
| hemoglobina glicosilada 8,7 % | ✅ (glicoxilada) | ✅ | ✅ |
| **insuficiencia** cardíaca (dx) | ✅ | ✅ | ❌ "**suficiencia** cardíaca" |
| furosemida 40 mg c/**12** h | ✅ | ✅ | ❌ **cada 2 horas** |
| bisoprolol 2,5 **mg** | ❌ "2.5 g" | ❌ "gramos" | ❌ "gr" |
| apixabán | ❌ "a Pixabahn" | ✅ Apixaban | ✅ apixaban |
| se **suspende** la metformina | ❌ "se supone" | ❌ "se supone" | ❌ "se supone" |
| soplo grado III/VI | ❌ "3-4. -6" | ❌ "3, VAE-4, ION-6" | ❌ "3, vae-4. 6" |
| foco mitral | ❌ "Enfoque mineral" | ❌ "Enfoco mineral" | ❌ "Enfoco mineral" |
| control de electrolitos | ✅ | ✅ | ❌ "controla los estrolitos" |
| examen físico / FC 104 / 36,8 ° | ✅ | ⚠️ "Laxación en físico" | ✅ |

Los tres oyeron "gramos" y "se supone": probablemente el audio suena así, no es un fallo exclusivo de un motor.

**Hallazgo importante:** Whisper v3 *sin prompt* descarta los primeros 30 s del audio (devuelve "Gracias." y salta
a "frecuencia cardíaca"). Repetido 3 veces, mismo resultado. Con el prompt se arregla, así que en producción el prompt
es obligatorio.

## 2. Estructuración del informe (entrada: Whisper v3 con prompt)

Mismo prompt del sistema y mismo esquema JSON que `informe.mjs` (Haiku 4.5). Ojo: ese prompt trae pistas sacadas de
este mismo caso ("a Pixabahn", "3-4. -6", "foco"), así que los resultados son optimistas para todos los modelos.

| | GPT-OSS 20B | GPT-OSS 120B | Qwen 3.8 27B (preview) | Haiku 4.5 (Bedrock, sobre Transcribe) |
|---|---|---|---|---|
| Tiempo | 6,4 s | 7,7 s | 3,6 s | 8 s |
| Tokens entrada / salida | 1.614 / 5.669 (4.667 razonando) | 1.614 / 4.763 (3.499 razonando) | 1.049 / 1.454 | 2.420 / 1.591 |
| Costo por informe (USD) | **0,0023** | 0,0039 | 0,0067 | 0,011 |
| Bisoprolol g → mg (riesgo alto) | ✅ | ✅ | ✅ | ✅ |
| Saturación 21 % marcada | ❌ la deja como "bajo" | 🟡 riesgo alto, sin proponer valor | ✅ propone 91 % | (Transcribe ya traía 91) |
| Metformina | ❌ **desaparece** | ❌ **desaparece** (lo marca "bajo") | ✅ suspender, riesgo alto | 🟡 deja la duda marcada alta |
| Ecocardiograma y electrolitos | ❌ **desaparecen** | ✅ | ❌ "Estudio complementario", "Control en 24 h" | ✅ |
| Foco mitral | ❌ | ❌ | ✅ | ❌ |
| Inventa datos | "oral", unidades | "oral", mEq/L | mEq/L | no |
| Falla de formato JSON | 0/1 | 1/3 (reintento OK) | 0/1 | 0 |

GPT-OSS 120B sobre la salida de Transcribe: corrige creatinina y apixabán (alto), pero vuelve a borrar la metformina
marcándolo "bajo".

## Precios usados (USD)
Whisper v3 0,111/h · Turbo 0,04/h (mínimo 10 s por audio) · GPT-OSS 20B 0,17/0,36 por millón · GPT-OSS 120B 0,33/0,71 ·
Qwen 3.8 27B 0,80/4,00 · Transcribe 0,006/min (cifra usada en el informe de carga).

## Cómo repetir
`node transcribir.mjs` y `node estructurar.mjs <transcripcion.txt> <modelo>` (desde esta carpeta, con los resultados en
`resultados/`). La key se lee de `~/Documents/dictasalud/groq_api_key.txt` y nunca se imprime.
