# Prototipo: informe médico con IA (Claude en Amazon Bedrock)

Toma la transcripción cruda de AWS Transcribe y devuelve un informe corregido y
ordenado por prioridad de lectura: 1) diagnóstico e indicaciones, 2) alertas,
3) motivo de consulta, 4) examen físico y signos vitales, 5) exámenes,
6) antecedentes, 7) palabras dudosas para revisar.

No está integrado a la API ni desplegado.

```bash
npm install
node informe.mjs ejemplos/insuficiencia-cardiaca.txt haiku45   # Claude Haiku 4.5
node informe.mjs ejemplos/insuficiencia-cardiaca.txt haiku     # Claude Haiku 5.5
node informe.mjs ejemplos/insuficiencia-cardiaca.txt sonnet    # Claude Sonnet 5.5
```

Usa perfiles de inferencia `us.` en us-east-2 (los datos se procesan solo en EE. UU.).
Resultados (JSON, Markdown y consumo de tokens) quedan en `resultados/`.

Estado al 2026-12-15: Haiku 4.5 funciona. Haiku 5.5 y Sonnet 5.5 responden
"not available for this account" hasta que AWS Support los habilite.

Precios Bedrock (USD por millón de tokens, perfil `us.`, +10 % sobre global):
Haiku 4.5 1,10 / 5,50 · Haiku 5.5 0,11 / 0,55 · Sonnet 5.5 2,20 / 11,00.
