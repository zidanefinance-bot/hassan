"""quick look: latents to frames with the small TAEHV decoder (MIT). tae.py name.npy ..."""
import sys,os,subprocess,numpy as np
from wan import sess,D,log
from PIL import Image
s=sess(D+'/tae/taehv.onnx'); print([(i.name,i.type,i.shape) for i in s.get_inputs()],[(o.name,o.shape) for o in s.get_outputs()])
for f in sys.argv[1:]:
    x=np.load(f)[0].transpose(1,0,2,3).astype(np.float16); n=f[:-4]+'_q'; os.makedirs(n,exist_ok=True)
    y=s.run(None,{s.get_inputs()[0].name:x})[0]; log(y.shape)
    for k,q in enumerate(y): Image.fromarray((q.transpose(1,2,0).astype(np.float32)*255).clip(0,255).astype(np.uint8)).save(f'{n}/{k:04d}.png',compress_level=1)
    subprocess.run(['ffmpeg','-v','error','-y','-framerate','24','-i',f'{n}/%04d.png','-c:v','libx264','-crf','14','-pix_fmt','yuv420p',n+'.mp4'])
