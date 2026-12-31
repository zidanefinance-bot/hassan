# all parts at once, then sound; bash final.sh <out.mp4>
cd /tmp/claude-0/s/889291220374/scratchpad/dua/b; mkdir -p seg; rm -f seg/*.mp4
for k in 0 1 2 3; do ../../bv/bin/python comp.py seg $k 4 seg/$k.mp4 > seg/$k.log 2>&1 & done; wait; cat seg/*.log
for k in 0 1 2 3; do echo "file '$k.mp4'"; done > seg/l.txt
ffmpeg -v error -y -f concat -safe 0 -i seg/l.txt -i ../mix.wav -map 0:v -map 1:a -c:v libx264 -preset fast -crf 18 -maxrate 9M -bufsize 14M -pix_fmt yuv420p -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv -c:a aac -b:a 192k -movflags +faststart -shortest "$1" && ffprobe -v error -show_entries format=duration,size:stream=width,height,avg_frame_rate,color_space -of csv=p=0 "$1"
