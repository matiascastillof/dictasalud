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

export { SISTEMA, ESQUEMA, aMarkdown };
