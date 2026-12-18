import fs from 'node:fs';
const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'')
  .replace(/(\d)[.,](\d)/g,'$1p$2').replace(/[^a-z0-9ñp ]+/g,' ').split(/\s+/).filter(Boolean);
const ref = norm(fs.readFileSync('original.txt','utf8'));
function wer(h){const n=ref.length,m=h.length;let d=Array.from({length:m+1},(_,j)=>j);
 for(let i=1;i<=n;i++){let p=d[0];d[0]=i;for(let j=1;j<=m;j++){const t=d[j];d[j]=Math.min(d[j]+1,d[j-1]+1,p+(ref[i-1]===h[j-1]?0:1));p=t}}return d[m]/n}
for (const f of ['transcribe.txt','whisper-large-v3.txt','whisper-large-v3-prompt.txt','whisper-large-v3-turbo.txt','whisper-large-v3-turbo-prompt.txt'])
  console.log(f.padEnd(36), (100*wer(norm(fs.readFileSync(f,'utf8')))).toFixed(1)+'%');
console.log('palabras ref', ref.length);
