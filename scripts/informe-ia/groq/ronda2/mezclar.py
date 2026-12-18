import numpy as np, soundfile as sf, os
SR=16000; rng=np.random.default_rng(7)
def cargar(p):
    x,sr=sf.read(p,always_2d=True); x=x.mean(1)
    n=int(len(x)*SR/sr); return np.interp(np.linspace(0,len(x)-1,n),np.arange(len(x)),x)
def rms(x): return np.sqrt(np.mean(x**2)+1e-12)
def rosa(n):
    w=np.fft.rfft(rng.standard_normal(n)); f=np.arange(len(w)); f[0]=1
    return np.fft.irfft(w/np.sqrt(f),n)
voces=[cargar(f'audio/b{i}.mp3') for i in range(1,5)]
def murmullo(n):
    out=np.zeros(n)
    for k,v in enumerate(voces):
        for rep in range(3):  # 3 copias desfasadas de cada voz = ~12 hablantes de fondo
            y=np.tile(v, n//len(v)+2); s=rng.integers(0,len(v)); y=y[s:s+n]
            out+=y*rng.uniform(0.5,1.0)
    return out
os.makedirs('mezclas',exist_ok=True)
for caso,ext in [('insuficiencia','ogg'),('neumonia','mp3'),('diabetes','mp3'),('tvp','mp3')]:
    x=cargar(f'audio/{caso}.{ext}'); x=x/np.max(np.abs(x))*0.7
    habla=rms(x[np.abs(x)>0.02]) # rms solo de los tramos con voz
    sf.write(f'mezclas/{caso}-limpio.ogg',x,SR,format='OGG',subtype='OPUS')
    for tipo,gen in [('ventilacion',rosa),('salaespera',murmullo)]:
        r=gen(len(x)); r=r/rms(r)
        for snr in (15,5):
            y=x+r*habla/10**(snr/20); y=y/max(1,np.max(np.abs(y))/0.95)
            sf.write(f'mezclas/{caso}-{tipo}-{snr}dB.ogg',y,SR,format='OGG',subtype='OPUS')
    print(caso, round(len(x)/SR,1),'s')
