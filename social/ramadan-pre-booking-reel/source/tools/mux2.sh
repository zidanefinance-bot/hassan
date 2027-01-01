#!/bin/bash
# mux2.sh reel out.mp4 crf : lighter file for WhatsApp (grain tuned down a little before packing)
set -e; cd /tmp/claude-0/s/889291220374/scratchpad/real/$1
ffmpeg -v error -y -f concat -i seg/l.txt -i mix.wav -map 0:v -map 1:a -vf "hqdn3d=1.2:1.0:2.2:2.2" -c:v libx264 -preset slower -crf $3 -maxrate 5M -bufsize 10M -profile:v high -pix_fmt yuv420p -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a aac -b:a 160k -ar 48000 -movflags +faststart -shortest $2
ffprobe -v error -show_entries format=size,duration -of compact $2
