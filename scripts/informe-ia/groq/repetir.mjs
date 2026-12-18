import fs from 'node:fs';
const key = fs.readFileSync(process.env.HOME+'/Documents/dictasalud/groq_api_key.txt','utf8').trim();
const audio = fs.readFileSync(process.env.HOME+'/Downloads/WhatsApp Ptt 2026-12-14 at 16.58.47.ogg');
for (let i=0;i<3;i++){
  const fd = new FormData();
  fd.append('file', new Blob([audio],{type:'audio/ogg'}), 'dictado.ogg');
  fd.append('model','whisper-large-v3'); fd.append('language','es'); fd.append('temperature','0'); fd.append('response_format','verbose_json');
  const r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions',{method:'POST',headers:{Authorization:'Bearer '+key},body:fd});
  const j = await r.json(); if(!r.ok){console.log(r.status);continue}
  console.log(i, j.text.slice(0,90).replace(/\n/g,' '), '| segs:', j.segments.slice(0,2).map(s=>`${s.start.toFixed(1)}-${s.end.toFixed(1)} nsp=${s.no_speech_prob?.toFixed(2)}`).join(' '));
}
