import { ConverseCommand } from '@aws-sdk/client-bedrock-runtime';
import { ErrorProveedor, errorDeRed, errorDesdeRespuesta } from '../errores.js';

export const URL_GROQ_CHAT = 'https://api.groq.com/openai/v1/chat/completions';

/**
 * Proveedores del informe estructurado. Contrato:
 *   nombre, externo (true si el texto sale de AWS),
 *   generar({ sistema, texto, maxTokens, alUso }) → string con la respuesta del modelo (JSON sin validar).
 *   alUso({ entrada, salida }) es opcional: recibe los tokens consumidos, si el proveedor los informa.
 * El prompt, el esquema y la validación son comunes (./index.js), así comparar o cambiar de motor
 * no cambia el resultado esperado.
 */

/** Haiku (u otro modelo) en Amazon Bedrock con la API Converse. El texto no sale de AWS. */
export function crearInformeBedrock({ bedrock, modelo }) {
  if (!modelo) throw new Error('Falta BEDROCK_MODELO_INFORME');
  return {
    nombre: 'bedrock',
    externo: false,
    modelo,
    async generar({ sistema, texto, maxTokens = 4096, alUso }) {
      let r;
      try {
        r = await bedrock.send(
          new ConverseCommand({
            modelId: modelo,
            system: [{ text: sistema }],
            messages: [{ role: 'user', content: [{ text: texto }] }],
            inferenceConfig: { maxTokens, temperature: 0 },
          }),
        );
      } catch (err) {
        const reintentable = err?.name === 'ThrottlingException' || err?.$metadata?.httpStatusCode >= 500;
        throw new ErrorProveedor(`bedrock_${err?.name ?? 'error'}`, { reintentable });
      }
      if (r?.usage) alUso?.({ entrada: r.usage.inputTokens ?? null, salida: r.usage.outputTokens ?? null });
      const partes = r?.output?.message?.content ?? [];
      return partes.map((p) => p?.text ?? '').join('');
    },
  };
}

/** Modelo de chat en Groq (Qwen 3.8 27B por defecto). El texto sale a Groq (EE. UU.). */
export function crearInformeGroq({ obtenerClave, modelo = 'qwen/qwen3.8-27b', fetch: fetchFn = globalThis.fetch, timeoutMs = 60_000 }) {
  return {
    nombre: 'groq',
    externo: true,
    modelo,
    async generar({ sistema, texto, maxTokens = 4096, alUso }) {
      let res;
      try {
        res = await fetchFn(URL_GROQ_CHAT, {
          method: 'POST',
          headers: { Authorization: `Bearer ${await obtenerClave()}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: modelo,
            temperature: 0,
            max_completion_tokens: maxTokens,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: sistema },
              { role: 'user', content: texto },
            ],
          }),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (err) {
        throw errorDeRed(err, 'groq');
      }
      if (!res.ok) throw errorDesdeRespuesta(res, 'groq');
      let datos;
      try {
        datos = await res.json();
      } catch {
        throw new ErrorProveedor('groq_respuesta_invalida');
      }
      if (datos?.usage) alUso?.({ entrada: datos.usage.prompt_tokens ?? null, salida: datos.usage.completion_tokens ?? null });
      const contenido = datos?.choices?.[0]?.message?.content;
      if (typeof contenido !== 'string') throw new ErrorProveedor('groq_respuesta_invalida');
      return contenido;
    },
  };
}
