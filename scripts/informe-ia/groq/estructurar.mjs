import fs from 'node:fs';
import { SISTEMA, ESQUEMA, aMarkdown } from './comun.mjs';
const key = fs.readFileSync(process.env.HOME+'/Documents/dictasalud/groq_api_key.txt','utf8').trim();
const PRECIOS = {'openai/gpt-oss-120b':[0.33,0.71],'openai/gpt-oss-20b':[0.17,0.36],'qwen/qwen3.8-27b':[0.80,4.00]};
const [archivo, modelo] = process.argv.slice(2);
const sistema = SISTEMA.replace('(AWS Transcribe, español)','(reconocimiento de voz automático, español)');
const transcripcion = fs.readFileSync(archivo,'utf8').trim();
async function pedir(formato){
  const body = { model: modelo, temperature: 0, max_completion_tokens: 12000,
    messages:[{role:'system',content:sistema},{role:'user',content:`<transcripcion>\n${transcripcion}\n</transcripcion>`}],
    response_format: formato };
  if (modelo.startsWith('openai/')) body.reasoning_effort = 'medium';
  const t0=performance.now();
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body)});
  return [r, await r.json(), (performance.now()-t0)/1000];
}
let [r,j,s] = await pedir({type:'json_schema',json_schema:{name:'informe',strict:true,schema:ESQUEMA}});
let modo='json_schema';
for(let k=0;k<2 && !r.ok;k++){ console.error('reintento', r.status); [r,j,s] = await pedir({type:'json_schema',json_schema:{name:'informe',strict:true,schema:ESQUEMA}}); }
if(!r.ok){ console.error('json_schema falló:', r.status, (j.error?.message||'').slice(0,200)); modo='json_object';
  [r,j,s] = await pedir({type:'json_object'}); }
if(!r.ok){ console.error(r.status, JSON.stringify(j).replaceAll(key,'***').slice(0,500)); process.exit(1); }
const msg = j.choices[0].message.content;
let informe; try { informe = JSON.parse(msg); } catch(e){ fs.writeFileSync('crudo.txt',msg); console.error('JSON inválido'); process.exit(2); }
const u=j.usage, p=PRECIOS[modelo];
const consumo={modelo,modo,segundos:+s.toFixed(2),tokens_entrada:u.prompt_tokens,tokens_salida:u.completion_tokens,
  tokens_razonamiento:u.completion_tokens_details?.reasoning_tokens,costo_usd:+((u.prompt_tokens*p[0]+u.completion_tokens*p[1])/1e6).toFixed(6)};
const base=`informe-${archivo.replace('.txt','')}-${modelo.split('/')[1]}`;
fs.writeFileSync(base+'.json',JSON.stringify({consumo,informe},null,1));
try{ fs.writeFileSync(base+'.md',aMarkdown(informe)); }catch(e){ console.error('md falló (esquema no respetado):',e.message); }
console.log(JSON.stringify(consumo));
