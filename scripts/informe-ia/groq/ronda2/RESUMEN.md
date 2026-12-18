# Ronda 2 Groq: Whisper large v3 + GPT-OSS 120B con varios audios y ruido (2026-12-17)

## Qué se probó
- 4 dictados: el audio real de Francisco (insuficiencia cardíaca, WhatsApp) y 3 dictados ficticios nuevos leídos con voces
  chilenas sintéticas (neumonía: voz masculina; diabetes y trombosis venosa profunda: voz femenina, esta última un 12 % más rápida).
- 5 versiones de cada uno: limpio; ventilación (ruido rosa) a 15 dB y 5 dB; sala de espera (murmullo de ~12 voces y un
  llamado por altavoz) a 15 dB y 5 dB. 15 dB ≈ consulta con aire acondicionado; 5 dB ≈ el ruido casi tapa la voz.
- 20 audios → Whisper large v3 (con prompt de vocabulario) → GPT-OSS 120B (mismo prompt y esquema que el prototipo de Haiku).
- Se puntúan 16 a 18 datos críticos por caso (signos vitales, laboratorio, fármaco + dosis + frecuencia, suspender/mantener,
  controles) con reglas automáticas (`evaluar.mjs`), revisadas a mano en los casos dudosos.

## Resultado: % de datos críticos correctos

| Condición | Sintéticos: transcripción | Sintéticos: informe | Real: transcripción | Real: informe |
|---|---|---|---|---|
| Limpio | 91 % | 96 % | 69 % | 81 % |
| Ventilación 15 dB | 91 % | 92 % | 38 % | 50 % |
| Ventilación 5 dB | 89 % | 96 % | 25 % | 38 % |
| Sala de espera 15 dB | 91 % | 98 % | 50 % | 88 % * |
| Sala de espera 5 dB | 85 % | 92 % | 25 % | 13 % |

\* El prompt del informe trae pistas sacadas de este mismo caso, así que las cifras del informe real son optimistas.

## Lo que más importa

1. **La voz sintética engaña.** Con voz sintética Whisper casi no se inmuta con el ruido. Con la voz real se derrumba:
   ya con ruido moderado de ventilación se saltó la primera mitad del dictado sin avisar, y con ruido fuerte **inventó
   frases completas** ("En el año 2017, se realizaron las tratamientos de acenocumarol, con la ayuda de la Fiscalía de la Nación…").
2. **Errores peligrosos que pasaron al informe:**
   - Furosemida "40 mg endovenosa **cada 2 horas**" (dictado: cada 12) quedó como indicación, sin marca de duda (real, ventilación 5 dB).
   - "2,5 gramos de diapisabana" → el modelo propuso **diltiazem 2,5 mg**, un fármaco que nadie dictó (lo marcó como riesgo alto).
   - Metformina: en ningún informe del audio real quedó "suspender"; en uno quedó **"mantener metformina"**.
   - Peso 70 → "75" (TVP, sala de espera 5 dB). El modelo sí lo detectó: alertó que 70 mg no calza con 1 mg/kg.
3. **Omisiones del informe:** "No usar antiinflamatorios" desapareció en 3 de 5 informes de TVP; en uno se perdió la dosis
   de enoxaparina (quedó solo "1 mg/kg").
4. **Lo que salió bien:** con voz clara el modelo corrige bien los nombres de fármacos mal oídos (cefriaxón → ceftriaxona,
   ribaroxaban → rivaroxabán, empaglifloxina → empagliflozina) y conserva dosis y verbos (suspender losartán y glibenclamida,
   mantener enalapril).
5. Saturación "21 %" se repite en todas las versiones del audio real: es sistemático en Whisper con esa grabación.
6. GPT-OSS 120B dio 1 JSON inválido en 20 llamadas (el reintento funcionó).

## Tiempo y costo
- Whisper 1,5–3,6 s por audio de 80–104 s; GPT-OSS 120B 5–11 s. Total 7–14 s por dictado.
- Costo medio por dictado: **US$ 0,0058** (Whisper ~0,003 + informe ~0,0027). Toda la ronda: US$ 0,11 (cubierto por el plan gratis).
- Referencia AWS: Transcribe (~0,010) + Haiku 4.5 (~0,011) ≈ US$ 0,021 por dictado.
- El plan gratis frenó cada llamada a GPT-OSS 120B con esperas de 6 a 40 s (límite de tokens por minuto): sirve para pruebas, no para uso real.

## Qué falta para decidir
- Pasar estos mismos 20 audios por AWS Transcribe para saber si el derrumbe con voz real y ruido es de Whisper o del audio
  (costo ~US$ 0,18).
- Dictados reales de Francisco (2 o 3, uno con ruido real).
- Defensas si se usa Whisper: cortar el audio en trozos de ≤30 s con detección de voz, descartar segmentos con
  `no_speech_prob` alto o texto que no calza, y avisar al médico cuando una parte del audio quedó sin transcribir.

## Archivos
`casos/` textos leídos · `salidas/` transcripción + informe + consumo de cada audio · `detalle.json` qué dato falló en cada uno ·
audios de muestra en `~/Documents/dictasalud/audios-prueba-groq/`.
