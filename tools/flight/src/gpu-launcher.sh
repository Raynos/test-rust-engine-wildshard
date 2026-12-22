#!/bin/bash
# Chrome starts its graphics process through this (--gpu-launcher). Chrome's watchdog, which kills that process
# when it hangs, is off in any process that has --headless on its command line. So that one word is left out here,
# for the graphics process alone.
args=()
for a in "$@"; do case "$a" in --headless | --headless=*) ;; *) args+=("$a") ;; esac; done
exec "${args[@]}"
