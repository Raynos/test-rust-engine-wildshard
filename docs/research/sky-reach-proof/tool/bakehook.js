// added after hook.js for a bake session of Sky Reach: draws a triangle flat into its tile with the room's own shader
(() => {
  const P = WebGL2RenderingContext.prototype, B = window.BK = { mode: 0, stamp: 0, patched: 0 };
  const src0 = P.shaderSource;
  P.shaderSource = function (sh, s) {
    const vs = this.getShaderParameter(sh, this.SHADER_TYPE) === this.VERTEX_SHADER;
    if (vs ? /void\s+main/.test(s) && /#version 300/.test(s) : /uniform float uTime;/.test(s)) {
      B.patched++;
      if (!vs) s = s.replace('uniform float uTime;', 'uniform float uTime; uniform highp int bkMode;');
      if (vs) {
        const at = [...s.matchAll(/void\s+main\s*\(\s*(?:void)?\s*\)/g)].pop();
        s = s.slice(0, at.index) + 'in highp vec2 bkUV; uniform highp int bkMode; void bkMain()' + s.slice(at.index + at[0].length) + '\nvoid main(){ bkMain(); if (bkMode > 0) gl_Position = vec4(bkUV * 2.0 - 1.0, 0.0, 1.0); }';
      } else {
        const rep = (a, b) => { if (s.includes(a)) s = s.replace(a, b); };
        rep('vec3 applyFog(vec3 col, vec3 wpos){', 'vec3 applyFog(vec3 col, vec3 wpos){ if (bkMode > 0) return col;');
        rep('od *= smoothstep(0.0, 26.0, d)', 'od *= (bkMode < 0 ? 0.1 : 1.0) * smoothstep(0.0, 26.0, d)');
        rep('vec3 V = normalize(cameraPosition - wpos);', 'vec3 V = bkMode > 0 ? N : normalize(cameraPosition - wpos);');
        rep('float toSun = max(dot(-V, uSunDir), 0.0);', 'float toSun = bkMode > 0 ? 0.0 : max(dot(-V, uSunDir), 0.0);');
        rep('vec4 sample0=texture2D(uShoot,vUv);', 'vec4 sample0= bkMode > 0 ? textureLod(uShoot,vUv,5.0) : texture2D(uShoot,vUv);');
        rep('if(alpha<.065)discard;', 'if (bkMode > 0) alpha = 1.0; if(alpha<.065)discard;');
        rep('if(dist<13.){', 'if(bkMode <= 0 && dist<13.){');
      }
    }
    return src0.call(this, sh, s);
  };
  const up = P.useProgram, loc = P.getUniformLocation;
  B.apply = (gl, p) => { if (!p || p.__bs === B.stamp) return; if (p.__bl === undefined) p.__bl = loc.call(gl, p, 'bkMode'); if (p.__bl) gl.uniform1i(p.__bl, B.mode); p.__bs = B.stamp; };
  P.useProgram = function (p) { up.call(this, p); this.__bp = p; B.apply(this, p); };
  B.set = (gl, m) => { B.mode = m; B.stamp++; B.apply(gl, gl.__bp); };
})();
