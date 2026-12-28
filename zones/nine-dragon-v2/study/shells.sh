#!/bin/bash
# Builds and cooks far forms of the city, one after the other:  study/shells.sh <out folder> "cells 6" "cityA .24" ...
# COOK: the cook's program; COST: the program that counts what a zone puts in view at each distance (both: cargo build --release).
cd "$(dirname "$0")" || exit 1
o=$1; shift
for k in "$@"; do
  n=$(echo "shell-$k" | tr -d ' .')
  WSHARD_SHADERS=off SHELL_KIND="$k" node --max-old-space-size=16000 ../../../packages/sdk/src/cli.ts build . --no-cook --accept --out "$o/$n.wspack" > "$o/$n.build" 2>&1 || { echo "== $n did not build"; tail -5 "$o/$n.build"; continue; }
  "$COOK" "$o/$n.wspack" "$o/$n.wshard" > "$o/$n.log" 2>&1 || { echo "== $n did not cook"; tail -3 "$o/$n.log"; continue; }
  echo "== $n $(stat -f %z "$o/$n.wshard") bytes"; "$COST" --limits "$o/$n.wshard" | cut -c1-170
done
