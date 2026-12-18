import fs from 'node:fs';
import { norm, CASOS, PELIGROS } from './evaluar.mjs';
const valores = o => typeof o==='string'?[o]:Array.isArray(o)?o.flatMap(valores):o&&typeof o==='object'?Object.values(o).flatMap(valores):[];
const filas=[]; const detalle={};
for (const f of fs.readdirSync('salidas').sort()){
  const d=JSON.parse(fs.readFileSync('salidas/'+f));
  const caso=d.id.split('-')[0], cond=d.id.slice(caso.length+1);
  const t=norm(d.texto);
  const inf=d.informe; const {palabras_dudosas=[], ...cuerpo}=inf||{};
  // en indicaciones, agrega el tipo (suspender/mantener) delante del detalle
  const ind=(inf?.indicaciones||[]).map(i=>`${i.tipo==='suspender'?'suspender ':''}${i.farmaco} ${i.detalle} ${i.dosis} ${i.frecuencia}`);
  const r=inf?norm(valores(cuerpo).join(' . ')+' . '+ind.join(' . ')):'';
  const okT=[],okR=[],faltaT=[],faltaR=[];
  for (const [n,re] of CASOS[caso]){ (re.test(t)?okT:faltaT).push(n); (re.test(r)?okR:faltaR).push(n); }
  const pelT=PELIGROS[caso].filter(([n,re])=>re.test(t)).map(x=>x[0]);
  const pelR=PELIGROS[caso].filter(([n,re])=>re.test(r)).map(x=>x[0]);
  const u=d.uso; const costo=(d.duracion_s/3600*0.111) + (u?(u.prompt_tokens*0.33+u.completion_tokens*0.71)/1e6:0);
  filas.push({caso,cond,total:CASOS[caso].length,okT:okT.length,okR:okR.length,pelT,pelR,dudosas_alto:palabras_dudosas.filter(p=>p.riesgo==='alto').length,
    s:((d.ms_whisper+d.ms_informe)/1000).toFixed(1),costo:costo.toFixed(4),fallosJson:d.fallosJson});
  detalle[d.id]={faltaT,faltaR,pelT,pelR};
}
fs.writeFileSync('detalle.json',JSON.stringify(detalle,null,1));
console.table(filas); fs.writeFileSync("filas.json",JSON.stringify(filas));
