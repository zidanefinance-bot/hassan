#!/bin/bash
# liv.sh shot still frames W H : living photo, then link it into the reel
cd /tmp/claude-0/s/889291220374/scratchpad/real; TH=${TH:-3} ST=${ST:-2} nice -n 10 ../bv/bin/python live3.py $1 $2 $3 $4 $5 && rm -rf a/clips/$1 && ln -s ../../clips/$1_h a/clips/$1; ls a/clips/$1/ | wc -l; date -u +%H:%M:%S
