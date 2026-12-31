#!/bin/bash
# mux.sh reel out.mp4 [crf]
set -e; cd /tmp/claude-0/s/889291220374/scratchpad/real/$1
ffmpeg -v error -y -f concat -i seg/l.txt -i mix.wav -map 0:v -map 1:a -c:v libx264 -preset slow -crf ${3:-19} -maxrate 6M -bufsize 12M -profile:v high -pix_fmt yuv420p -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a aac -b:a 192k -ar 48000 -movflags +faststart -shortest $2
ffprobe -v error -show_entries stream=codec_name,width,height,nb_frames,duration -show_entries format=size,duration -of compact $2
