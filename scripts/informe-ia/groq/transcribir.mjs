import fs from 'node:fs';
const key = fs.readFileSync(process.env.HOME+'/Documents/dictasalud/groq_api_key.txt','utf8').trim();
const audio = fs.readFileSync(process.env.HOME+'/Downloads/WhatsApp Ptt 2026-12-14 at 16.58.47.ogg');
// Prompt con términos del mismo vocabulario que usa Transcribe (ninguno exclusivo de este caso)
const PROMPT = 'Dictado de ficha clínica en español de Chile. HTA, ECG, EPOC, INR, TSH, LDL, mg/dL, mEq/L. Losartán, enalapril, furosemida, espironolactona, metformina, bisoprolol, carvedilol, atorvastatina, enoxaparina, acenocumarol.';
const runs = [['whisper-large-v3',false],['whisper-large-v3',true],['whisper-large-v3-turbo',false],['whisper-large-v3-turbo',true]];
const out = [];
for (const [model, conPrompt] of runs) {
  const fd = new FormData();
  fd.append('file', new Blob([audio],{type:'audio/ogg'}), 'dictado.ogg');
  fd.append('model', model); fd.append('language','es'); fd.append('temperature','0');
  fd.append('response_format','verbose_json');
  if (conPrompt) fd.append('prompt', PROMPT);
  const t0 = performance.now();
  const r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions',{method:'POST',headers:{Authorization:'Bearer '+key},body:fd});
  const ms = Math.round(performance.now()-t0);
  const j = await r.json();
  if (!r.ok) { console.log(model, r.status, JSON.stringify(j).replaceAll(key,'***')); continue; }
  const id = `${model}${conPrompt?'-prompt':''}`;
  fs.writeFileSync(`${id}.txt`, j.text.trim()+'\n');
  out.push({id, ms, duracion_s:j.duration});
  console.log(id, ms+'ms', 'audio', j.duration+'s');
}
fs.writeFileSync('tiempos.json', JSON.stringify(out,null,1));
