import re, sys, asyncio, edge_tts
R = [(r'mg/dL','miligramos por decilitro'),(r'mg/L','miligramos por litro'),(r'mmol/L','milimoles por litro'),
 (r'ng/mL','nanogramos por mililitro'),(r'mg/g','miligramos por gramo'),(r'\bmg\b','miligramos'),(r'\bg\b','gramos'),
 (r'%','por ciento'),(r'\bPCR\b','pe ce erre'),(r'\bTSH\b','te ese hache'),(r'\bINR\b','i ene erre'),(r'\bLDL\b','ele de ele'),
 (r'\bNPH\b','ene pe hache'),(r'\bEPOC\b','epoc'),(r'CURB-65','curb sesenta y cinco'),(r'(\d)\.(\d{3})',r'\1\2')]
async def main(src,dst,voz,rate):
    t=open(src).read()
    for a,b in R: t=re.sub(a,b,t)
    await edge_tts.Communicate(t,voz,rate=rate).save(dst)
asyncio.run(main(*sys.argv[1:]))
