#!/bin/bash
# part.sh reel k a b : one stretch of frames into seg/k.mp4
cd /tmp/claude-0/s/889291220374/scratchpad/real/$1; mkdir -p seg; nice -n 6 ../../bv/bin/python comp.py pipe $3 $4 2>seg/$2.err | ffmpeg -v error -y -f rawvideo -pix_fmt bgr24 -s 1080x1920 -r 30 -i - -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" -c:v libx264 -preset ultrafast -crf 7 -threads 1 seg/$2.mp4; echo "$1 seg $2 $(ffprobe -v error -select_streams v -show_entries stream=nb_frames -of csv=p=0 seg/$2.mp4) frames"; cat seg/$2.err | tail -3
