cd /private/tmp/claude-501/s/418837297372/scratchpad/out/sky/shots; A=""; F=""; L=""; N=""; for s in air km mid under near; do A="$A -i orig-$s-sky.png -i orig-$s.png -i ${1:-solid}-$s.png"; done
for k in $(seq 0 14); do F="$F[$k]scale=640:360[a$k];"; N="$N[a$k]"; L="$L|$(( (k%3)*640 ))_$(( (k/3)*360 ))"; done; ffmpeg -v error -y $A -filter_complex "$F${N}xstack=inputs=15:layout=${L#|}" m.jpg
