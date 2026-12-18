// Prototipo: convierte la transcripción cruda de AWS Transcribe en un informe
// médico corregido y ordenado por prioridad de lectura, usando Claude en
// Amazon Bedrock (us-east-2, perfil de inferencia "us." para que los datos no
// salgan de EE. UU.).
//
// Uso:
//   node informe.mjs <transcripcion.txt> [haiku|sonnet|haiku45] [low|medium|high]
//
// Escribe en resultados/: el JSON estructurado, el informe en Markdown y el
// consumo de tokens con su costo estimado.

import { AnthropicBedrock } from "@anthropic-ai/bedrock-sdk";
// Bedrock solo acepta el SDK 0.x para modelos anteriores a 4.7 (Haiku 4.5).
import { AnthropicBedrock as AnthropicBedrockV0 } from "bedrock-sdk-v0";
import fs from "node:fs";
import path from "node:path";

// Perfiles "us.": la inferencia se hace solo en regiones de EE. UU.
// Requieren @anthropic-ai/bedrock-sdk 1.x.
const MODELOS = {
  haiku: "us.anthropic.claude-haiku-5-5",
  sonnet: "us.anthropic.claude-sonnet-5-5",
  haiku45: "us.anthropic.claude-haiku-4-5-20251001-v1:0",
};
const SIN_ESFUERZO = new Set(["haiku45"]); // Haiku 4.5 no acepta "effort"

// USD por millón de tokens (entrada, salida), tarifa Bedrock con perfil "us."
// (10 % sobre la tarifa global), diciembre 2026.
const PRECIOS = {
  haiku: { entrada: 0.11, salida: 0.55 },
  sonnet: { entrada: 2.2, salida: 11.0 },
  haiku45: { entrada: 1.1, salida: 5.5 },
};

const SISTEMA = `Eres un asistente de documentación clínica para médicos en Chile.
Recibes la transcripción automática (AWS Transcribe, español) de un dictado médico.
La transcripción tiene errores de reconocimiento de voz: palabras mal oídas, unidades
deformadas, puntuación mal puesta, números con punto decimal en vez de coma y frases
cortadas.

Tu tarea es devolver el informe corregido y ordenado. Reglas obligatorias:

1. No inventes información. Todo dato del informe debe estar en la transcripción.
   Si algo no se dijo (por ejemplo, la unidad de una dosis), no lo completes en
   silencio.
2. Corrige errores de reconocimiento cuando el contexto médico lo deja claro
   (por ejemplo "Cretirizina" → creatinina). Cada corrección que cambie una palabra,
   una cifra, una unidad o el sentido de una frase va en "palabras_dudosas", con lo
   transcrito, lo propuesto y el motivo.
3. Sé especialmente estricto con dosis, unidades, vías, frecuencias y con verbos que
   cambian una indicación (indicar, suspender, mantener, aumentar). Si una corrección
   afecta un fármaco o su dosis, márcala con riesgo "alto" aunque estés seguro.
4. Si no puedes deducir con seguridad qué se quiso decir, deja el texto como se
   transcribió, entre corchetes, y explícalo en "palabras_dudosas".
5. Usa formato chileno: coma decimal (2,5 mg), punto de miles (4.850), unidades
   estándar (mg/dL, mEq/L, pg/mL), grados de soplos en romanos (III/VI).
6. En "alertas" incluye solo lo que el médico debe ver de inmediato: valores fuera de
   rango de referencia habitual para adultos, fármacos suspendidos o ajustados,
   interacciones o contraindicaciones evidentes con los datos dictados, y dosis que
   quedaron incompletas o dudosas. No agregues diagnósticos ni conductas que el
   médico no dictó.
7. "diagnosticos" lleva solo los diagnósticos de esta consulta; las enfermedades
   previas van en "antecedentes", no se repiten.
8. Los nombres de fármacos suelen llegar deformados por sonido (por ejemplo
   "a Pixabahn" puede ser apixabán). Propón el fármaco que mejor calce por sonido y
   por contexto clínico (indicación, dosis, ajuste renal) y márcalo con riesgo alto.
   Las escalas también se deforman: un soplo se gradúa sobre VI ("3-4. -6" = III/VI)
   y "foco" mitral, aórtico, etc. puede oírse como otra palabra.
9. En las alertas describe el dato; no recomiendes conductas ni fármacos que el
   médico no dictó.
10. Escribe en español, frases breves y en tercera persona, como una ficha clínica.`;

const ESQUEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "diagnosticos",
    "indicaciones",
    "alertas",
    "motivo_consulta",
    "signos_vitales",
    "examen_fisico",
    "examenes",
    "antecedentes",
    "palabras_dudosas",
  ],
  properties: {
    diagnosticos: { type: "array", items: { type: "string" } },
    indicaciones: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["tipo", "detalle", "farmaco", "dosis", "via", "frecuencia"],
        properties: {
          tipo: {
            type: "string",
            enum: ["iniciar", "mantener", "ajustar", "suspender", "examen", "control", "otra"],
          },
          detalle: { type: "string", description: "La indicación completa en una frase" },
          farmaco: { type: "string", description: "Vacío si no es un fármaco" },
          dosis: { type: "string" },
          via: { type: "string" },
          frecuencia: { type: "string" },
        },
      },
    },
    alertas: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["nivel", "texto"],
        properties: {
          nivel: { type: "string", enum: ["alta", "media"] },
          texto: { type: "string" },
        },
      },
    },
    motivo_consulta: { type: "string" },
    signos_vitales: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["nombre", "valor"],
        properties: { nombre: { type: "string" }, valor: { type: "string" } },
      },
    },
    examen_fisico: { type: "array", items: { type: "string" } },
    examenes: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["nombre", "resultado", "fuera_de_rango"],
        properties: {
          nombre: { type: "string" },
          resultado: { type: "string" },
          fuera_de_rango: { type: "boolean" },
        },
      },
    },
    antecedentes: { type: "array", items: { type: "string" } },
    palabras_dudosas: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["transcrito", "propuesto", "motivo", "riesgo"],
        properties: {
          transcrito: { type: "string" },
          propuesto: { type: "string" },
          motivo: { type: "string" },
          riesgo: { type: "string", enum: ["alto", "bajo"] },
        },
      },
    },
  },
};

function aMarkdown(inf) {
  const l = [];
  const lista = (xs) => (xs.length ? xs.map((x) => `- ${x}`) : ["- (no dictado)"]);
  l.push("## 1. Diagnóstico e indicaciones", "", "**Diagnóstico**", ...lista(inf.diagnosticos), "");
  l.push("**Indicaciones**");
  for (const i of inf.indicaciones) {
    const marca = i.tipo === "suspender" ? "⛔ SUSPENDER: " : "";
    l.push(`- ${marca}${i.farmaco ? `**${i.farmaco}** ` : ""}${i.detalle}`);
  }
  l.push("", "## 2. Alertas");
  l.push(...(inf.alertas.length ? inf.alertas.map((a) => `- ${a.nivel === "alta" ? "🔴" : "🟡"} ${a.texto}`) : ["- Sin alertas"]));
  l.push("", "## 3. Motivo de consulta", inf.motivo_consulta || "(no dictado)");
  l.push("", "## 4. Examen físico y signos vitales");
  if (inf.signos_vitales.length) {
    l.push("", "| Signo | Valor |", "|---|---|", ...inf.signos_vitales.map((s) => `| ${s.nombre} | ${s.valor} |`), "");
  }
  l.push(...lista(inf.examen_fisico));
  l.push("", "## 5. Exámenes y laboratorio", "", "| Examen | Resultado | |", "|---|---|---|");
  l.push(...inf.examenes.map((e) => `| ${e.nombre} | ${e.resultado} | ${e.fuera_de_rango ? "⚠️ fuera de rango" : ""} |`));
  l.push("", "## 6. Antecedentes", ...lista(inf.antecedentes));
  l.push("", "## 7. Palabras dudosas para revisar", "", "| Transcrito | Propuesto | Riesgo | Motivo |", "|---|---|---|---|");
  l.push(...inf.palabras_dudosas.map((p) => `| ${p.transcrito} | ${p.propuesto} | ${p.riesgo === "alto" ? "🔴 alto" : "bajo"} | ${p.motivo} |`));
  return l.join("\n") + "\n";
}

async function main() {
  const [archivo, modelo = "haiku", esfuerzo = "medium"] = process.argv.slice(2);
  if (!archivo || !MODELOS[modelo]) {
    console.error("Uso: node informe.mjs <transcripcion.txt> [haiku|sonnet|haiku45] [low|medium|high]");
    process.exit(1);
  }
  const transcripcion = fs.readFileSync(archivo, "utf8").trim();
  const Cliente = SIN_ESFUERZO.has(modelo) ? AnthropicBedrockV0 : AnthropicBedrock;
  const client = new Cliente({ awsRegion: "us-east-2" });

  const inicio = Date.now();
  const resp = await client.messages.create({
    model: MODELOS[modelo],
    max_tokens: 16000,
    system: SISTEMA,
    output_config: {
      ...(SIN_ESFUERZO.has(modelo) ? {} : { effort: esfuerzo }),
      format: { type: "json_schema", schema: ESQUEMA },
    },
    messages: [{ role: "user", content: `<transcripcion>\n${transcripcion}\n</transcripcion>` }],
  });
  const segundos = (Date.now() - inicio) / 1000;

  if (resp.stop_reason !== "end_turn") {
    console.error("Respuesta incompleta:", resp.stop_reason, resp.stop_details ?? "");
    process.exit(2);
  }
  const texto = resp.content.find((b) => b.type === "text")?.text ?? "";
  const informe = JSON.parse(texto);

  const u = resp.usage;
  const p = PRECIOS[modelo];
  const costo = (u.input_tokens * p.entrada + u.output_tokens * p.salida) / 1e6;
  const consumo = {
    modelo: MODELOS[modelo],
    esfuerzo,
    segundos,
    palabras_transcripcion: transcripcion.split(/\s+/).length,
    tokens_entrada: u.input_tokens,
    tokens_salida: u.output_tokens,
    costo_usd: Number(costo.toFixed(6)),
  };

  const base = path.join("resultados", `${path.basename(archivo, ".txt")}-${modelo}-${esfuerzo}`);
  fs.mkdirSync("resultados", { recursive: true });
  fs.writeFileSync(`${base}.json`, JSON.stringify({ consumo, informe }, null, 2));
  fs.writeFileSync(`${base}.md`, aMarkdown(informe));
  console.log(JSON.stringify(consumo));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
