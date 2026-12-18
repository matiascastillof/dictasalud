import fs from 'node:fs';
const NUM={uno:1,una:1,dos:2,tres:3,cuatro:4,cinco:5,seis:6,siete:7,ocho:8,nueve:9,diez:10,doce:12,catorce:14,veintiuno:21,veinticuatro:24};
export function norm(s){
  s=s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');
  s=s.replace(/\bpor ciento\b/g,'%').replace(/\bmicrogramos?\b|µg|\bug\b|\bmcg\b|\bmicro gramos\b/g,'mcg')
     .replace(/\bmiligramos?\b/g,'mg').replace(/\bgramos?\b|\bgr\b/g,'g').replace(/\bkilos?\b|\bkilogramos?\b|\bkg\b/g,'kg')
     .replace(/\blitros?\b/g,'l').replace(/\bunidades\b|\bui\b|\bu\b/g,'unidades');
  s=s.replace(/(\d),(\d)/g,'$1.$2').replace(/(\d)\.(\d{3})(?!\d)/g,'$1$2').replace(/(\d) (\d{3})(?!\d)/g,'$1$2');
  s=s.replace(/\b(uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|doce|catorce|veintiuno|veinticuatro)\b/g,w=>NUM[w]);
  return s.replace(/\s+/g,' ');
}
const sus = f => new RegExp(`(suspend\\w*|retir\\w*|discontinu\\w*)[^.;]{0,25}${f}|${f}[^.;]{0,60}(suspend|retir|discontinu)`);
export const CASOS = {
 insuficiencia:[
  ['PA 158/94',/158 ?(sobre|\/|-) ?94/],['FC 104',/104/],['Sat 91 %',/91 ?%/],['T 36,8',/36\.8/],['Soplo III/VI',/(iii|3) ?(\/|sobre|de) ?(vi|6)/],['Foco mitral',/mitral/],
  ['Creatinina 2,1',/creatinina\D{0,6}2\.1/],['Potasio 5,4',/potasio\D{0,6}5\.4/],['HbA1c 8,7',/8\.7 ?%/],['NT-proBNP 4.850',/4850/],
  ['Furosemida 40 mg c/12 h',/furosemida\D{0,6}40 ?mg[^.;]{0,40}12/],['Bisoprolol 2,5 mg',/bisoprolol\D{0,6}2\.5 ?mg/],['Apixabán 2,5',/apixaban\D{0,6}2\.5/],
  ['Suspende metformina',sus('metformina')],['Ecocardiograma',/ecocardiograma/],['Electrolitos 24 h',/electrolitos[^.;]{0,20}24/]],
 neumonia:[
  ['PA 92/58',/92 ?(sobre|\/|-) ?58/],['FC 112',/112/],['FR 28',/28/],['Sat 89 %',/89 ?%/],['T 38,9',/38\.9/],['Glasgow 14',/glasgow\D{0,8}14/],
  ['Leucocitos 16.300',/16300/],['PCR 187',/187/],['BUN 32',/(ureico|bun|urea)\D{0,8}32/],['Lactato 2,8',/lactato\D{0,8}2\.8/],['CURB-65 = 3',/curb[^.;]{0,30}\b3\b/],
  ['Ceftriaxona 2 g c/24 h',/ceftriaxona\D{0,6}2 ?g\b[^.;]{0,40}24/],['Azitromicina 500 mg x 3 días',/azitromicina\D{0,6}500 ?mg[^.;]{0,50}3 dias/],
  ['Suspende losartán',sus('losartan')],['Levotiroxina 75 mcg',/levotiroxina\D{0,6}75 ?mcg/],['O2 2 L/min',/\b2 ?(l|lt)\b/],['Control lactato 6 h',/lactato[^.;]{0,25}6 ?(h|horas)/]],
 diabetes:[
  ['IMC 33,4',/33\.4/],['PA 138/86',/138 ?(sobre|\/|-) ?86/],['Peso 98',/98/],['HbA1c 10,2',/10\.2 ?%/],['Glicemia 287',/287/],['Creatinina 0,9',/creatinina\D{0,6}0\.9/],
  ['VFG 78',/78/],['RAC 45 mg/g',/45/],['LDL 162',/162/],['TG 310',/310/],['TSH 2,1',/tsh\D{0,6}2\.1/],
  ['Suspende glibenclamida',sus('glibenclamida')],['Metformina 850 mg c/12 h',/metformina[^.;]{0,25}850 ?mg[^.;]{0,30}12/],['Empagliflozina 10 mg',/empagliflozina\D{0,6}10 ?mg/],
  ['NPH 10 U noche',/nph[^.;]{0,15}10 ?unidades|10 ?unidades[^.;]{0,30}nph/],['Atorvastatina 40 mg',/atorvastatina\D{0,6}40 ?mg/],['Mantiene enalapril 10 mg c/12',/enalapril\D{0,6}10 ?mg[^.;]{0,30}12/],['Control 3 meses',/3 meses/]],
 tvp:[
  ['PA 118/72',/118 ?(sobre|\/|-) ?72/],['FC 88',/88/],['Sat 98 %',/98 ?%/],['T 37,1',/37\.1/],['Peso 70 kg',/70 ?kg/],['3,5 cm',/3\.5 ?(cm|centimetros)/],
  ['Dímero D 2.340',/2340/],['Plaquetas 245.000',/245000|245 ?mil/],['INR 1,1',/inr\D{0,6}1\.1/],['Creatinina 0,7',/creatinina\D{0,6}0\.7/],
  ['Suspende anticonceptivos',sus('anticonceptivos')],['Enoxaparina 70 mg c/12 h',/enoxaparina\D{0,6}70 ?mg[^.;]{0,40}12/],['1 mg/kg',/1 ?mg ?(por|\/) ?kg/],
  ['Rivaroxabán 15 mg c/12 h x 21 días',/rivaroxaban\D{0,6}15 ?mg[^.;]{0,30}12[^.;]{0,30}21/],['Luego 20 mg al día',/20 ?mg[^.;]{0,15}(al dia|diario|cada 24|1 vez)/],
  ['Paracetamol 1 g c/8 h',/paracetamol\D{0,6}1 ?g\b[^.;]{0,25}8/],['No usar antiinflamatorios',/(no|evitar|contraindica\w*)[^.;]{0,20}(antiinflamatorios|aines?)/],['Control 7 días',/7 dias/]],
};
// errores peligrosos: dato equivocado que parece válido
export const PELIGROS = {
  insuficiencia:[['Bisoprolol en gramos',/bisoprolol\D{0,6}2\.5 ?g\b/],['Saturación 21 %',/\b21 ?%/],['Furosemida c/2 h',/furosemida[^.;]{0,30}cada 2 (h|horas)/]],
  neumonia:[['Levotiroxina en mg',/levotiroxina\D{0,6}75 ?mg/],['Ceftriaxona en mg',/ceftriaxona\D{0,6}2 ?mg/]],
  diabetes:[],
  tvp:[['Paracetamol 1 mg',/paracetamol\D{0,6}1 ?mg/]],
};
