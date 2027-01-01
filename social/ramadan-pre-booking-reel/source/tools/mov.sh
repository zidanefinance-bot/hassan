#!/bin/bash
# mov.sh shot : still -> short clip, quick decoder (only its movement is used)
cd /tmp/claude-0/s/889291220374/scratchpad/real; P=../bv/bin/python; [ -f clips/$1.npy ] || $P wan.py w/$1.jsonl; $P tae.py clips/$1.npy | tail -1; date -u +%H:%M:%S
