#!/bin/sh
# Chrome on its software adapter, so that a check of shaders never touches the graphics card. check.ts starts it.
exec "${REAL_CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}" --use-webgpu-adapter=swiftshader --enable-unsafe-webgpu "$@"
