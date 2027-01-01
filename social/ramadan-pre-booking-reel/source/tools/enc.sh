#!/bin/bash
# enc.sh reel(c|r|a) frames parts : render in parts straight into video, join, add the sound -> $1/final.mp4
set -e; cd /tmp/claude-0/s/889291220374/scratchpad/real/$1; N=$2; P=${3:-4}; mkdir -p seg; rm -f seg/*
for k in $(seq 0 $((P-1))); do a=$((N*k/P)); b=$((N*(k+1)/P)); (nice -n 4 ../../bv/bin/python comp.py pipe $a $b 2>seg/$k.err | ffmpeg -v error -y -f rawvideo -pix_fmt bgr24 -s 1080x1920 -r 30 -i - -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" -c:v libx264 -preset ultrafast -crf 7 -threads 1 seg/$k.mp4) & done; wait
for k in $(seq 0 $((P-1))); do echo "file '$k.mp4'"; done > seg/l.txt; cat seg/*.err | tail -5
