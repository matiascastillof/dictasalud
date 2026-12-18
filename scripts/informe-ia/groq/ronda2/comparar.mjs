import fs from 'node:fs';
import { norm, CASOS, PELIGROS } from './evaluar.mjs';
const valores = o => typeof o==='string'?[o]:Array.isArray(o)?o.flatMap(valores):o&&typeof o==='object'?Object.values(o).flatMap(valores):[];
function puntuar(d, caso){
  const t=norm(d.texto); const inf=d.informe; const {palabras_dudosas=[], ...cuerpo}=inf||{};
  const ind=(inf?.indicaciones||[]).map(i=>`${i.tipo==='suspender'?'suspender ':''}${i.farmaco} ${i.detalle} ${i.dosis} ${i.frecuencia}`);
  const r=inf?norm(valores(cuerpo).join(' . ')+' . '+ind.join(' . ')):'';
  const f=(s)=>CASOS[caso].filter(([n,re])=>!re.test(s)).map(x=>x[0]);
  const p=(s)=>PELIGROS[caso].filter(([n,re])=>re.test(s)).map(x=>x[0]);
  return {fT:f(t),fR:f(r),pT:p(t),pR:p(r),dud:palabras_dudosas.filter(x=>x.riesgo==='alto').length};
}
const filas=[];
for (const file of fs.readdirSync('salidas-aws').sort()){
  const a=JSON.parse(fs.readFileSync('salidas-aws/'+file)), g=JSON.parse(fs.readFileSync('salidas/'+file));
  const caso=g.id.split('-')[0], cond=g.id.slice(caso.length+1), n=CASOS[caso].length, dur=g.duracion_s;
  const G=puntuar(g,caso), A=puntuar(a,caso);
  const cG=dur/3600*0.111+(g.uso.prompt_tokens*0.33+g.uso.completion_tokens*0.71)/1e6;
  const cA=Math.max(dur,15)/60*0.006+(a.uso.prompt_tokens*1.1+a.uso.completion_tokens*5.5)/1e6;
  filas.push({caso,cond,n,dur,G,A,cG,cA,tG:(g.ms_whisper+g.ms_informe)/1000,tA:a.ms_informe/1000});
}
fs.writeFileSync('comparacion.json',JSON.stringify(filas,null,1));
const pct=(x,n)=>Math.round(100*x/n)+'%';
console.log('caso cond | Groq T R peligros | AWS T R peligros');
for (const f of filas) console.log(f.caso.padEnd(13),f.cond.padEnd(17),'|',pct(f.n-f.G.fT.length,f.n),pct(f.n-f.G.fR.length,f.n),JSON.stringify(f.G.pR),'|',pct(f.n-f.A.fT.length,f.n),pct(f.n-f.A.fR.length,f.n),JSON.stringify(f.A.pR), 'costo', f.cG.toFixed(4), f.cA.toFixed(4));
// agregados
const grupos={};
for (const f of filas){ const lvl=f.cond.match(/(\d+)dB/)?.[1]??'limpio'; const k=(f.caso==='insuficiencia'?'real ':'sint ')+lvl; const s=grupos[k]??={n:0,gT:0,gR:0,aT:0,aR:0,gP:0,aP:0};
 s.n+=f.n; s.gT+=f.n-f.G.fT.length; s.gR+=f.n-f.G.fR.length; s.aT+=f.n-f.A.fT.length; s.aR+=f.n-f.A.fR.length; s.gP+=f.G.pR.length; s.aP+=f.A.pR.length; }
for (const [k,s] of Object.entries(grupos)) console.log(k.padEnd(12),'Groq T',pct(s.gT,s.n),'R',pct(s.gR,s.n),'pel',s.gP,'| AWS T',pct(s.aT,s.n),'R',pct(s.aR,s.n),'pel',s.aP);
const sum=(k)=>filas.reduce((a,f)=>a+f[k],0); console.log('costo medio Groq',(sum('cG')/filas.length).toFixed(4),'AWS',(sum('cA')/filas.length).toFixed(4),'tiempo informe medio Groq',(sum('tG')/filas.length).toFixed(1),'Haiku',(sum('tA')/filas.length).toFixed(1));
const tot=filas.reduce((a,f)=>({n:a.n+f.n,gR:a.gR+f.n-f.G.fR.length,aR:a.aR+f.n-f.A.fR.length}),{n:0,gR:0,aR:0}); console.log('total R Groq',pct(tot.gR,tot.n),'AWS',pct(tot.aR,tot.n));
