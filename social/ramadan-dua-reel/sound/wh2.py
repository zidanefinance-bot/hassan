import glob,sys
from faster_whisper import WhisperModel
from hear import load16
W=WhisperModel('m/whisper',device='cpu',compute_type='int8',cpu_threads=2)
for f in sys.argv[2:]:
    a=load16(f); r=[]
    for l in sys.argv[1].split(','):
        s,_=W.transcribe(a,language=l,beam_size=2,temperature=0,condition_on_previous_text=False,without_timestamps=True); r.append(' '.join(x.text.strip() for x in s))
    print(f.split('/')[-1][:-4].ljust(10),' || '.join(r),flush=True)
