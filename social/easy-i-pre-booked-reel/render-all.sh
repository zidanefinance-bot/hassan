#!/bin/sh
# render-all.sh <name>   draws all 957 frames in 12 parts, three at a time, and joins them to seg/<name>.mp4 (about 4 minutes)
cd "$(dirname "$0")"; o=$1; z=957; n=12; mkdir -p seg/$o
for i in $(seq 0 $((n-1))); do echo "$(printf %02d $i) $((z*i/n)) $((z*(i+1)/n))"; done | xargs -P3 -L1 sh -c 'node render.js seg/'$o'/$0.mp4 $1 $2'
for i in $(seq 0 $((n-1))); do echo "file $(printf %02d $i).mp4"; done > seg/$o/list.txt; ffmpeg -v error -y -f concat -safe 0 -i seg/$o/list.txt -c copy seg/$o.mp4
