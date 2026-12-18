import fs from 'node:fs';
const key = fs.readFileSync(process.env.HOME+'/Documents/dictasalud/groq_api_key.txt','utf8').trim();
const r = await fetch('https://api.groq.com/openai/v1/models',{headers:{Authorization:'Bearer '+key}});
const j = await r.json(); if(!r.ok){console.log(r.status, JSON.stringify(j).replaceAll(key,'***'));process.exit(1)}
for (const m of j.data) console.log(m.id, m.owned_by, m.context_window||'');
