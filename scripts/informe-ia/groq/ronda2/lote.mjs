// Transcribe con whisper-large-v3 y estructura con gpt-oss-120b cada audio de mezclas/
import fs from 'node:fs';
import { SISTEMA, ESQUEMA } from './comun.mjs';
const key = fs.readFileSync(process.env.HOME+'/Documents/dictasalud/groq_api_key.txt','utf8').trim();
const PROMPT = 'Dictado de ficha clínica en español de Chile. HTA, ECG, EPOC, INR, TSH, LDL, mg/dL, mEq/L. Losartán, enalapril, furosemida, espironolactona, metformina, bisoprolol, carvedilol, atorvastatina, enoxaparina, acenocumarol.';
const sistema = SISTEMA.replace('(AWS Transcribe, español)','(reconocimiento de voz automático, español)');
const H = {Authorization:'Bearer '+key};
const dormir = ms => new Promise(r=>setTimeout(r,ms));
async function conReintento(fn, nombre){
  for (let i=0;i<8;i++){
    const t0=performance.now(); const r = await fn(); const ms=performance.now()-t0;
    const j = await r.json().catch(()=>({}));
    if (r.ok) return [j, ms];
    const espera = r.status===429 ? (parseFloat(r.headers.get('retry-after'))||30)*1000+1000 : 5000;
    console.error(nombre, r.status, (j.error?.message||'').slice(0,160).replaceAll(key,'***'), '→ espero', Math.round(espera/1000),'s');
    await dormir(espera);
  }
  throw new Error('sin éxito: '+nombre);
}
fs.mkdirSync('salidas',{recursive:true});
const archivos = fs.readdirSync('mezclas').filter(f=>f.endsWith('.ogg')).sort();
for (const f of archivos){
  const id=f.replace('.ogg',''); const dst=`salidas/${id}.json`;
  if (fs.existsSync(dst)) continue;
  const audio=fs.readFileSync('mezclas/'+f);
  const [tr, msT] = await conReintento(()=>{ const fd=new FormData();
    fd.append('file',new Blob([audio],{type:'audio/ogg'}),f); fd.append('model','whisper-large-v3');
    fd.append('language','es'); fd.append('temperature','0'); fd.append('response_format','verbose_json'); fd.append('prompt',PROMPT);
    return fetch('https://api.groq.com/openai/v1/audio/transcriptions',{method:'POST',headers:H,body:fd}); }, id+' whisper');
  const texto=tr.text.trim();
  let inf=null, msI=0, uso=null, fallosJson=0;
  for (let k=0;k<3 && !inf;k++){
    const body={model:'openai/gpt-oss-120b',temperature:0,max_completion_tokens:12000,reasoning_effort:'medium',
      messages:[{role:'system',content:sistema},{role:'user',content:`<transcripcion>\n${texto}\n</transcripcion>`}],
      response_format:{type:'json_schema',json_schema:{name:'informe',strict:true,schema:ESQUEMA}}};
    const t0=performance.now();
    const r=await fetch('https://api.groq.com/openai/v1/chat/completions',{method:'POST',headers:{...H,'Content-Type':'application/json'},body:JSON.stringify(body)});
    const j=await r.json().catch(()=>({}));
    if (r.ok){ msI=performance.now()-t0; inf=JSON.parse(j.choices[0].message.content); uso=j.usage; break; }
    if (r.status===429){ const e=(parseFloat(r.headers.get('retry-after'))||30)*1000+1000; console.error(id,'gpt 429 → espero',Math.round(e/1000),'s'); await dormir(e); k--; continue; }
    fallosJson++; console.error(id,'gpt',r.status,(j.error?.message||'').slice(0,120));
  }
  fs.writeFileSync(dst, JSON.stringify({id, duracion_s:tr.duration, ms_whisper:Math.round(msT), texto, ms_informe:Math.round(msI), uso, fallosJson, informe:inf},null,1));
  console.log(id, 'audio',tr.duration?.toFixed(1)+'s', 'whisper',Math.round(msT)+'ms', 'gpt',Math.round(msI)+'ms', uso?`${uso.prompt_tokens}/${uso.completion_tokens}`:'SIN INFORME', 'fallosJSON',fallosJson);
}
