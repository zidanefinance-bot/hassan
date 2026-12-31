import subprocess,soundfile as sf,os
AF='acompressor=threshold=-20dB:ratio=1.7:attack=18:release=220,volume=%.2fdB,alimiter=limit=0.84:attack=4:release=90:level=false'
def run(mix,out,target=-14.3,SR=48000):
    raw=out[:-4]+'_raw.wav'; sf.write(raw,mix*.6,SR,subtype='FLOAT')
    def go(v): subprocess.run(['ffmpeg','-v','error','-y','-i',raw,'-af',AF%v,'-ar','48000',out],check=True); o=subprocess.run(['ffmpeg','-hide_banner','-i',out,'-af','ebur128=peak=true','-f','null','-'],capture_output=True,text=True).stderr; t=o[o.rindex('Integrated'):]; return float(t.split('I:')[1].split()[0]),float(t.split('LRA:')[1].split()[0]),float(t.split('Peak:')[1].split()[0])
    v=4.; I,_,_=go(v); v+=target-I; I,L,P=go(v); os.remove(raw); print('loudness',I,'range',L,'peak',P,'gain',round(v,2))
