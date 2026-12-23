#!/bin/bash
D=$1; mkdir -p $D
for s in $5; do for h in $2; do for k in $3; do for b in $4; do echo "$h $k $b $s $6 $D/$h-$k-$b-$s.json"; done; done; done; done | xargs -P4 -L1 timeout 600 node $(dirname $0)/road.ts 2>/dev/null
echo finished $(ls $D | wc -l)
