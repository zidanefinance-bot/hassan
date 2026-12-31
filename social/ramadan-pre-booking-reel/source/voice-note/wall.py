"""the evening sky as the phone's wallpaper: moon below the clock, roofs kept at the bottom of the picture"""
import cv2,numpy as np
a=cv2.imread('st/n0.png'); H,W=2420,1160; k=H/1024; a=cv2.resize(a,(round(576*k),H),interpolation=cv2.INTER_CUBIC); x0=0; b=a[:,x0:x0+W].astype(np.float32); my=270*k; mx=292*k-x0
D=[0,860,940,1820,2270,H]; S=[0,my-40,my+40,1970,H,H]; ys=np.interp(np.arange(H),D,S).astype(np.float32); xs=np.arange(W,dtype=np.float32); X,Y=np.meshgrid(xs,ys); o=cv2.remap(b,X,Y,cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE)
# a slightly bigger moon so it reads on a phone
z=1.9; c=(mx,900.); r=70; yy,xx=np.mgrid[-r:r+1,-r:r+1].astype(np.float32); P=cv2.remap(b,(mx+xx/z),(my+yy/z),cv2.INTER_CUBIC); base=cv2.GaussianBlur(o,(0,0),40)[int(c[1])-r:int(c[1])+r+1,int(c[0])-r:int(c[0])+r+1]; e=np.clip(P-base-3,0,None); w=np.clip(1.25-np.hypot(xx,yy)/r*1.25,0,1)[...,None]; q=o[int(c[1])-r:int(c[1])+r+1,int(c[0])-r:int(c[0])+r+1]; q[:]=q*(1-w)+(base+e*1.25)*w; g=np.exp(-(xx**2+yy**2)/(2*30**2))[...,None]*14; q[:]+=g*w
o+=np.random.default_rng(1).standard_normal(o.shape)*1.6; cv2.imwrite('c/wall.jpg',o.clip(0,255).astype(np.uint8),[1,97]); print('moon at',mx-40,c[1]-40)
