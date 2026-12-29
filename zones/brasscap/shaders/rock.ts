// Made by tools/import-shaders.ts from the room's own shader code (base/mat.ts, grounds.ts, street.ts, lode.ts, light.ts). Don't change it here.
export interface Rock { textures: string[]; code: string }
export const ROCK: Record<string, Rock> = {
  wall: { textures: ["cloud","detail","noise","strata"], code: `fn @noise(m: MaterialRow, q: vec2f, s: f32, o: f32, x: vec2f, y: vec2f) -> vec4f { return ws_tex(m, $noise, q * s + o, x * s, y * s); }
fn @fall(a: f32, b: f32, x: f32) -> f32 { return 1.0 - smoothstep(a, b, x); }
fn @tint(c: vec3f, k: f32) -> vec3f { return (c - 1.0) * k + 1.0; }
fn @detail(m: MaterialRow, q: vec2f, s: f32, o: f32, x: vec2f, y: vec2f) -> vec4f { return ws_tex(m, $detail, q * s + o, x * s, y * s); }
fn @die(x: f32) -> f32 { return fract(sin(x) * 43758.5453); }
fn @look(p: PixelIn, m: MaterialRow, wp: vec3f, eye: vec3f, sn: vec3f, ng: vec3f) -> vec3f {
  var v30 = 0.0;
  var v2 = vec2f(0.0);
  v2 = vec2f(0.0);
  let v6 = @noise(m, wp.xz, 0.02173913, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y;
  let v9 = vec4f(sn.x, sn.y, sn.z, p.extra.y);
  let v12 = abs(v9.x) > abs(v9.z);
  let v8 = select(wp.x, wp.z, v12);
  let v14 = vec2f(v8, wp.y);
  let v17 = select(p.ddx_pos.x, p.ddx_pos.z, v12);
  let v18 = vec2f(v17, p.ddx_pos.y);
  let v19 = select(p.ddy_pos.x, p.ddy_pos.z, v12);
  let v20 = vec2f(v19, p.ddy_pos.y);
  let v16 = @noise(m, v14, 0.2, 0.31, v18, v20).z;
  let v22 = @noise(m, v14, 0.3030303, 0.17, v18, v20).z;
  let v24 = mix(ng.y, v9.y, 0.85);
  var v26 = v16;
  var v27 = v22;
  let v29 = @noise(m, vec2f(v8, wp.y), 0.3030303, 0.17, v18, v20);
  v26 = v29.y;
  v27 = v29.z;
  let v31 = v26 - 0.5;
  let v34 = v27 - 0.5;
  v30 = smoothstep(0.5, 0.9, (((v24 + (v31 * 0.16)) + (v34 * 0.3)) + ((v6 - 0.5) * 0.24)));
  let v42 = v30 > 0.001;
  let v55 = (sin(((wp.x * 0.042) + (wp.z * 0.024))) * 1.9) + (sin(((wp.z * 0.055) - (wp.x * 0.028))) * 1.15);
  let v56 = wp.y - v55;
  let v58 = (v16 - 0.5) * 0.5;
  let v44 = v56 + v58;
  var v60 = vec3f(0.0);
  let v61 = ws_tex(m, $strata, vec2f(0.5, (v44 * 0.001953125)), vec2f(0.0, (p.ddx_pos.y * 0.001953125)), vec2f(0.0, (p.ddy_pos.y * 0.001953125)));
  v60 = v61.xyz;
  let v71 = wp.x + wp.z;
  let v76 = p.ddx_pos.x + p.ddx_pos.z;
  let v80 = p.ddy_pos.x + p.ddy_pos.z;
  let v85 = vec4f(p.col.a, 0.3, 0.0, p.extra.x);
  let v88 = smoothstep(0.36, 0.66, ws_tex(m, $noise, vec2f((v8 * 0.01351351), ((v55 * 0.2) + (v71 * 0.001639344))), vec2f((v17 * 0.01351351), (v76 * 0.001639344)), vec2f((v19 * 0.01351351), (v80 * 0.001639344))).y) * ((v85.w * 0.5) + 0.75);
  let v89 = v88 * 4.6;
  let v90 = v89 * 0.5;
  let v94 = v85.w - 0.5;
  let v95 = v94 * 2.6;
  v60 = mix(v60, vec3f(0.4534565, 0.2427964, 0.1390225), ((@fall((v90 - 0.5), (v90 + 0.12), abs(((v44 - 286.8) + v95))) * smoothstep(0.35, 1.3, v89)) * 0.72));
  let v103 = v88 * 3.6;
  let v104 = v103 * 0.5;
  v60 = mix(v60, vec3f(0.4534565, 0.2427964, 0.1390225), ((@fall((v104 - 0.5), (v104 + 0.12), abs(((v44 - 110.5) + v95))) * smoothstep(0.35, 1.3, v103)) * 0.72));
  let v119 = min(length((wp.xz - vec2f(92.40122, 414.6194))), length((wp.xz - vec2f(448.9734, 190.9671))));
  v60 = mix(v60, vec3f(0.6387795, 0.3111805, 0.1061561), (((@fall(18.0, 46.0, v119) * smoothstep(14.5, 17.5, v119)) * @fall(0.8, 1.15, abs(((wp.y - 35.0) + (v94 * 2.4))))) * 0.45));
  let v145 = v94 * 1.1;
  let v148 = fract(((((v44 + (sin((v8 * 0.04347826)) * 1.3)) + ((ws_tex(m, $noise, vec2f((v8 * 0.004761905), 0.43), vec2f((v17 * 0.004761905), 0.0), vec2f((v19 * 0.004761905), 0.0)).y - 0.5) * 9.0)) + v145) * 0.0212766));
  let v159 = (smoothstep(0.0, 1.0, @loud(m, wp, sn, p.dist)) * 0.75) + 0.25;
  v60 = mix(v60, mix(vec3f(0.2348953, 0.08241421, 0.09151835), vec3f(0.5234432, 0.183549, 0.04455263), (smoothstep(0.36, 0.366, v148) * @fall(0.43, 0.436, v148))), ((((smoothstep(0.3, 0.306, v148) * @fall(0.5, 0.506, v148)) * 0.62) * v159) * (((smoothstep(0.45, 0.75, (v9.x * -1.0)) * @fall(60.0, 110.0, wp.y)) * -0.9) + 1.0)));
  v60 = v60 * @tint(mix(vec3f(1.14, 1.12, 0.84), vec3f(0.84, 0.74, 1.12), smoothstep(0.2, 0.8, v85.w)), (v159 * 0.75));
  v60 = v60 * ((v94 * 0.405) + 1.0);
  v60 = v60 * (1.0 - (smoothstep(0.56, 0.78, ws_tex(m, $noise, (vec2f(v71, wp.y) * vec2f(0.04347826, 0.01111111)), (vec2f(v76, p.ddx_pos.y) * vec2f(0.04347826, 0.01111111)), (vec2f(v80, p.ddy_pos.y) * vec2f(0.04347826, 0.01111111))).y) * 0.22));
  v60 = v60 * ((v16 * 0.28) + 0.86);
  var v191 = vec2f(0.0);
  let v192 = p.dist < 26.0;
  if (v192) {
    let v193 = @fall(9.0, 26.0, p.dist);
    let v200 = fract(((floor((v85.w * 4.99)) * 0.1666667) + 0.01));
    let v195 = (v200 - 0.33) * 1.7;
    let v203 = (fract((v200 * 3.7)) * 0.9) + 0.6;
    let v209 = cos(v195);
    let v211 = sin(v195);
    let v208 = vec2f(((v14.x * v209) + (v14.y * v211)), ((v14.y * v209) - (v14.x * v211)));
    let v218 = ((v208 * vec2f(1.0, 2.2)) / v203) + ((@noise(m, v14, 0.5263158, 0.0, v18, v20).xy - 0.5) * 0.3);
    let v228 = (v18.x * v209) + (v18.y * v211);
    let v231 = (v18.y * v209) - (v18.x * v211);
    let v234 = (vec2f(v228, v231) * vec2f(1.0, 2.2)) / v203;
    let v237 = (v20.x * v209) + (v20.y * v211);
    let v240 = (v20.y * v209) - (v20.x * v211);
    let v243 = (vec2f(v237, v240) * vec2f(1.0, 2.2)) / v203;
    let v225 = @detail(m, v218, 0.1639344, 0.37, v234, v243);
    let v245 = @detail(m, v218, 0.5882353, 0.11, v234, v243);
    let v247 = smoothstep(0.42, 0.6, @noise(m, v14, 0.1587302, 0.2, v18, v20).y);
    let v250 = ((v247 * 0.5) + 0.5) * v193;
    let v254 = v225.y - 0.5;
    v60 = v60 * (((v254 * 0.34) * v250) + 1.0);
    v60 = v60 * clamp(((((v225.y - @detail(m, (v218 + vec2f(0.02, 0.055)), 0.1639344, 0.37, v234, v243).y) * 0.95) * v250) + 1.0), 0.5, 1.45);
    v191 = (vec2f(v254, (sin((v225.y * 23.0)) * 0.5)) * 0.62) * v250;
    v60 = v60 * @tint(vec3f(0.55, 0.45, 0.52), ((((v225.x * v247) * v193) * 0.7) * ((smoothstep(0.0, 0.18, v24) * -0.8) + 1.0)));
    v60 = v60 * (((((v245.y - 0.5) * 0.16) + ((v245.w - 0.5) * 0.22)) * v193) + 1.0);
    let v291 = p.dist < 9.0;
    if (v291) {
      let v292 = @fall(3.5, 9.0, p.dist);
      let v302 = (v203 * 1.3) + 0.15;
      let v294 = (vec2f((v208.x + (v208.y * 0.35)), ((v208.y * 1.6) - (v208.x * 0.3))) / v302) + ((v225.z - 0.5) * 0.1);
      let v314 = vec2f((v228 + (v231 * 0.35)), ((v231 * 1.6) - (v228 * 0.3))) / v302;
      let v321 = vec2f((v237 + (v240 * 0.35)), ((v240 * 1.6) - (v237 * 0.3))) / v302;
      let v307 = @detail(m, v294, 0.5882353, 0.0, v314, v321);
      let v323 = ((v247 * 0.65) + 0.35) * v292;
      let v331 = v307.y - 0.5;
      v60 = v60 * clamp(((((((v307.y - @detail(m, (v294 + vec2f(0.011, 0.02)), 0.5882353, 0.0, v314, v321).y) * 0.8) + (v331 * 0.24)) * v323) + (((@noise(m, v14, 3.225806, 0.0, v18, v20).z - @noise(m, (v14 + vec2f(0.004, 0.006)), 3.225806, 0.0, v18, v20).z) * ((smoothstep(0.4, 0.62, v225.z) * 0.5) + 0.12)) * v292)) + 1.0), 0.55, 1.5);
      v60 = v60 * @tint(vec3f(0.58, 0.48, 0.54), ((v307.x * v323) * 0.55));
      v191 = v191 + ((vec2f((sin((v307.y * 17.0)) * 0.5), v331) * 0.5) * v323);
    }
  }
  let v359 = (ws_tex(m, $noise, vec2f((v8 * 0.09090909), (v44 * 0.0212766)), vec2f((v17 * 0.09090909), (p.ddx_pos.y * 0.0212766)), vec2f((v19 * 0.09090909), (p.ddy_pos.y * 0.0212766))).y - 0.5) * 0.5;
  let v372 = p.dist < 420.0;
  if (v372) {
    let v373 = (((((v61.w - 0.5) * 4.0) - v58) - 0.4) - (v94 * 0.4)) + v359;
    let v396 = smoothstep(0.47, 0.53, ws_tex(m, $noise, vec2f((v8 * 0.03030303), (v44 * 0.05263158)), vec2f((v17 * 0.03030303), (p.ddx_pos.y * 0.05263158)), vec2f((v19 * 0.03030303), (p.ddy_pos.y * 0.05263158))).y) * @fall(170.0, 420.0, p.dist);
    v60 = v60 * @tint(vec3f(1.9, 2.2, 1.25), ((smoothstep(-0.02, 0.03, v373) * @fall(0.13, 0.22, v373)) * v396));
    v60 = v60 * @tint(vec3f(0.52, 0.42, 0.62), (((smoothstep(-0.5, -0.06, v373) * @fall(-0.03, 0.01, v373)) * v396) * ((smoothstep(0.3, 0.7, ws_tex(m, $noise, vec2f((v8 * 0.05263158), ((v44 * 0.04347826) + 0.37)), vec2f((v17 * 0.05263158), (p.ddx_pos.y * 0.04347826)), vec2f((v19 * 0.05263158), (p.ddy_pos.y * 0.04347826))).x) * 0.85) + 0.15)));
  }
  let v421 = ws_tex(m, $noise, vec2f((v8 * 0.1111111), (wp.y * 0.004761905)), vec2f((v17 * 0.1111111), (p.ddx_pos.y * 0.004761905)), vec2f((v19 * 0.1111111), (p.ddy_pos.y * 0.004761905)));
  let v434 = smoothstep(0.05, 0.3, p.extra.z);
  v60 = v60 * (1.0 - ((smoothstep(0.58, 0.72, v421.y) * 0.14) * v434));
  let v438 = (v434 * @fall(260.0, 560.0, p.dist)) * 1.1;
  let v442 = v438 > 0.01;
  if (v442) {
    let v443 = v56;
    let v444 = (v443 + (sin((v443 * 0.23)) * 2.0)) * 0.1;
    let v450 = floor(v444);
    let v452 = fract(v444);
    let v454 = (v8 * 0.1176471) + (@die(((v450 * 12.9898) + 37.719)) * 7.0);
    let v461 = floor(v454);
    let v463 = @fall(22.0, 75.0, p.dist);
    let v466 = fract(v454);
    let v468 = v450 * 78.233;
    let v469 = (v461 * 12.9898) + v468;
    let v465 = ((((v466 - ((@die((v469 + 75.438)) * 0.6) + 0.2)) + (v359 * 0.05)) + (((v452 - 0.5) * (@die((v469 + 113.157)) - 0.5)) * 0.17)) + ((max((v452 - ((@die((v469 + 414.909)) * 0.5) + 0.25)), 0.0) * (@die((v469 + 452.628)) - 0.5)) * 0.3)) * 8.5;
    let v501 = @fall(0.24, 0.4, v9.y);
    let v497 = (step(0.3, @die((v469 + 150.876))) * v501) * mix(1.0, step(0.34, @die((v469 + 490.347))), v463);
    let v518 = @die((v469 + 528.066)) > 0.5;
    let v519 = select((1.0 - v452), v452, v518);
    let v508 = (((@die((v469 + 188.595)) * 0.17) + 0.07) * mix(((v452 * -0.6) + 1.15), ((smoothstep(0.04, 0.8, v519) * @fall(0.86, 0.99, v519)) * 1.25), v463)) + 0.004;
    let v531 = ((v461 + step(0.0, v465)) * 12.9898) + v468;
    let v540 = @die((v469 + 603.504)) > 0.5;
    let v541 = select((1.0 - v466), v466, v540);
    let v536 = mix(1.0, ((smoothstep(0.1, 0.75, v541) * @fall(0.8, 0.98, v541)) * ((v359 * 1.2) + 0.95)), v463) * 0.011;
    let v550 = v8 * 0.1851852;
    var v552 = vec3f((((((@die((v531 + 226.314)) - 0.5) * v501) * ((v463 * -0.45) + 1.0)) * 0.36) + 1.0));
    let v565 = v444 * 0.3333333;
    let v568 = (floor(v550) * 12.9898) + (floor(v565) * 78.233);
    let v576 = fract(v550);
    let v587 = (1.0 - fract(v565)) * 30.0;
    let v593 = (@die((v568 + 301.752)) * 20.0) + 8.0;
    v552 = v552 * @tint(mix(vec3f(0.56, 0.46, 0.62), vec3f(1.22, 1.28, 1.36), step(0.78, @die((v568 + 377.19)))), ((((((step(0.52, @die((v568 + 339.471))) * smoothstep(0.0, 0.22, v576)) * @fall(0.72, 1.0, v576)) * smoothstep(0.3, 0.7, ((v421.z + v421.x) * 0.5))) * smoothstep(0.0, 1.2, v587)) * @fall((v593 * 0.35), v593, v587)) * 0.75));
    v552 = v552 * @tint(vec3f(0.52, 0.4, 0.5), (((@fall(v536, ((v536 * 1.9) + 0.0004), abs(((v452 - (@die((v531 + 565.785)) * 0.05)) - 0.011))) * step(0.24, @die((v531 + 264.033)))) * v501) * ((@die((v531 + 641.223)) * 0.85) + 0.1)));
    let v619 = select(-0.8443419, 0.4749423, v12) > 0.0;
    let v621 = v465 * select(1.0, -1.0, v619);
    v552 = v552 * @tint(vec3f(1.34, 1.36, 1.2), ((((smoothstep((v508 * 0.7), v508, v621) * @fall((v508 + 0.1), (v508 + 0.42), v621)) * v497) * smoothstep(0.01, 0.07, v508)) * 0.8));
    v552 = v552 * @tint(vec3f(0.42, 0.3, 0.42), ((@fall((v508 * 0.45), v508, abs(v465)) * v497) * ((@die((v469 + 678.942)) * 0.75) + 0.25)));
    let v644 = @tint(v552, v438);
    v60 = v60 * v644;
  }
  let v646 = (smoothstep(0.0, 0.18, v24) * v434) * @fall(60.0, 150.0, p.dist);
  let v651 = v646 > 0.004;
  if (v651) {
    let v652 = (p.dist * 0.0014) + 0.012;
    let v655 = ws_tex(m, $detail, (vec2f((v8 * 0.1639344), (wp.y * 0.212766)) + 0.61), vec2f((v17 * 0.1639344), (p.ddx_pos.y * 0.212766)), vec2f((v19 * 0.1639344), (p.ddy_pos.y * 0.212766)));
    let v667 = wp.y + ((ws_tex(m, $noise, vec2f((v8 * 0.01030928), (wp.y * 0.007633588)), vec2f((v17 * 0.01030928), (p.ddx_pos.y * 0.007633588)), vec2f((v19 * 0.01030928), (p.ddy_pos.y * 0.007633588))).y - 0.5) * 0.9);
    let v686 = floor((v667 * 0.2604167)) * 12.9898;
    let v692 = v655.y - 0.5;
    let v684 = floor((((v8 * 0.08695652) + (@die(((v686 + 391.165) + 1169.289)) * 6.0)) + (v692 * 0.06)));
    let v697 = v684 * 78.233;
    let v696 = @die(((v686 + v697) + 1207.008));
    let v702 = v696 < 0.68;
    let v704 = v696 < 0.3;
    let v701 = select(select(1.28, 0.96, v702), 0.48, v704);
    let v706 = ((v667 / v701) + (sin(((v667 * 2.7) + v684)) * 0.13)) + (v692 * 0.07);
    let v715 = floor(v706);
    let v717 = fract(v706);
    let v723 = v715 * 12.9898;
    let v719 = (((v8 / ((v701 * 1.5) + 0.9)) + (@die(((v723 + v697) + 792.099)) * 9.0)) + (((v717 - 0.5) * (@die(((v723 + 234.699) + 829.818)) - 0.5)) * 0.5)) + (v692 * 0.03);
    let v739 = floor(v719);
    let v741 = fract(v719);
    let v745 = v715 * 78.233;
    let v746 = (v739 * 12.9898) + v745;
    let v749 = (@die((v746 + 905.256)) * 0.4) + 0.3;
    let v754 = step(0.4, @die((v746 + 867.537)));
    let v756 = @die((((((v739 * 2.0) + (step(v749, v741) * v754)) * 12.9898) + v745) + 942.975));
    let v765 = 0.5 + (v756 * 0.36);
    let v768 = smoothstep((v765 - v652), (v765 + v652), v717);
    let v776 = ((smoothstep(0.3, 0.52, ws_tex(m, $noise, (vec2f((v8 * 0.03703704), (wp.y * 0.03225806)) + 0.4), vec2f((v17 * 0.03703704), (p.ddx_pos.y * 0.03225806)), vec2f((v19 * 0.03703704), (p.ddy_pos.y * 0.03225806))).y) * 0.45) + 0.55) * v646;
    let v793 = v756 - 0.5;
    var v792 = vec3f(((v793 * 0.42) + 1.0));
    v792 = v792 * ((v692 * 0.24) + 1.0);
    v792 = v792 * mix(vec3f(0.9, 0.87, 0.92), vec3f(1.24, 1.26, 1.2), v768);
    v792 = v792 * @tint(vec3f(0.42, 0.32, 0.42), (@fall(0.0, ((v756 * 0.16) + 0.09), v717) * 0.85));
    v792 = v792 * @tint(vec3f(0.48, 0.36, 0.44), ((@fall((v652 * 0.6), ((v652 * 1.6) + 0.02), (min(min(v741, (1.0 - v741)), mix(1.0, abs((v741 - v749)), v754)) * 1.7)) * ((v768 * -0.5) + 1.0)) * 0.85));
    v792 = v792 * (((((fract((((v717 * (v701 * 3.2)) + (v756 * 0.8)) + (v655.y * 0.3))) - 0.5) * 0.3) * step(0.9, v701)) * @fall(20.0, 45.0, p.dist)) + 1.0);
    v792 = v792 * @tint(vec3f(0.72, 0.62, 0.68), ((v655.x * @fall(9.0, 26.0, p.dist)) * 0.6));
    let v843 = @tint(v792, v776);
    v60 = v60 * v843;
    v2 = vec2f(((v793 * 0.7) + (v692 * 0.3)), (mix(-0.34, 0.42, v768) + ((v655.z - 0.5) * 0.3))) * v776;
  }
  let v854 = 1.0 - v30;
  let v855 = v191 * v854;
  v2 = v2 + v855;
  var v857 = v60;
  let v861 = select(0.0, 1.0, v42) > 0.5;
  if (v861) {
    var v862 = mix(vec3f(0.2673581, 0.1390225, 0.1165758), vec3f(0.4995053, 0.183549, 0.07382777), smoothstep(40.0, 105.0, wp.y));
    v862 = mix(v862, vec3f(0.4995053, 0.1701384, 0.07805659), smoothstep(170.0, 235.0, wp.y));
    v862 = mix(v862, vec3f(0.4205079, 0.2309981, 0.1332085), smoothstep(290.0, 350.0, wp.y));
    let v950 = v862 * vec3f(0.84, 0.62, 0.5);
    v862 = mix(v862, v950, ((smoothstep(0.42, 0.66, @noise(m, wp.xz, 0.008333333, 0.37, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.45) * @fall(2500.0, 8000.0, p.dist)));
    let v957 = v862 * vec3f(1.14, 1.1, 1.02);
    v862 = mix(v862, v957, (@fall(0.3, 0.55, @noise(m, wp.xz, 0.003225806, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.55));
    v862 = v862 * vec3f(0.776, 0.752, 0.776);
    v862 = v862 * (((mix(0.5, v6, @fall(900.0, 3000.0, p.dist)) * 0.16) + (mix(0.5, v22, @fall(90.0, 360.0, p.dist)) * 0.14)) + 0.86);
    v862 = v862 * @tint(vec3f(0.72, 0.62, 0.58), (((smoothstep(0.42, 0.68, @noise(m, wp.xz, 0.02702703, 0.71, p.ddx_pos.xz, p.ddy_pos.xz).y) * 0.6) * @fall(800.0, 2600.0, p.dist)) + ((smoothstep(0.46, 0.64, @noise(m, wp.xz, 0.08, 0.23, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.4) * @fall(280.0, 900.0, p.dist))));
    v862 = v862 * ((mix(0.5, @detail(m, wp.xz, 0.02631579, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y, @fall(700.0, 2400.0, p.dist)) * 0.12) + 0.94);
    v862 = mix(v862, v60, 0.85);
    v857 = mix(v60, v862, v30);
    let v997 = (v22 - 0.5) * 0.5;
    let v1000 = v997 > 0.07;
    if (v1000) {
      let v1009 = v30 * 0.3;
      v857 = mix(v857, (vec3f(0.4423229, 0.2195197, 0.1061561) * ((v22 * 0.26) + 0.86)), (smoothstep(0.32, 0.68, (v997 + ((@noise(m, wp.xz, 0.1111111, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.5))) * v1009));
    }
    let v1012 = wp.y < 10.8;
    if (v1012) {
      let v1020 = @fall(8.5, 10.8, wp.y) * v30;
      v857 = mix(v857, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v22 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), v1020);
    }
  }
  let v1035 = wp.y < 10.8;
  if (v1035) {
    v857 = mix(v857, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v22 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), (@fall(8.5, 10.8, wp.y) * v854));
  }
  let v1047 = v30 * 0.85;
  var v1046 = normalize(mix(ng, v9.xyz, v1047));
  let v1050 = abs(v2.x);
  let v1051 = abs(v2.y);
  let v1053 = (v1050 + v1051) > 0.002;
  if (v1053) {
    let v1054 = v1046.x * -1.0;
    let v1055 = vec3f(v1046.z, 0.0, v1054);
    let v1057 = normalize((v1055 + vec3f(0.0001, 0.0, 0.0)));
    let v1058 = v1057 * v2.x;
    let v1059 = v1046 + v1058;
    let v1060 = cross(v1046, v1057);
    let v1061 = v1060 * v2.y;
    v1046 = normalize((v1059 + v1061));
  }
  let v1065 = v1046;
  var v1066 = vec3f(0.0);
  let v1070 = (v1065.y * 0.5) + 0.5;
  var v1068 = mix(vec3f(0.7, 0.31, 0.23), vec3f(0.62, 0.41, 0.54), ((v1070 * v1070) * ((v1070 * -2.0) + 3.0)));
  var v1076 = 0.0;
  var v1079 = vec3f(1.0);
  let v1081 = normalize(v9.xyz);
  let v1083 = length((wp - eye));
  let v1085 = smoothstep(45.0, 170.0, v1083) * 0.4;
  let v1087 = normalize(mix(v1065, v1081, v1085));
  let v1080 = dot(v1087, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v1090 = dot(v1065, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v1098 = @fall(0.5, 0.85, v1065.y);
  v1066 = ((vec3f(5.3, 3.1, 1.28) * v9.w) * mix(clamp((max(v1090, 0.0) / max(dot(v1081, vec3f(-0.9800037, 0.1960007, -0.03430013)), 0.12)), 0.0, 2.0), 1.0, v1085)) * v1098;
  v1076 = smoothstep(-0.15, 0.8, v1080);
  v1068 = v1068 * @tint(vec3f(0.48, 0.56, 0.78), (v1098 * @fall(-0.35, 0.25, v1080)));
  let v1107 = @fall(80.0, 150.0, wp.y);
  v1079 = @tint(vec3f(0.22, 0.62, 1.6), ((v1098 * @fall(-0.2, 0.45, v1080)) * v1107));
  v1068 = v1068 * v1079;
  let v1114 = normalize(mix(v1065, v1081, (v1085 * 0.6)));
  let v1111 = max(dot(v1114, vec3f(0.9, 0.12, 0.42)), (dot(v1114, vec3f(0.42, -0.1, 0.9)) * @fall(40.0, 60.0, length((wp.xz - vec2f(256.0, 186.0)))))) + (v94 * 0.3);
  v1066 = v1066 + ((mix((vec3f(1.7, 1.25, 1.15) * smoothstep(0.44, 0.72, v1111)), vec3f(3.3, 2.3, 1.35), smoothstep(0.72, 0.98, v1111)) * (v145 + 1.0)) * ((v1098 * v1107) * smoothstep(0.0, 0.12, p.extra.z)));
  v1068 = v1068 * (((dot(v1087, vec3f(-0.2, 0.25, -0.95)) * v1098) * 0.6) + 1.0);
  let v1143 = (dot(v1065, vec3f(-0.8197172, 0.3397925, 0.4610909)) * 0.5) + 0.5;
  var v1140 = mix(vec3f(0.34, 0.2, 0.36), vec3f(1.5, 0.76, 0.52), (v1143 * v1143));
  v1140 = mix(vec3f(0.24, 0.17, 0.38), vec3f(2.4, 1.36, 0.74), v1076);
  let v1147 = smoothstep(0.0, 0.1, p.extra.z);
  let v1148 = 1.0 - p.extra.z;
  let v1152 = (((v1147 * v1148) * v1148) * 5.5) * v1079;
  v1140 = v1140 * v1152;
  let v1157 = (dot(v1065, vec3f(0.62, -0.45, 0.64)) * 0.5) + 0.5;
  let v1165 = v1068 * (p.extra.z + ((v1147 * 0.5) * v1148));
  v1066 = v1066 + (((v1165 + vec3f(0.01, 0.009, 0.016)) + (mix(vec3f(0.05, 0.03, 0.13), vec3f(0.12, 0.095, 0.21), (v1157 * v1157)) * (1.0 - v1147))) * 1.8);
  v1066 = v1066 + v1140;
  let v1171 = vec3f(0.03637973, 0.01774621, 0.012866) * v1079;
  v1066 = v1066 + v1171;
  var v1173 = vec3f(0.0);
  let v1174 = max(dot(v1065, vec3f(-0.8443419, 0.2480254, 0.4749423)), 0.0) * smoothstep(0.0, 0.03, p.extra.z);
  let v1179 = v1174 > 0.0;
  if (v1179) {
    let v1198 = (wp.xz + (vec2f(-3.404255, 1.914894) * (700.0 - wp.y))) * 0.003846154;
    v1173 = (((((((vec3f(0.6, 0.7, 1.1) * mix(1.0, 0.45, smoothstep(0.5, 0.85, p.extra.z))) * (1.0 - p.sun)) * p.extra.w) + p.sun) * @tint(vec3f(0.22, 0.6, 1.5), ((@fall(0.15, 0.65, v1090) * @fall(0.35, 0.7, v1065.y)) * v1107))) * vec3f(4.6895, 3.1295, 1.992)) * v1174) * (1.0 - (mix(0.22, smoothstep(0.52, 0.68, ws_tex(m, $cloud, ((vec2f(dot(v1198, vec2f(-0.8715755, 0.4902612)), dot(v1198, vec2f(-0.4902612, -0.8715755))) * vec2f(0.42, 0.6)) + vec2f((p.time * 0.006), 0.31)), vec2f(0.0), vec2f(0.0)).x), @fall(150.0, 240.0, v1083)) * 0.5));
  }
  let v1213 = v857.xyz;
  let v1214 = v1066 * v85.x;
  let v1216 = (v1214 + p.col.rgb) + v1173;
  return v1213 * v1216;
}` },
  slope: { textures: ["cloud","detail","noise","strata"], code: `fn @noise(m: MaterialRow, q: vec2f, s: f32, o: f32, x: vec2f, y: vec2f) -> vec4f { return ws_tex(m, $noise, q * s + o, x * s, y * s); }
fn @fall(a: f32, b: f32, x: f32) -> f32 { return 1.0 - smoothstep(a, b, x); }
fn @tint(c: vec3f, k: f32) -> vec3f { return (c - 1.0) * k + 1.0; }
fn @detail(m: MaterialRow, q: vec2f, s: f32, o: f32, x: vec2f, y: vec2f) -> vec4f { return ws_tex(m, $detail, q * s + o, x * s, y * s); }
fn @die(x: f32) -> f32 { return fract(sin(x) * 43758.5453); }
struct @stone_out { a: f32, b: f32, c: vec2f, d: f32 }
fn @stone(m: MaterialRow, a0: vec2f, a1: vec2f, a2: f32, a3: f32, a4: f32, a5: f32, a6: f32) -> @stone_out {
  let v0 = vec2f(((a0.x * a3) - (a0.y * a4)), ((a0.x * a4) + (a0.y * a3))) / a2;
  let v9 = floor(v0.y);
  let v11 = v0.x + @die(((v9 * 12.9898) + ((a5 + 5.0) * 37.719)));
  let v18 = floor(v11);
  let v23 = (v18 * 12.9898) + (v9 * 78.233);
  let v20 = @die((v23 + (a5 * 37.719)));
  let v27 = @die((v23 + ((a5 + 1.0) * 37.719)));
  let v32 = @die((v23 + ((a5 + 2.0) * 37.719)));
  let v37 = (v20 * 0.24) + 0.2;
  let v40 = (vec2f((v11 - v18), (v0.y - v9)) - 0.5) - ((vec2f(v27, v32) - 0.5) * (0.96 - (v37 * 2.0)));
  let v52 = v27 * 6.283;
  let v51 = cos(v52);
  let v54 = sin(v52);
  let v56 = vec2f(((v40.x * v51) + (v40.y * v54)), ((v40.y * v51) - (v40.x * v54)));
  let v73 = v40 + (vec2f(((a1.x * a3) - (a1.y * a4)), ((a1.x * a4) + (a1.y * a3))) * 0.11);
  let v64 = vec2f(((v73.x * v51) + (v73.y * v54)), ((v73.y * v51) - (v73.x * v54)));
  var v81 = vec3f(-9.0, 0.0, 0.0);
  var v82 = -9.0;
  let v85 = v20 * 5.0;
  let v83 = v37 * ((fract(((v32 * 3.7) + v85)) * 0.42) + 0.58);
  let v91 = dot(v56, vec2f(0.9800666, 0.1986693)) / v83;
  let v95 = v91 > -9.0;
  v81 = select(vec3f(-9.0, 0.0, 0.0), vec3f(v91, 0.9800666, 0.1986693), v95);
  v82 = max(-9.0, (dot(v64, vec2f(0.9800666, 0.1986693)) / v83));
  let v100 = v37 * ((fract(((v32 * 6.0) + v85)) * 0.42) + 0.58);
  let v107 = dot(v56, vec2f(0.5763019, 0.8172369)) / v100;
  let v111 = v107 > v81.x;
  v81 = select(v81, vec3f(v107, 0.5763019, 0.8172369), v111);
  v82 = max(v82, (dot(v64, vec2f(0.5763019, 0.8172369)) / v100));
  let v116 = v37 * ((fract(((v32 * 8.3) + v85)) * 0.42) + 0.58);
  let v123 = dot(v56, vec2f(-0.8636185, 0.5041459)) / v116;
  let v127 = v123 > v81.x;
  v81 = select(v81, vec3f(v123, -0.8636185, 0.5041459), v127);
  v82 = max(v82, (dot(v64, vec2f(-0.8636185, 0.5041459)) / v116));
  let v132 = v37 * ((fract(((v32 * 10.6) + v85)) * 0.42) + 0.58);
  let v139 = dot(v56, vec2f(-0.5585104, -0.8294975)) / v132;
  let v143 = v139 > v81.x;
  v81 = select(v81, vec3f(v139, -0.5585104, -0.8294975), v143);
  v82 = max(v82, (dot(v64, vec2f(-0.5585104, -0.8294975)) / v132));
  let v148 = v37 * ((fract(((v32 * 12.9) + v85)) * 0.42) + 0.58);
  let v155 = dot(v56, vec2f(0.06396732, -0.997952)) / v148;
  let v159 = v155 > v81.x;
  v81 = select(v81, vec3f(v155, 0.06396732, -0.997952), v159);
  v82 = max(v82, (dot(v64, vec2f(0.06396732, -0.997952)) / v148));
  let v164 = step(fract((v20 * 7.3)), a6);
  let v169 = @fall(0.96, 1.03, v81.x);
  let v168 = v164 * v169;
  let v171 = (fract(((v32 * 5.3) + v27)) * 0.56) + 0.3;
  let v177 = smoothstep((v171 - 0.03), (v171 + 0.03), v81.x);
  let v185 = v81.y * v51;
  let v186 = v81.z * v54;
  let v188 = v81.y * v54;
  let v189 = v81.z * v51;
  let v181 = mix(((vec2f(v20, v32) - 0.5) * 0.6), (vec2f((v185 - v186), (v188 + v189)) * ((v171 * 0.55) + 0.25)), v177);
  let v203 = @fall(0.85, 1.15, v82);
  return @stone_out(v168, v27, vec2f(((v181.x * a3) + (v181.y * a4)), ((v181.y * a3) - (v181.x * a4))), ((v164 * v203) * (1.0 - v168)));
}
fn @look(p: PixelIn, m: MaterialRow, wp: vec3f, eye: vec3f, sn: vec3f, ng: vec3f) -> vec3f {
  var v39 = 0.0;
  var v2 = vec2f(0.0);
  v2 = vec2f(0.0);
  let v6 = @noise(m, wp.xz, 0.02173913, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y;
  let v9 = vec4f(sn.x, sn.y, sn.z, p.extra.y);
  let v12 = abs(v9.x) > abs(v9.z);
  let v8 = select(wp.x, wp.z, v12);
  let v15 = vec2f(v8, wp.y);
  let v16 = ng.y > 0.6;
  let v14 = select(v15, wp.xz, v16);
  let v19 = select(p.ddx_pos.x, p.ddx_pos.z, v12);
  let v20 = vec2f(v19, p.ddx_pos.y);
  let v21 = select(v20, p.ddx_pos.xz, v16);
  let v22 = select(p.ddy_pos.x, p.ddy_pos.z, v12);
  let v23 = vec2f(v22, p.ddy_pos.y);
  let v24 = select(v23, p.ddy_pos.xz, v16);
  let v18 = @noise(m, v14, 0.2, 0.31, v21, v24).z;
  let v26 = @noise(m, v14, 0.3030303, 0.17, v21, v24).z;
  let v28 = mix(ng.y, v9.y, 0.85);
  var v30 = v18;
  var v31 = v26;
  let v32 = ng.y < 0.75;
  if (v32) {
    let v33 = @noise(m, v15, 0.3030303, 0.17, v20, v23);
    let v35 = smoothstep(0.4, 0.75, ng.y);
    v30 = mix(v33.y, @noise(m, wp.xz, 0.2, 0.31, p.ddx_pos.xz, p.ddy_pos.xz).z, v35);
    v31 = mix(v33.z, @noise(m, wp.xz, 0.3030303, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).z, v35);
  }
  let v40 = v30 - 0.5;
  let v43 = v31 - 0.5;
  v39 = smoothstep(0.5, 0.9, (((v28 + (v40 * 0.16)) + (v43 * 0.3)) + ((v6 - 0.5) * 0.24)));
  let v51 = v39 > 0.001;
  var v69 = vec3f(0.0);
  let v70 = v39 < 0.999;
  let v71 = v28 < 0.97;
  let v72 = v70 || v71;
  if (v72) {
    let v64 = (sin(((wp.x * 0.042) + (wp.z * 0.024))) * 1.9) + (sin(((wp.z * 0.055) - (wp.x * 0.028))) * 1.15);
    let v67 = (v18 - 0.5) * 0.5;
    let v53 = (wp.y - v64) + v67;
    let v73 = ws_tex(m, $strata, vec2f(0.5, (v53 * 0.001953125)), vec2f(0.0, (p.ddx_pos.y * 0.001953125)), vec2f(0.0, (p.ddy_pos.y * 0.001953125)));
    v69 = v73.xyz;
    let v83 = wp.x + wp.z;
    let v88 = p.ddx_pos.x + p.ddx_pos.z;
    let v92 = p.ddy_pos.x + p.ddy_pos.z;
    let v98 = vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x);
    let v101 = smoothstep(0.36, 0.66, ws_tex(m, $noise, vec2f((v8 * 0.01351351), ((v64 * 0.2) + (v83 * 0.001639344))), vec2f((v19 * 0.01351351), (v88 * 0.001639344)), vec2f((v22 * 0.01351351), (v92 * 0.001639344))).y) * ((v98.w * 0.5) + 0.75);
    let v102 = v101 * 4.6;
    let v103 = v102 * 0.5;
    let v107 = v98.w - 0.5;
    let v108 = v107 * 2.6;
    v69 = mix(v69, vec3f(0.4534565, 0.2427964, 0.1390225), ((@fall((v103 - 0.5), (v103 + 0.12), abs(((v53 - 286.8) + v108))) * smoothstep(0.35, 1.3, v102)) * 0.72));
    let v116 = v101 * 3.6;
    let v117 = v116 * 0.5;
    v69 = mix(v69, vec3f(0.4534565, 0.2427964, 0.1390225), ((@fall((v117 - 0.5), (v117 + 0.12), abs(((v53 - 110.5) + v108))) * smoothstep(0.35, 1.3, v116)) * 0.72));
    let v132 = min(length((wp.xz - vec2f(92.40122, 414.6194))), length((wp.xz - vec2f(448.9734, 190.9671))));
    v69 = mix(v69, vec3f(0.6387795, 0.3111805, 0.1061561), (((@fall(18.0, 46.0, v132) * smoothstep(14.5, 17.5, v132)) * @fall(0.8, 1.15, abs(((wp.y - 35.0) + (v107 * 2.4))))) * 0.45));
    let v161 = fract(((((v53 + (sin((v8 * 0.04347826)) * 1.3)) + ((ws_tex(m, $noise, vec2f((v8 * 0.004761905), 0.43), vec2f((v19 * 0.004761905), 0.0), vec2f((v22 * 0.004761905), 0.0)).y - 0.5) * 9.0)) + (v107 * 1.1)) * 0.0212766));
    let v172 = (smoothstep(0.0, 1.0, @loud(m, wp, sn, p.dist)) * 0.75) + 0.25;
    v69 = mix(v69, mix(vec3f(0.2348953, 0.08241421, 0.09151835), vec3f(0.5234432, 0.183549, 0.04455263), (smoothstep(0.36, 0.366, v161) * @fall(0.43, 0.436, v161))), ((((smoothstep(0.3, 0.306, v161) * @fall(0.5, 0.506, v161)) * 0.62) * v172) * (((smoothstep(0.45, 0.75, (v9.x * -1.0)) * @fall(60.0, 110.0, wp.y)) * -0.9) + 1.0)));
    v69 = v69 * @tint(mix(vec3f(1.14, 1.12, 0.84), vec3f(0.84, 0.74, 1.12), smoothstep(0.2, 0.8, v98.w)), (v172 * 0.75));
    v69 = v69 * ((v107 * 0.405) + 1.0);
    v69 = v69 * (1.0 - (smoothstep(0.56, 0.78, ws_tex(m, $noise, (vec2f(v83, wp.y) * vec2f(0.04347826, 0.01111111)), (vec2f(v88, p.ddx_pos.y) * vec2f(0.04347826, 0.01111111)), (vec2f(v92, p.ddy_pos.y) * vec2f(0.04347826, 0.01111111))).y) * 0.22));
    v69 = v69 * ((v18 * 0.28) + 0.86);
    var v204 = vec2f(0.0);
    let v205 = p.dist < 26.0;
    let v206 = v39 < 0.97;
    let v207 = v205 && v206;
    if (v207) {
      let v208 = @fall(9.0, 26.0, p.dist);
      let v219 = fract(((floor(((v98.z * 255.0) + 0.5)) + (floor((v98.w * 4.99)) * 0.1666667)) + 0.01));
      let v210 = (v219 - 0.33) * 1.7;
      let v222 = (fract((v219 * 3.7)) * 0.9) + 0.6;
      let v228 = cos(v210);
      let v230 = sin(v210);
      let v227 = vec2f(((v14.x * v228) + (v14.y * v230)), ((v14.y * v228) - (v14.x * v230)));
      let v238 = select(vec2f(1.0, 2.2), vec2f(1.0), v16);
      let v237 = ((v227 * v238) / v222) + ((@noise(m, v14, 0.5263158, 0.0, v21, v24).xy - 0.5) * 0.3);
      let v248 = (v21.x * v228) + (v21.y * v230);
      let v251 = (v21.y * v228) - (v21.x * v230);
      let v254 = (vec2f(v248, v251) * v238) / v222;
      let v257 = (v24.x * v228) + (v24.y * v230);
      let v260 = (v24.y * v228) - (v24.x * v230);
      let v263 = (vec2f(v257, v260) * v238) / v222;
      let v245 = @detail(m, v237, 0.1639344, 0.37, v254, v263);
      let v265 = @detail(m, v237, 0.5882353, 0.11, v254, v263);
      let v267 = smoothstep(0.42, 0.6, @noise(m, v14, 0.1587302, 0.2, v21, v24).y);
      let v270 = ((v267 * 0.5) + 0.5) * v208;
      let v274 = v245.y - 0.5;
      v69 = v69 * (((v274 * 0.34) * v270) + 1.0);
      v69 = v69 * clamp(((((v245.y - @detail(m, (v237 + vec2f(0.02, 0.055)), 0.1639344, 0.37, v254, v263).y) * 0.95) * v270) + 1.0), 0.5, 1.45);
      v204 = (vec2f(v274, (sin((v245.y * 23.0)) * 0.5)) * 0.62) * v270;
      v69 = v69 * @tint(vec3f(0.55, 0.45, 0.52), ((((v245.x * v267) * v208) * 0.7) * (((smoothstep(0.0, 0.18, v28) * @fall(0.6, 0.76, v28)) * -0.8) + 1.0)));
      v69 = v69 * (((((v265.y - 0.5) * 0.16) + ((v265.w - 0.5) * 0.22)) * v208) + 1.0);
      let v313 = p.dist < 9.0;
      if (v313) {
        let v314 = @fall(3.5, 9.0, p.dist);
        let v324 = (v222 * 1.3) + 0.15;
        let v316 = (vec2f((v227.x + (v227.y * 0.35)), ((v227.y * 1.6) - (v227.x * 0.3))) / v324) + ((v245.z - 0.5) * 0.1);
        let v336 = vec2f((v248 + (v251 * 0.35)), ((v251 * 1.6) - (v248 * 0.3))) / v324;
        let v343 = vec2f((v257 + (v260 * 0.35)), ((v260 * 1.6) - (v257 * 0.3))) / v324;
        let v329 = @detail(m, v316, 0.5882353, 0.0, v336, v343);
        let v345 = ((v267 * 0.65) + 0.35) * v314;
        let v353 = v329.y - 0.5;
        v69 = v69 * clamp(((((((v329.y - @detail(m, (v316 + vec2f(0.011, 0.02)), 0.5882353, 0.0, v336, v343).y) * 0.8) + (v353 * 0.24)) * v345) + (((@noise(m, v14, 3.225806, 0.0, v21, v24).z - @noise(m, (v14 + vec2f(0.004, 0.006)), 3.225806, 0.0, v21, v24).z) * ((smoothstep(0.4, 0.62, v245.z) * 0.5) + 0.12)) * v314)) + 1.0), 0.55, 1.5);
        v69 = v69 * @tint(vec3f(0.58, 0.48, 0.54), ((v329.x * v345) * 0.55));
        v204 = v204 + ((vec2f((sin((v329.y * 17.0)) * 0.5), v353) * 0.5) * v345);
      }
    }
    let v394 = p.dist < 420.0;
    let v395 = v9.y < 0.6;
    let v396 = v394 && v395;
    if (v396) {
      let v397 = (((((v73.w - 0.5) * 4.0) - v67) - 0.4) - (v107 * 0.4)) + ((ws_tex(m, $noise, vec2f((v8 * 0.09090909), (v53 * 0.0212766)), vec2f((v19 * 0.09090909), (p.ddx_pos.y * 0.0212766)), vec2f((v22 * 0.09090909), (p.ddy_pos.y * 0.0212766))).y - 0.5) * 0.5);
      let v422 = (smoothstep(0.47, 0.53, ws_tex(m, $noise, vec2f((v8 * 0.03030303), (v53 * 0.05263158)), vec2f((v19 * 0.03030303), (p.ddx_pos.y * 0.05263158)), vec2f((v22 * 0.03030303), (p.ddy_pos.y * 0.05263158))).y) * @fall(0.35, 0.6, v9.y)) * @fall(170.0, 420.0, p.dist);
      v69 = v69 * @tint(vec3f(1.9, 2.2, 1.25), ((smoothstep(-0.02, 0.03, v397) * @fall(0.13, 0.22, v397)) * v422));
      v69 = v69 * @tint(vec3f(0.52, 0.42, 0.62), (((smoothstep(-0.5, -0.06, v397) * @fall(-0.03, 0.01, v397)) * v422) * ((smoothstep(0.3, 0.7, ws_tex(m, $noise, vec2f((v8 * 0.05263158), ((v53 * 0.04347826) + 0.37)), vec2f((v19 * 0.05263158), (p.ddx_pos.y * 0.04347826)), vec2f((v22 * 0.05263158), (p.ddy_pos.y * 0.04347826))).x) * 0.85) + 0.15)));
    }
    let v460 = smoothstep(0.05, 0.3, p.extra.z);
    v69 = v69 * (1.0 - ((smoothstep(0.58, 0.72, ws_tex(m, $noise, vec2f((v8 * 0.1111111), (wp.y * 0.004761905)), vec2f((v19 * 0.1111111), (p.ddx_pos.y * 0.004761905)), vec2f((v22 * 0.1111111), (p.ddy_pos.y * 0.004761905))).y) * 0.14) * (v460 * @fall(0.3, 0.6, v9.y))));
    let v479 = @fall(0.8, 0.97, v39);
    let v472 = (((smoothstep(0.0, 0.18, v28) * @fall(0.6, 0.76, v28)) * v460) * @fall(60.0, 150.0, p.dist)) * v479;
    let v481 = v472 > 0.004;
    if (v481) {
      let v482 = (p.dist * 0.0014) + 0.012;
      let v485 = ws_tex(m, $detail, (vec2f((v8 * 0.1639344), (wp.y * 0.212766)) + 0.61), vec2f((v19 * 0.1639344), (p.ddx_pos.y * 0.212766)), vec2f((v22 * 0.1639344), (p.ddy_pos.y * 0.212766)));
      let v497 = wp.y + ((ws_tex(m, $noise, vec2f((v8 * 0.01030928), (wp.y * 0.007633588)), vec2f((v19 * 0.01030928), (p.ddx_pos.y * 0.007633588)), vec2f((v22 * 0.01030928), (p.ddy_pos.y * 0.007633588))).y - 0.5) * 0.9);
      let v516 = floor((v497 * 0.2604167)) * 12.9898;
      let v522 = v485.y - 0.5;
      let v514 = floor((((v8 * 0.08695652) + (@die(((v516 + 391.165) + 1169.289)) * 6.0)) + (v522 * 0.06)));
      let v527 = v514 * 78.233;
      let v526 = @die(((v516 + v527) + 1207.008));
      let v532 = v526 < 0.68;
      let v534 = v526 < 0.3;
      let v531 = select(select(1.28, 0.96, v532), 0.48, v534);
      let v536 = ((v497 / v531) + (sin(((v497 * 2.7) + v514)) * 0.13)) + (v522 * 0.07);
      let v545 = floor(v536);
      let v547 = fract(v536);
      let v553 = v545 * 12.9898;
      let v549 = (((v8 / ((v531 * 1.5) + 0.9)) + (@die(((v553 + v527) + 792.099)) * 9.0)) + (((v547 - 0.5) * (@die(((v553 + 234.699) + 829.818)) - 0.5)) * 0.5)) + (v522 * 0.03);
      let v569 = floor(v549);
      let v571 = fract(v549);
      let v575 = v545 * 78.233;
      let v576 = (v569 * 12.9898) + v575;
      let v579 = (@die((v576 + 905.256)) * 0.4) + 0.3;
      let v584 = step(0.4, @die((v576 + 867.537)));
      let v586 = @die((((((v569 * 2.0) + (step(v579, v571) * v584)) * 12.9898) + v575) + 942.975));
      let v595 = 0.5 + (v586 * 0.36);
      let v598 = smoothstep((v595 - v482), (v595 + v482), v547);
      let v606 = ((smoothstep(0.3, 0.52, ws_tex(m, $noise, (vec2f((v8 * 0.03703704), (wp.y * 0.03225806)) + 0.4), vec2f((v19 * 0.03703704), (p.ddx_pos.y * 0.03225806)), vec2f((v22 * 0.03703704), (p.ddy_pos.y * 0.03225806))).y) * 0.45) + 0.55) * v472;
      let v623 = v586 - 0.5;
      var v622 = vec3f(((v623 * 0.42) + 1.0));
      v622 = v622 * ((v522 * 0.24) + 1.0);
      v622 = v622 * mix(vec3f(0.9, 0.87, 0.92), vec3f(1.24, 1.26, 1.2), v598);
      v622 = v622 * @tint(vec3f(0.42, 0.32, 0.42), (@fall(0.0, ((v586 * 0.16) + 0.09), v547) * 0.85));
      v622 = v622 * @tint(vec3f(0.48, 0.36, 0.44), ((@fall((v482 * 0.6), ((v482 * 1.6) + 0.02), (min(min(v571, (1.0 - v571)), mix(1.0, abs((v571 - v579)), v584)) * 1.7)) * ((v598 * -0.5) + 1.0)) * 0.85));
      v622 = v622 * (((((fract((((v547 * (v531 * 3.2)) + (v586 * 0.8)) + (v485.y * 0.3))) - 0.5) * 0.3) * step(0.9, v531)) * @fall(20.0, 45.0, p.dist)) + 1.0);
      v622 = v622 * @tint(vec3f(0.72, 0.62, 0.68), ((v485.x * @fall(9.0, 26.0, p.dist)) * 0.6));
      let v673 = @tint(v622, v606);
      v69 = v69 * v673;
      v2 = vec2f(((v623 * 0.7) + (v522 * 0.3)), (mix(-0.34, 0.42, v598) + ((v485.z - 0.5) * 0.3))) * v606;
    }
    let v684 = 1.0 - v39;
    let v685 = v204 * v684;
    v2 = v2 + v685;
  }
  var v687 = v69;
  var v690 = 0.0;
  let v691 = select(0.0, 1.0, v51) > 0.5;
  if (v691) {
    var v692 = mix(vec3f(0.2673581, 0.1390225, 0.1165758), vec3f(0.4995053, 0.183549, 0.07382777), smoothstep(40.0, 105.0, wp.y));
    v692 = mix(v692, vec3f(0.4995053, 0.1701384, 0.07805659), smoothstep(170.0, 235.0, wp.y));
    v692 = mix(v692, vec3f(0.4205079, 0.2309981, 0.1332085), smoothstep(290.0, 350.0, wp.y));
    let v780 = v692 * vec3f(0.84, 0.62, 0.5);
    v692 = mix(v692, v780, ((smoothstep(0.42, 0.66, @noise(m, wp.xz, 0.008333333, 0.37, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.45) * @fall(2500.0, 8000.0, p.dist)));
    let v787 = v692 * vec3f(1.14, 1.1, 1.02);
    v692 = mix(v692, v787, (@fall(0.3, 0.55, @noise(m, wp.xz, 0.003225806, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.55));
    v692 = v692 * vec3f(0.776, 0.752, 0.776);
    v692 = v692 * (((mix(0.5, v6, @fall(900.0, 3000.0, p.dist)) * 0.16) + (mix(0.5, v26, @fall(90.0, 360.0, p.dist)) * 0.14)) + 0.86);
    v692 = v692 * @tint(vec3f(0.72, 0.62, 0.58), (((smoothstep(0.42, 0.68, @noise(m, wp.xz, 0.02702703, 0.71, p.ddx_pos.xz, p.ddy_pos.xz).y) * 0.6) * @fall(800.0, 2600.0, p.dist)) + ((smoothstep(0.46, 0.64, @noise(m, wp.xz, 0.08, 0.23, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.4) * @fall(280.0, 900.0, p.dist))));
    v692 = v692 * ((mix(0.5, @detail(m, wp.xz, 0.02631579, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y, @fall(700.0, 2400.0, p.dist)) * 0.12) + 0.94);
    let v821 = mix(v692, v69, 0.85);
    v692 = mix(v692, v821, @fall(0.78, 0.97, v28));
    v687 = mix(v69, v692, v39);
    let v829 = (1.0 - abs(((vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x).z * 255.0) - 1.0))) + ((v26 - 0.5) * 0.5);
    let v839 = v829 > 0.07;
    if (v839) {
      let v851 = v39 * ((smoothstep(0.7, 0.95, v28) * 0.7) + 0.3);
      v687 = mix(v687, (vec3f(0.4423229, 0.2195197, 0.1061561) * ((v26 * 0.26) + 0.86)), (smoothstep(0.32, 0.68, (v829 + ((@noise(m, wp.xz, 0.1111111, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.5))) * v851));
    }
    let v854 = wp.y < 10.8;
    if (v854) {
      let v862 = @fall(8.5, 10.8, wp.y) * v39;
      v687 = mix(v687, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v26 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), v862);
    }
    let v864 = mix(v28, ng.y, 0.65);
    let v877 = smoothstep(0.02, 0.2, v39);
    v690 = (max((smoothstep(0.36, 0.5, v864) * @fall(0.84, 0.93, v864)), (((smoothstep(0.36, 0.5, v28) * @fall(0.85, 0.94, v28)) * smoothstep(0.55, 0.7, ng.y)) * 0.9)) * v877) * smoothstep(0.05, 0.3, p.extra.z);
  }
  if (v691) {
    let v882 = ng.y > 0.55;
    if (v882) {
      let v892 = p.dist < 170.0;
      if (v892) {
        let v893 = @detail(m, wp.xz, 0.1428571, 0.13, p.ddx_pos.xz, p.ddy_pos.xz);
        let v905 = ((((((v893.y - 0.5) * 0.1) + ((@detail(m, wp.xz, 0.04347826, 0.57, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.1)) - (v893.x * 0.035)) * 2.4) * @fall(50.0, 170.0, p.dist)) * v39;
        v687 = v687 * ((v905 * smoothstep(0.55, 0.8, ng.y)) + 1.0);
      }
      let v933 = p.dist < 11.0;
      let v934 = v28 > 0.6;
      let v935 = v933 && v934;
      if (v935) {
        let v938 = @fall(6.0, 11.0, p.dist) * v39;
        let v936 = v938 * smoothstep(0.55, 0.8, ng.y);
        let v944 = 1.0 - v690;
        let v941 = (smoothstep(0.35, 0.6, @noise(m, wp.xz, 0.05882353, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).x) * smoothstep(0.8, 0.93, v28)) * v944;
        v687 = v687 * ((((dot(@noise(m, wp.xz, 1.052632, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).yz, vec2f(0.4, 0.6)) - dot(@noise(m, (wp.xz + vec2f(-0.01394521, 0.00784418)), 1.052632, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).yz, vec2f(0.4, 0.6))) * ((v941 * 1.1) + 0.45)) * v936) + 1.0);
        let v958 = v941 > 0.02;
        if (v958) {
          let v959 = @stone(m, wp.xz, vec2f(-0.8715755, 0.4902612), 0.12, 0.8775826, 0.4794255, 71.0, (v941 * 0.6));
          v687 = v687 * (((v959.d * v936) * -0.42) + 1.0);
          let v968 = v687 * mix(vec3f(0.72, 0.68, 0.74), vec3f(1.26, 1.24, 1.2), v959.b);
          v687 = mix(v687, (v968 * ((dot(v959.c, vec2f(-0.8715755, 0.4902612)) * 0.9) + 1.0)), (v959.a * v936));
        }
      }
    }
  }
  let v985 = wp.y < 10.8;
  if (v985) {
    let v993 = 1.0 - v39;
    v687 = mix(v687, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v26 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), (@fall(8.5, 10.8, wp.y) * v993));
  }
  let v998 = v39 * 0.85;
  var v997 = normalize(mix(ng, v9.xyz, v998));
  let v1001 = abs(v2.x);
  let v1002 = abs(v2.y);
  let v1004 = (v1001 + v1002) > 0.002;
  if (v1004) {
    let v1005 = v997.x * -1.0;
    let v1006 = vec3f(v997.z, 0.0, v1005);
    let v1008 = normalize((v1006 + vec3f(0.0001, 0.0, 0.0)));
    let v1009 = v1008 * v2.x;
    let v1010 = v997 + v1009;
    let v1011 = cross(v997, v1008);
    let v1012 = v1011 * v2.y;
    v997 = normalize((v1010 + v1012));
  }
  let v1016 = v997;
  var v1017 = vec3f(0.0);
  let v1021 = (v1016.y * 0.5) + 0.5;
  var v1019 = mix(vec3f(0.7, 0.31, 0.23), vec3f(0.62, 0.41, 0.54), ((v1021 * v1021) * ((v1021 * -2.0) + 3.0)));
  var v1027 = 0.0;
  var v1030 = vec3f(1.0);
  let v1032 = normalize(v9.xyz);
  let v1034 = length((wp - eye));
  let v1036 = smoothstep(45.0, 170.0, v1034) * 0.4;
  let v1038 = normalize(mix(v1016, v1032, v1036));
  let v1031 = dot(v1038, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v1041 = dot(v1016, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v1049 = @fall(0.5, 0.85, v1016.y);
  v1017 = ((vec3f(5.3, 3.1, 1.28) * v9.w) * mix(clamp((max(v1041, 0.0) / max(dot(v1032, vec3f(-0.9800037, 0.1960007, -0.03430013)), 0.12)), 0.0, 2.0), 1.0, v1036)) * v1049;
  v1027 = smoothstep(-0.15, 0.8, v1031);
  v1019 = v1019 * @tint(vec3f(0.48, 0.56, 0.78), (v1049 * @fall(-0.35, 0.25, v1031)));
  let v1058 = @fall(80.0, 150.0, wp.y);
  v1030 = @tint(vec3f(0.22, 0.62, 1.6), ((v1049 * @fall(-0.2, 0.45, v1031)) * v1058));
  v1019 = v1019 * v1030;
  let v1065 = normalize(mix(v1016, v1032, (v1036 * 0.6)));
  let v1074 = vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x);
  let v1075 = v1074.w - 0.5;
  let v1062 = max(dot(v1065, vec3f(0.9, 0.12, 0.42)), (dot(v1065, vec3f(0.42, -0.1, 0.9)) * @fall(40.0, 60.0, length((wp.xz - vec2f(256.0, 186.0)))))) + (v1075 * 0.3);
  v1017 = v1017 + ((mix((vec3f(1.7, 1.25, 1.15) * smoothstep(0.44, 0.72, v1062)), vec3f(3.3, 2.3, 1.35), smoothstep(0.72, 0.98, v1062)) * ((v1075 * 1.1) + 1.0)) * ((v1049 * v1058) * smoothstep(0.0, 0.12, p.extra.z)));
  v1019 = v1019 * (((dot(v1038, vec3f(-0.2, 0.25, -0.95)) * v1049) * 0.6) + 1.0);
  let v1098 = (dot(v1016, vec3f(-0.8197172, 0.3397925, 0.4610909)) * 0.5) + 0.5;
  var v1095 = mix(vec3f(0.34, 0.2, 0.36), vec3f(1.5, 0.76, 0.52), (v1098 * v1098));
  v1095 = mix(vec3f(0.24, 0.17, 0.38), vec3f(2.4, 1.36, 0.74), v1027);
  let v1102 = smoothstep(0.0, 0.1, p.extra.z);
  let v1103 = 1.0 - p.extra.z;
  let v1107 = (((v1102 * v1103) * v1103) * 5.5) * v1030;
  v1095 = v1095 * v1107;
  let v1112 = (dot(v1016, vec3f(0.62, -0.45, 0.64)) * 0.5) + 0.5;
  let v1120 = v1019 * (p.extra.z + ((v1102 * 0.5) * v1103));
  v1017 = v1017 + (((v1120 + vec3f(0.01, 0.009, 0.016)) + (mix(vec3f(0.05, 0.03, 0.13), vec3f(0.12, 0.095, 0.21), (v1112 * v1112)) * (1.0 - v1102))) * 1.8);
  v1017 = v1017 + v1095;
  let v1126 = vec3f(0.03637973, 0.01774621, 0.012866) * v1030;
  v1017 = v1017 + v1126;
  var v1128 = vec3f(0.0);
  let v1129 = max(dot(v1016, vec3f(-0.8443419, 0.2480254, 0.4749423)), 0.0) * smoothstep(0.0, 0.03, p.extra.z);
  let v1134 = v1129 > 0.0;
  if (v1134) {
    let v1153 = (wp.xz + (vec2f(-3.404255, 1.914894) * (700.0 - wp.y))) * 0.003846154;
    v1128 = (((((((vec3f(0.6, 0.7, 1.1) * mix(1.0, 0.45, smoothstep(0.5, 0.85, p.extra.z))) * (1.0 - p.sun)) * p.extra.w) + p.sun) * @tint(vec3f(0.22, 0.6, 1.5), ((@fall(0.15, 0.65, v1041) * @fall(0.35, 0.7, v1016.y)) * v1058))) * vec3f(4.6895, 3.1295, 1.992)) * v1129) * (1.0 - (mix(0.22, smoothstep(0.52, 0.68, ws_tex(m, $cloud, ((vec2f(dot(v1153, vec2f(-0.8715755, 0.4902612)), dot(v1153, vec2f(-0.4902612, -0.8715755))) * vec2f(0.42, 0.6)) + vec2f((p.time * 0.006), 0.31)), vec2f(0.0), vec2f(0.0)).x), @fall(150.0, 240.0, v1034)) * 0.5));
  }
  let v1168 = v687.xyz;
  let v1169 = v1017 * v1074.x;
  let v1171 = (v1169 + p.col.rgb) + v1128;
  return v1168 * v1171;
}` },
  flat: { textures: ["cloud","detail","noise","roadHeight","roadMiddle","roads","strata"], code: `fn @noise(m: MaterialRow, q: vec2f, s: f32, o: f32, x: vec2f, y: vec2f) -> vec4f { return ws_tex(m, $noise, q * s + o, x * s, y * s); }
fn @fall(a: f32, b: f32, x: f32) -> f32 { return 1.0 - smoothstep(a, b, x); }
fn @tint(c: vec3f, k: f32) -> vec3f { return (c - 1.0) * k + 1.0; }
fn @detail(m: MaterialRow, q: vec2f, s: f32, o: f32, x: vec2f, y: vec2f) -> vec4f { return ws_tex(m, $detail, q * s + o, x * s, y * s); }
fn @die(x: f32) -> f32 { return fract(sin(x) * 43758.5453); }
struct @stone_out { a: f32, b: f32, c: vec2f, d: f32 }
fn @stone(m: MaterialRow, a0: vec2f, a1: vec2f, a2: f32, a3: f32, a4: f32, a5: f32, a6: f32) -> @stone_out {
  let v0 = vec2f(((a0.x * a3) - (a0.y * a4)), ((a0.x * a4) + (a0.y * a3))) / a2;
  let v9 = floor(v0.y);
  let v11 = v0.x + @die(((v9 * 12.9898) + ((a5 + 5.0) * 37.719)));
  let v18 = floor(v11);
  let v23 = (v18 * 12.9898) + (v9 * 78.233);
  let v20 = @die((v23 + (a5 * 37.719)));
  let v27 = @die((v23 + ((a5 + 1.0) * 37.719)));
  let v32 = @die((v23 + ((a5 + 2.0) * 37.719)));
  let v37 = (v20 * 0.24) + 0.2;
  let v40 = (vec2f((v11 - v18), (v0.y - v9)) - 0.5) - ((vec2f(v27, v32) - 0.5) * (0.96 - (v37 * 2.0)));
  let v52 = v27 * 6.283;
  let v51 = cos(v52);
  let v54 = sin(v52);
  let v56 = vec2f(((v40.x * v51) + (v40.y * v54)), ((v40.y * v51) - (v40.x * v54)));
  let v73 = v40 + (vec2f(((a1.x * a3) - (a1.y * a4)), ((a1.x * a4) + (a1.y * a3))) * 0.11);
  let v64 = vec2f(((v73.x * v51) + (v73.y * v54)), ((v73.y * v51) - (v73.x * v54)));
  var v81 = vec3f(-9.0, 0.0, 0.0);
  var v82 = -9.0;
  let v85 = v20 * 5.0;
  let v83 = v37 * ((fract(((v32 * 3.7) + v85)) * 0.42) + 0.58);
  let v91 = dot(v56, vec2f(0.9800666, 0.1986693)) / v83;
  let v95 = v91 > -9.0;
  v81 = select(vec3f(-9.0, 0.0, 0.0), vec3f(v91, 0.9800666, 0.1986693), v95);
  v82 = max(-9.0, (dot(v64, vec2f(0.9800666, 0.1986693)) / v83));
  let v100 = v37 * ((fract(((v32 * 6.0) + v85)) * 0.42) + 0.58);
  let v107 = dot(v56, vec2f(0.5763019, 0.8172369)) / v100;
  let v111 = v107 > v81.x;
  v81 = select(v81, vec3f(v107, 0.5763019, 0.8172369), v111);
  v82 = max(v82, (dot(v64, vec2f(0.5763019, 0.8172369)) / v100));
  let v116 = v37 * ((fract(((v32 * 8.3) + v85)) * 0.42) + 0.58);
  let v123 = dot(v56, vec2f(-0.8636185, 0.5041459)) / v116;
  let v127 = v123 > v81.x;
  v81 = select(v81, vec3f(v123, -0.8636185, 0.5041459), v127);
  v82 = max(v82, (dot(v64, vec2f(-0.8636185, 0.5041459)) / v116));
  let v132 = v37 * ((fract(((v32 * 10.6) + v85)) * 0.42) + 0.58);
  let v139 = dot(v56, vec2f(-0.5585104, -0.8294975)) / v132;
  let v143 = v139 > v81.x;
  v81 = select(v81, vec3f(v139, -0.5585104, -0.8294975), v143);
  v82 = max(v82, (dot(v64, vec2f(-0.5585104, -0.8294975)) / v132));
  let v148 = v37 * ((fract(((v32 * 12.9) + v85)) * 0.42) + 0.58);
  let v155 = dot(v56, vec2f(0.06396732, -0.997952)) / v148;
  let v159 = v155 > v81.x;
  v81 = select(v81, vec3f(v155, 0.06396732, -0.997952), v159);
  v82 = max(v82, (dot(v64, vec2f(0.06396732, -0.997952)) / v148));
  let v164 = step(fract((v20 * 7.3)), a6);
  let v169 = @fall(0.96, 1.03, v81.x);
  let v168 = v164 * v169;
  let v171 = (fract(((v32 * 5.3) + v27)) * 0.56) + 0.3;
  let v177 = smoothstep((v171 - 0.03), (v171 + 0.03), v81.x);
  let v185 = v81.y * v51;
  let v186 = v81.z * v54;
  let v188 = v81.y * v54;
  let v189 = v81.z * v51;
  let v181 = mix(((vec2f(v20, v32) - 0.5) * 0.6), (vec2f((v185 - v186), (v188 + v189)) * ((v171 * 0.55) + 0.25)), v177);
  let v203 = @fall(0.85, 1.15, v82);
  return @stone_out(v168, v27, vec2f(((v181.x * a3) + (v181.y * a4)), ((v181.y * a3) - (v181.x * a4))), ((v164 * v203) * (1.0 - v168)));
}
struct @dice_out { a: f32 }
fn @dice(m: MaterialRow, a0: vec2f, a1: f32) -> @dice_out {
  let v0 = fract((vec3f(a0.x, a0.y, (a1 + 930.0)) * vec3f(0.1031, 0.103, 0.0973)));
  let v5 = v0 + dot(v0, (v0.yzx + 33.33));
  return @dice_out(fract(((v5.x + v5.y) * v5.z)));
}
struct @stalk_out { a: f32 }
fn @stalk(m: MaterialRow, a0: vec2f, a1: vec2f, a2: f32, a3: f32, a4: f32) -> @stalk_out {
  let v2 = @dice(m, a0, (a4 + 5.0)).a;
  let v3 = (a2 + ((a4 - 2.5) * 0.21)) + ((v2 - 0.5) * 0.78);
  let v14 = a1 - ((vec2f(@dice(m, a0, (a4 + 11.0)).a, @dice(m, a0, (a4 + 17.0)).a) - 0.5) * 0.095);
  let v20 = cos(v3);
  let v22 = sin(v3);
  let v28 = (v2 * 0.043) + 0.032;
  return @stalk_out(((@fall(a3, (a3 * 2.1), abs(((v14.y * v20) - (v14.x * v22)))) * @fall((v28 * 0.72), v28, abs(((v14.x * v20) + (v14.y * v22))))) * ((v2 * 0.35) + 0.65)));
}
fn @look(p: PixelIn, m: MaterialRow, wp: vec3f, eye: vec3f, sn: vec3f, ng: vec3f) -> vec3f {
  var v39 = 0.0;
  let v6 = @noise(m, wp.xz, 0.02173913, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y;
  let v9 = vec4f(sn.x, sn.y, sn.z, p.extra.y);
  let v12 = abs(v9.x) > abs(v9.z);
  let v8 = select(wp.x, wp.z, v12);
  let v15 = vec2f(v8, wp.y);
  let v16 = ng.y > 0.6;
  let v14 = select(v15, wp.xz, v16);
  let v19 = select(p.ddx_pos.x, p.ddx_pos.z, v12);
  let v20 = vec2f(v19, p.ddx_pos.y);
  let v21 = select(v20, p.ddx_pos.xz, v16);
  let v22 = select(p.ddy_pos.x, p.ddy_pos.z, v12);
  let v23 = vec2f(v22, p.ddy_pos.y);
  let v24 = select(v23, p.ddy_pos.xz, v16);
  let v18 = @noise(m, v14, 0.2, 0.31, v21, v24).z;
  let v26 = @noise(m, v14, 0.3030303, 0.17, v21, v24).z;
  let v28 = mix(ng.y, v9.y, 0.85);
  var v30 = v18;
  var v31 = v26;
  let v32 = ng.y < 0.75;
  if (v32) {
    let v33 = @noise(m, v15, 0.3030303, 0.17, v20, v23);
    let v35 = smoothstep(0.4, 0.75, ng.y);
    v30 = mix(v33.y, @noise(m, wp.xz, 0.2, 0.31, p.ddx_pos.xz, p.ddy_pos.xz).z, v35);
    v31 = mix(v33.z, @noise(m, wp.xz, 0.3030303, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).z, v35);
  }
  let v40 = v30 - 0.5;
  let v43 = v31 - 0.5;
  let v46 = v6 - 0.5;
  v39 = smoothstep(0.5, 0.9, (((v28 + (v40 * 0.16)) + (v43 * 0.3)) + (v46 * 0.24)));
  let v51 = v39 > 0.001;
  var v69 = vec3f(0.0);
  let v70 = v39 < 0.999;
  let v71 = v28 < 0.97;
  let v72 = v70 || v71;
  if (v72) {
    let v64 = (sin(((wp.x * 0.042) + (wp.z * 0.024))) * 1.9) + (sin(((wp.z * 0.055) - (wp.x * 0.028))) * 1.15);
    let v53 = (wp.y - v64) + ((v18 - 0.5) * 0.5);
    v69 = ws_tex(m, $strata, vec2f(0.5, (v53 * 0.001953125)), vec2f(0.0, (p.ddx_pos.y * 0.001953125)), vec2f(0.0, (p.ddy_pos.y * 0.001953125))).xyz;
    let v83 = wp.x + wp.z;
    let v88 = p.ddx_pos.x + p.ddx_pos.z;
    let v92 = p.ddy_pos.x + p.ddy_pos.z;
    let v98 = vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x);
    let v101 = smoothstep(0.36, 0.66, ws_tex(m, $noise, vec2f((v8 * 0.01351351), ((v64 * 0.2) + (v83 * 0.001639344))), vec2f((v19 * 0.01351351), (v88 * 0.001639344)), vec2f((v22 * 0.01351351), (v92 * 0.001639344))).y) * ((v98.w * 0.5) + 0.75);
    let v102 = v101 * 4.6;
    let v103 = v102 * 0.5;
    let v107 = v98.w - 0.5;
    let v108 = v107 * 2.6;
    v69 = mix(v69, vec3f(0.4534565, 0.2427964, 0.1390225), ((@fall((v103 - 0.5), (v103 + 0.12), abs(((v53 - 286.8) + v108))) * smoothstep(0.35, 1.3, v102)) * 0.72));
    let v116 = v101 * 3.6;
    let v117 = v116 * 0.5;
    v69 = mix(v69, vec3f(0.4534565, 0.2427964, 0.1390225), ((@fall((v117 - 0.5), (v117 + 0.12), abs(((v53 - 110.5) + v108))) * smoothstep(0.35, 1.3, v116)) * 0.72));
    let v132 = min(length((wp.xz - vec2f(92.40122, 414.6194))), length((wp.xz - vec2f(448.9734, 190.9671))));
    v69 = mix(v69, vec3f(0.6387795, 0.3111805, 0.1061561), (((@fall(18.0, 46.0, v132) * smoothstep(14.5, 17.5, v132)) * @fall(0.8, 1.15, abs(((wp.y - 35.0) + (v107 * 2.4))))) * 0.45));
    let v161 = fract(((((v53 + (sin((v8 * 0.04347826)) * 1.3)) + ((ws_tex(m, $noise, vec2f((v8 * 0.004761905), 0.43), vec2f((v19 * 0.004761905), 0.0), vec2f((v22 * 0.004761905), 0.0)).y - 0.5) * 9.0)) + (v107 * 1.1)) * 0.0212766));
    let v172 = (smoothstep(0.0, 1.0, @loud(m, wp, sn, p.dist)) * 0.75) + 0.25;
    v69 = mix(v69, mix(vec3f(0.2348953, 0.08241421, 0.09151835), vec3f(0.5234432, 0.183549, 0.04455263), (smoothstep(0.36, 0.366, v161) * @fall(0.43, 0.436, v161))), ((((smoothstep(0.3, 0.306, v161) * @fall(0.5, 0.506, v161)) * 0.62) * v172) * (((smoothstep(0.45, 0.75, (v9.x * -1.0)) * @fall(60.0, 110.0, wp.y)) * -0.9) + 1.0)));
    v69 = v69 * @tint(mix(vec3f(1.14, 1.12, 0.84), vec3f(0.84, 0.74, 1.12), smoothstep(0.2, 0.8, v98.w)), (v172 * 0.75));
    v69 = v69 * ((v107 * 0.405) + 1.0);
    v69 = v69 * (1.0 - (smoothstep(0.56, 0.78, ws_tex(m, $noise, (vec2f(v83, wp.y) * vec2f(0.04347826, 0.01111111)), (vec2f(v88, p.ddx_pos.y) * vec2f(0.04347826, 0.01111111)), (vec2f(v92, p.ddy_pos.y) * vec2f(0.04347826, 0.01111111))).y) * 0.22));
    v69 = v69 * ((v18 * 0.28) + 0.86);
    let v205 = p.dist > 12.0;
    let v206 = p.dist < 240.0;
    let v207 = v205 && v206;
    if (v207) {
      v69 = v69 * (1.0 + ((((sin(((v53 * 5.5) + (ws_tex(m, $noise, vec2f(0.71, (v53 * 0.29)), vec2f(0.0, (p.ddx_pos.y * 0.29)), vec2f(0.0, (p.ddy_pos.y * 0.29))).z * 9.0))) * 0.132) * smoothstep(0.42, 0.66, ws_tex(m, $noise, vec2f(0.37, (v53 * 0.071)), vec2f(0.0, (p.ddx_pos.y * 0.071)), vec2f(0.0, (p.ddy_pos.y * 0.071))).y)) * @fall(70.0, 240.0, p.dist)) * smoothstep(12.0, 45.0, p.dist)));
    }
  }
  var v273 = v69;
  var v274 = 0.0;
  var v276 = 0.0;
  let v277 = select(0.0, 1.0, v51) > 0.5;
  if (v277) {
    var v278 = mix(vec3f(0.2673581, 0.1390225, 0.1165758), vec3f(0.4995053, 0.183549, 0.07382777), smoothstep(40.0, 105.0, wp.y));
    v278 = mix(v278, vec3f(0.4995053, 0.1701384, 0.07805659), smoothstep(170.0, 235.0, wp.y));
    v278 = mix(v278, vec3f(0.4205079, 0.2309981, 0.1332085), smoothstep(290.0, 350.0, wp.y));
    let v366 = v278 * vec3f(0.84, 0.62, 0.5);
    v278 = mix(v278, v366, ((smoothstep(0.42, 0.66, @noise(m, wp.xz, 0.008333333, 0.37, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.45) * @fall(2500.0, 8000.0, p.dist)));
    let v373 = v278 * vec3f(1.14, 1.1, 1.02);
    v278 = mix(v278, v373, (@fall(0.3, 0.55, @noise(m, wp.xz, 0.003225806, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.55));
    v278 = v278 * vec3f(0.776, 0.752, 0.776);
    v278 = v278 * (((mix(0.5, v6, @fall(900.0, 3000.0, p.dist)) * 0.16) + (mix(0.5, v26, @fall(90.0, 360.0, p.dist)) * 0.14)) + 0.86);
    v278 = v278 * @tint(vec3f(0.72, 0.62, 0.58), (((smoothstep(0.42, 0.68, @noise(m, wp.xz, 0.02702703, 0.71, p.ddx_pos.xz, p.ddy_pos.xz).y) * 0.6) * @fall(800.0, 2600.0, p.dist)) + ((smoothstep(0.46, 0.64, @noise(m, wp.xz, 0.08, 0.23, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.4) * @fall(280.0, 900.0, p.dist))));
    v278 = v278 * ((mix(0.5, @detail(m, wp.xz, 0.02631579, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y, @fall(700.0, 2400.0, p.dist)) * 0.12) + 0.94);
    let v407 = mix(v278, v69, 0.85);
    v278 = mix(v278, v407, @fall(0.78, 0.97, v28));
    v273 = mix(v69, v278, v39);
    let v411 = wp.xz * 0.002;
    let v412 = p.ddx_pos.xz * 0.002;
    let v413 = p.ddy_pos.xz * 0.002;
    let v414 = vec4f(ws_tex(m, $roads, v411, v412, v413).r, ws_tex(m, $roadHeight, v411, v412, v413).r, ws_tex(m, $roadMiddle, v411, v412, v413).r, 1.0);
    let v420 = (v414.x * step(abs((wp.y - (v414.y * 512.0))), 8.0)) * v39;
    let v428 = v420 * (((step(0.0, wp.x) * step(wp.x, 500.0)) * step(0.0, wp.z)) * step(wp.z, 500.0));
    let v431 = v26 - 0.5;
    v274 = smoothstep(0.08, 0.8, ((v428 + (v46 * 0.5)) + (v431 * 0.2))) * step(0.01, v428);
    var v437 = 0.0;
    var v438 = 0.0;
    var v439 = vec2f(0.0);
    let v440 = v274 > 0.001;
    if (v440) {
      let v441 = @noise(m, wp.xz, 0.5263158, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y;
      let v446 = v274 * 0.72;
      v273 = mix(v273, (vec3f(0.5234432, 0.2758328, 0.1572807) * ((v441 * 0.34) + 0.8)), v446);
      let v454 = wp.xz - vec2f(228.0, 88.0);
      let v460 = exp(((v454.y * v454.y) * -0.01111111)) * step(abs(v454.x), 14.0);
      v438 = (((v414.z - 0.5) * 12.0) + ((@noise(m, wp.xz, 0.03448276, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x - 0.5) * 0.5)) + (v460 * 2.5);
      let v464 = (wp.xz + vec2f(0.8, 0.0)) * 0.002;
      let v465 = vec4f(ws_tex(m, $roads, v464, v412, v413).r, ws_tex(m, $roadHeight, v464, v412, v413).r, ws_tex(m, $roadMiddle, v464, v412, v413).r, 1.0);
      let v467 = (wp.xz + vec2f(-0.8, 0.0)) * 0.002;
      let v468 = vec4f(ws_tex(m, $roads, v467, v412, v413).r, ws_tex(m, $roadHeight, v467, v412, v413).r, ws_tex(m, $roadMiddle, v467, v412, v413).r, 1.0);
      let v471 = (wp.xz + vec2f(0.0, 0.8)) * 0.002;
      let v472 = vec4f(ws_tex(m, $roads, v471, v412, v413).r, ws_tex(m, $roadHeight, v471, v412, v413).r, ws_tex(m, $roadMiddle, v471, v412, v413).r, 1.0);
      let v474 = (wp.xz + vec2f(0.0, -0.8)) * 0.002;
      let v475 = vec4f(ws_tex(m, $roads, v474, v412, v413).r, ws_tex(m, $roadHeight, v474, v412, v413).r, ws_tex(m, $roadMiddle, v474, v412, v413).r, 1.0);
      v439 = vec2f((v465.z - v468.z), (v472.z - v475.z));
      let v479 = v274 * step(0.03, v414.z);
      let v485 = length(v439);
      v437 = (v479 * step(0.03, min(min(v465.z, v468.z), min(v472.z, v475.z)))) * @fall(1.5, 2.4, (v485 * 7.5));
      let v489 = v437;
      let v490 = v489 > 0.001;
      if (v490) {
        let v491 = abs(v438);
        let v493 = abs((v491 - 0.74));
        let v497 = @noise(m, wp.xz, 0.5882353, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z * 0.3;
        let v507 = smoothstep(0.3, 0.62, (@noise(m, wp.xz, 0.1639344, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y + v497)) * (1.0 - (smoothstep(0.42, 0.6, ((@noise(m, wp.xz, 0.4347826, 0.71, p.ddx_pos.xz, p.ddy_pos.xz).x * 0.7) + (v441 * 0.3))) * 0.85));
        let v512 = v438 + ((@noise(m, wp.xz, 0.05882353, 0.4, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.9);
        v273 = v273 * ((1.0 - (v489 * ((max((@fall(0.04, 0.2, v493) * v507), (((@fall(0.04, 0.17, abs((abs((abs(v512) - 2.7)) - 0.74))) * smoothstep(0.36, 0.66, (@noise(m, wp.xz, 0.1369863, 0.31, p.ddx_pos.xz, p.ddy_pos.xz).y + v497))) * 0.8) * (1.0 - v460))) * 0.36) + ((@fall(0.15, 0.5, v491) * v441) * 0.1)))) + ((v489 * (@fall(0.06, 0.2, abs((v493 - 0.36))) * v507)) * 0.12));
      }
      let v542 = p.dist < 70.0;
      if (v542) {
        let v545 = @fall(0.37, 0.43, @detail(m, wp.xz, 0.2439024, 0.53, p.ddx_pos.xz, p.ddy_pos.xz).z) * v274;
        v273 = v273 * (1.0 - ((v545 * @fall(25.0, 70.0, p.dist)) * 0.3));
      }
    }
    let v554 = (1.0 - abs(((vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x).z * 255.0) - 1.0))) + (v431 * 0.5);
    let v563 = v554 > 0.07;
    if (v563) {
      let v575 = v39 * ((smoothstep(0.7, 0.95, v28) * 0.7) + 0.3);
      v273 = mix(v273, (vec3f(0.4423229, 0.2195197, 0.1061561) * ((v26 * 0.26) + 0.86)), (smoothstep(0.32, 0.68, (v554 + ((@noise(m, wp.xz, 0.1111111, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.5))) * v575));
    }
    let v578 = wp.y < 10.8;
    if (v578) {
      let v586 = @fall(8.5, 10.8, wp.y) * v39;
      v273 = mix(v273, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v26 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), v586);
    }
    let v595 = 1.0 - v274;
    let v599 = smoothstep(0.02, 0.2, v39);
    v276 = (max(@fall(0.84, 0.93, mix(v28, ng.y, 0.65)), (((@fall(0.85, 0.94, v28) * smoothstep(0.55, 0.7, ng.y)) * v595) * 0.9)) * v599) * smoothstep(0.05, 0.3, p.extra.z);
  }
  if (v277) {
    let v604 = ng.y > 0.55;
    if (v604) {
      let v605 = @fall(14.0, 60.0, p.dist);
      let v608 = v274 * 0.62;
      let v610 = smoothstep(0.35, 0.6, @noise(m, wp.xz, 0.05882353, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).x);
      var v615 = vec4f(0.0);
      let v616 = p.dist < 170.0;
      if (v616) {
        let v613 = @fall(50.0, 170.0, p.dist);
        let v617 = @detail(m, wp.xz, 0.1428571, 0.13, p.ddx_pos.xz, p.ddy_pos.xz);
        let v629 = ((((((v617.y - 0.5) * 0.1) + ((@detail(m, wp.xz, 0.04347826, 0.57, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.1)) - (v617.x * 0.035)) * 2.4) * v613) * v39;
        v273 = v273 * ((v629 * smoothstep(0.55, 0.8, ng.y)) + 1.0);
        let v635 = @detail(m, wp.xz, 0.04761905, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v639 = abs(v635);
        let v647 = abs((ws_tex(m, $detail, (((wp.xz * 0.04761905) + 0.63) + vec2f(-0.003486302, 0.001961045)), (p.ddx_pos.xz * 0.04761905), (p.ddy_pos.xz * 0.04761905)).z - 0.5));
        v615 = (vec4f(smoothstep(0.06, 0.12, v635), smoothstep(0.06, 0.12, (v635 * -1.0)), max((v639 - v647), 0.0), max((v647 - v639), 0.0)) * ((v610 * 0.85) + 0.15)) * v613;
      }
      let v657 = v28 > 0.8;
      let v658 = p.dist < 420.0;
      let v659 = v657 && v658;
      if (v659) {
        let v662 = @detail(m, wp.xz, 0.125, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v666 = abs(v662);
        let v673 = abs((ws_tex(m, $detail, ((wp.xz * 0.125) + vec2f(-0.004357878, 0.002451306)), (p.ddx_pos.xz * 0.125), (p.ddy_pos.xz * 0.125)).z - 0.5));
        let v682 = (vec4f(smoothstep(0.06, 0.12, v662), smoothstep(0.06, 0.12, (v662 * -1.0)), max((v666 - v673), 0.0), max((v673 - v666), 0.0)) * ((v610 * 0.75) + 0.25)) + v615;
        let v684 = @detail(m, wp.xz, 0.1960784, 0.27, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v688 = abs(v684);
        let v696 = abs((ws_tex(m, $detail, (((wp.xz * 0.1960784) + 0.27) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.1960784), (p.ddy_pos.xz * 0.1960784)).z - 0.5));
        var v660 = v682 + (vec4f(smoothstep(0.06, 0.12, v684), smoothstep(0.06, 0.12, (v684 * -1.0)), max((v688 - v696), 0.0), max((v696 - v688), 0.0)) * v610);
        let v704 = v605 * smoothstep(6.0, 11.0, p.dist);
        let v707 = v704 > 0.001;
        if (v707) {
          let v709 = @detail(m, wp.xz, 0.3703704, 0.41, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
          let v713 = abs(v709);
          let v721 = abs((ws_tex(m, $detail, (((wp.xz * 0.3703704) + 0.41) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.3703704), (p.ddy_pos.xz * 0.3703704)).z - 0.5));
          v660 = v660 + (vec4f(smoothstep(0.06, 0.12, v709), smoothstep(0.06, 0.12, (v709 * -1.0)), max((v713 - v721), 0.0), max((v721 - v713), 0.0)) * v704);
        }
        let v729 = v276 * 0.85;
        let v732 = ((1.0 - v608) * (1.0 - v729)) * v39;
        v660 = v660 * ((((v732 * smoothstep(0.8, 0.93, v28)) * smoothstep(0.55, 0.8, ng.y)) * 1.6) * @fall(252.0, 420.0, p.dist));
        let v741 = dot(v273, vec3f(0.3, 0.5, 0.2));
        let v745 = v273 * 1.22;
        let v746 = v274 * 0.75;
        let v748 = clamp(v660.x, 0.0, 1.0);
        v273 = mix(v273, mix(((vec3f(v741) * vec3f(1.12, 1.04, 0.96)) + 0.03), v745, v746), (v748 * 0.7));
        let v751 = clamp(v660.y, 0.0, 1.0);
        v273 = v273 * (1.0 - (v751 * 0.25));
        let v755 = clamp(v660.z, 0.0, 0.5);
        let v758 = clamp(v660.w, 0.0, 0.5);
        v273 = v273 * ((1.0 + (v755 * 0.9)) - (v758 * 0.9));
      }
      let v762 = p.dist < 11.0;
      if (v762) {
        let v765 = @fall(6.0, 11.0, p.dist) * v39;
        let v763 = v765 * smoothstep(0.55, 0.8, ng.y);
        let v769 = v274 * -0.45;
        let v774 = 1.0 - v276;
        let v768 = ((v610 * (v769 + 1.0)) * smoothstep(0.8, 0.93, v28)) * v774;
        v273 = v273 * ((((dot(@noise(m, wp.xz, 1.052632, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).yz, vec2f(0.4, 0.6)) - dot(@noise(m, (wp.xz + vec2f(-0.01394521, 0.00784418)), 1.052632, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).yz, vec2f(0.4, 0.6))) * ((v768 * 1.1) + 0.45)) * v763) + 1.0);
        let v788 = v768 > 0.02;
        if (v788) {
          let v789 = @stone(m, wp.xz, vec2f(-0.8715755, 0.4902612), 0.12, 0.8775826, 0.4794255, 71.0, (v768 * 0.6));
          v273 = v273 * (((v789.d * v763) * -0.42) + 1.0);
          let v798 = v273 * mix(vec3f(0.72, 0.68, 0.74), vec3f(1.26, 1.24, 1.2), v789.b);
          v273 = mix(v273, (v798 * ((dot(v789.c, vec2f(-0.8715755, 0.4902612)) * 0.9) + 1.0)), (v789.a * v763));
        }
      }
      let v804 = v605 > 0.001;
      let v805 = v28 > 0.82;
      let v806 = v804 && v805;
      if (v806) {
        let v822 = 1.0 - v274;
        let v829 = v39 * smoothstep(0.82, 0.96, v28);
        let v832 = mix(1.0, (((((@detail(m, wp.xz, 0.1666667, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).w - 0.5) * 0.2) * v605) + (((((sin(((dot(wp.xz, vec2f(0.83, 0.56)) * 16.0) + (@noise(m, wp.xz, 0.1111111, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x * 22.0))) * 0.07) * v605) * smoothstep(0.52, 0.7, @noise(m, wp.xz, 0.02439024, 0.19, p.ddx_pos.xz, p.ddy_pos.xz).y)) * v822) * smoothstep(0.1, 0.4, p.extra.z))) + 1.0), (v829 * smoothstep(0.55, 0.8, ng.y)));
        v273 = v273 * v832;
      }
    }
  }
  let v843 = p.dist < 13.0;
  let v846 = abs((wp.y - 250.4)) < 0.6;
  let v847 = v843 && v846;
  let v850 = abs((wp.x - 214.0)) < 23.0;
  let v851 = v847 && v850;
  let v854 = abs((wp.z - 90.0)) < 38.0;
  let v855 = v851 && v854;
  if (v855) {
    let v899 = min(min(length(vec2f((wp.x - 221.7), min(max((abs((wp.z - 56.0)) - 1.6), 0.0), min(max((abs((wp.z - 81.5)) - 4.1), 0.0), max((abs((wp.z - 107.0)) - 1.6), 0.0))))), length(vec2f((wp.x - 234.3), min(max((abs((wp.z - 70.5)) - 3.2), 0.0), min(max((abs((wp.z - 78.5)) - 1.6), 0.0), max((abs((wp.z - 97.0)) - 1.6), 0.0)))))), min(length(((wp.xz - vec2f(205.8, 112.0)) * 0.42)), length(((wp.xz - vec2f(193.0, 124.0)) * 0.56))));
    let v856 = @fall(0.5, 1.13, v899) * @fall(6.0, 13.0, p.dist);
    let v903 = v856 > 0.004;
    if (v903) {
      let v904 = wp.xz * 1.162791;
      let v908 = floor(v904) - vec2f(220.0, 60.0);
      let v910 = (fract(v904) - ((vec2f(@dice(m, v908, 2.0).a, @dice(m, v908, 3.0).a) * 0.54) + 0.23)) * 0.86;
      let v919 = length(v910) < 0.18;
      let v920 = @dice(m, v908, 1.0).a > 0.36;
      let v921 = v919 && v920;
      if (v921) {
        let v923 = @dice(m, v908, 4.0).a * 6.283;
        let v925 = (p.dist * 0.00038) + 0.003;
        var v928 = 0.0;
        v928 = max(0.0, @stalk(m, v908, v910, v923, v925, 0.0).a);
        v928 = max(v928, @stalk(m, v908, v910, v923, v925, 1.0).a);
        v928 = max(v928, @stalk(m, v908, v910, v923, v925, 2.0).a);
        v928 = max(v928, @stalk(m, v908, v910, v923, v925, 3.0).a);
        v928 = max(v928, @stalk(m, v908, v910, v923, v925, 4.0).a);
        v928 = max(v928, @stalk(m, v908, v910, v923, v925, 5.0).a);
        v273 = v273 * (1.0 - ((@fall(0.01, 0.12, length((v910 + vec2f(-0.01435381, 0.008074019)))) * v856) * 0.31));
        let v948 = v928 * v856;
        v273 = mix(v273, vec3f(0.5989418, 0.325037, 0.1036341), (v948 * 0.92));
      }
    }
  }
  let v951 = wp.y < 10.8;
  if (v951) {
    let v959 = 1.0 - v39;
    v273 = mix(v273, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v26 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), (@fall(8.5, 10.8, wp.y) * v959));
  }
  let v964 = v39 * 0.85;
  let v968 = normalize(mix(ng, v9.xyz, v964));
  var v969 = vec3f(0.0);
  let v973 = (v968.y * 0.5) + 0.5;
  var v971 = mix(vec3f(0.7, 0.31, 0.23), vec3f(0.62, 0.41, 0.54), ((v973 * v973) * ((v973 * -2.0) + 3.0)));
  var v979 = 0.0;
  var v982 = vec3f(1.0);
  let v984 = normalize(v9.xyz);
  let v986 = length((wp - eye));
  let v988 = smoothstep(45.0, 170.0, v986) * 0.4;
  let v990 = normalize(mix(v968, v984, v988));
  let v983 = dot(v990, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v993 = dot(v968, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v1001 = @fall(0.5, 0.85, v968.y);
  v969 = ((vec3f(5.3, 3.1, 1.28) * v9.w) * mix(clamp((max(v993, 0.0) / max(dot(v984, vec3f(-0.9800037, 0.1960007, -0.03430013)), 0.12)), 0.0, 2.0), 1.0, v988)) * v1001;
  v979 = smoothstep(-0.15, 0.8, v983);
  v971 = v971 * @tint(vec3f(0.48, 0.56, 0.78), (v1001 * @fall(-0.35, 0.25, v983)));
  let v1010 = @fall(80.0, 150.0, wp.y);
  v982 = @tint(vec3f(0.22, 0.62, 1.6), ((v1001 * @fall(-0.2, 0.45, v983)) * v1010));
  v971 = v971 * v982;
  let v1017 = normalize(mix(v968, v984, (v988 * 0.6)));
  let v1026 = vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x);
  let v1027 = v1026.w - 0.5;
  let v1014 = max(dot(v1017, vec3f(0.9, 0.12, 0.42)), (dot(v1017, vec3f(0.42, -0.1, 0.9)) * @fall(40.0, 60.0, length((wp.xz - vec2f(256.0, 186.0)))))) + (v1027 * 0.3);
  v969 = v969 + ((mix((vec3f(1.7, 1.25, 1.15) * smoothstep(0.44, 0.72, v1014)), vec3f(3.3, 2.3, 1.35), smoothstep(0.72, 0.98, v1014)) * ((v1027 * 1.1) + 1.0)) * ((v1001 * v1010) * smoothstep(0.0, 0.12, p.extra.z)));
  v971 = v971 * (((dot(v990, vec3f(-0.2, 0.25, -0.95)) * v1001) * 0.6) + 1.0);
  let v1050 = (dot(v968, vec3f(-0.8197172, 0.3397925, 0.4610909)) * 0.5) + 0.5;
  var v1047 = mix(vec3f(0.34, 0.2, 0.36), vec3f(1.5, 0.76, 0.52), (v1050 * v1050));
  v1047 = mix(vec3f(0.24, 0.17, 0.38), vec3f(2.4, 1.36, 0.74), v979);
  let v1054 = smoothstep(0.0, 0.1, p.extra.z);
  let v1055 = 1.0 - p.extra.z;
  let v1059 = (((v1054 * v1055) * v1055) * 5.5) * v982;
  v1047 = v1047 * v1059;
  let v1064 = (dot(v968, vec3f(0.62, -0.45, 0.64)) * 0.5) + 0.5;
  let v1072 = v971 * (p.extra.z + ((v1054 * 0.5) * v1055));
  v969 = v969 + (((v1072 + vec3f(0.01, 0.009, 0.016)) + (mix(vec3f(0.05, 0.03, 0.13), vec3f(0.12, 0.095, 0.21), (v1064 * v1064)) * (1.0 - v1054))) * 1.8);
  v969 = v969 + v1047;
  let v1078 = vec3f(0.03637973, 0.01774621, 0.012866) * v982;
  v969 = v969 + v1078;
  var v1080 = vec3f(0.0);
  let v1081 = max(dot(v968, vec3f(-0.8443419, 0.2480254, 0.4749423)), 0.0) * smoothstep(0.0, 0.03, p.extra.z);
  let v1086 = v1081 > 0.0;
  if (v1086) {
    let v1105 = (wp.xz + (vec2f(-3.404255, 1.914894) * (700.0 - wp.y))) * 0.003846154;
    v1080 = (((((((vec3f(0.6, 0.7, 1.1) * mix(1.0, 0.45, smoothstep(0.5, 0.85, p.extra.z))) * (1.0 - p.sun)) * p.extra.w) + p.sun) * @tint(vec3f(0.22, 0.6, 1.5), ((@fall(0.15, 0.65, v993) * @fall(0.35, 0.7, v968.y)) * v1010))) * vec3f(4.6895, 3.1295, 1.992)) * v1081) * (1.0 - (mix(0.22, smoothstep(0.52, 0.68, ws_tex(m, $cloud, ((vec2f(dot(v1105, vec2f(-0.8715755, 0.4902612)), dot(v1105, vec2f(-0.4902612, -0.8715755))) * vec2f(0.42, 0.6)) + vec2f((p.time * 0.006), 0.31)), vec2f(0.0), vec2f(0.0)).x), @fall(150.0, 240.0, v986)) * 0.5));
  }
  let v1120 = v273.xyz;
  let v1121 = v969 * v1026.x;
  let v1123 = (v1121 + p.col.rgb) + v1080;
  return v1120 * v1123;
}` },
  soils: { textures: ["cloud","detail","noise","roadHeight","roadMiddle","roads","strata"], code: `fn @noise(m: MaterialRow, q: vec2f, s: f32, o: f32, x: vec2f, y: vec2f) -> vec4f { return ws_tex(m, $noise, q * s + o, x * s, y * s); }
fn @fall(a: f32, b: f32, x: f32) -> f32 { return 1.0 - smoothstep(a, b, x); }
fn @tint(c: vec3f, k: f32) -> vec3f { return (c - 1.0) * k + 1.0; }
fn @detail(m: MaterialRow, q: vec2f, s: f32, o: f32, x: vec2f, y: vec2f) -> vec4f { return ws_tex(m, $detail, q * s + o, x * s, y * s); }
fn @die(x: f32) -> f32 { return fract(sin(x) * 43758.5453); }
struct @stone_out { a: f32, b: f32, c: vec2f, d: f32 }
fn @stone(m: MaterialRow, a0: vec2f, a1: vec2f, a2: f32, a3: f32, a4: f32, a5: f32, a6: f32) -> @stone_out {
  let v0 = vec2f(((a0.x * a3) - (a0.y * a4)), ((a0.x * a4) + (a0.y * a3))) / a2;
  let v9 = floor(v0.y);
  let v11 = v0.x + @die(((v9 * 12.9898) + ((a5 + 5.0) * 37.719)));
  let v18 = floor(v11);
  let v23 = (v18 * 12.9898) + (v9 * 78.233);
  let v20 = @die((v23 + (a5 * 37.719)));
  let v27 = @die((v23 + ((a5 + 1.0) * 37.719)));
  let v32 = @die((v23 + ((a5 + 2.0) * 37.719)));
  let v37 = (v20 * 0.24) + 0.2;
  let v40 = (vec2f((v11 - v18), (v0.y - v9)) - 0.5) - ((vec2f(v27, v32) - 0.5) * (0.96 - (v37 * 2.0)));
  let v52 = v27 * 6.283;
  let v51 = cos(v52);
  let v54 = sin(v52);
  let v56 = vec2f(((v40.x * v51) + (v40.y * v54)), ((v40.y * v51) - (v40.x * v54)));
  let v73 = v40 + (vec2f(((a1.x * a3) - (a1.y * a4)), ((a1.x * a4) + (a1.y * a3))) * 0.11);
  let v64 = vec2f(((v73.x * v51) + (v73.y * v54)), ((v73.y * v51) - (v73.x * v54)));
  var v81 = vec3f(-9.0, 0.0, 0.0);
  var v82 = -9.0;
  let v85 = v20 * 5.0;
  let v83 = v37 * ((fract(((v32 * 3.7) + v85)) * 0.42) + 0.58);
  let v91 = dot(v56, vec2f(0.9800666, 0.1986693)) / v83;
  let v95 = v91 > -9.0;
  v81 = select(vec3f(-9.0, 0.0, 0.0), vec3f(v91, 0.9800666, 0.1986693), v95);
  v82 = max(-9.0, (dot(v64, vec2f(0.9800666, 0.1986693)) / v83));
  let v100 = v37 * ((fract(((v32 * 6.0) + v85)) * 0.42) + 0.58);
  let v107 = dot(v56, vec2f(0.5763019, 0.8172369)) / v100;
  let v111 = v107 > v81.x;
  v81 = select(v81, vec3f(v107, 0.5763019, 0.8172369), v111);
  v82 = max(v82, (dot(v64, vec2f(0.5763019, 0.8172369)) / v100));
  let v116 = v37 * ((fract(((v32 * 8.3) + v85)) * 0.42) + 0.58);
  let v123 = dot(v56, vec2f(-0.8636185, 0.5041459)) / v116;
  let v127 = v123 > v81.x;
  v81 = select(v81, vec3f(v123, -0.8636185, 0.5041459), v127);
  v82 = max(v82, (dot(v64, vec2f(-0.8636185, 0.5041459)) / v116));
  let v132 = v37 * ((fract(((v32 * 10.6) + v85)) * 0.42) + 0.58);
  let v139 = dot(v56, vec2f(-0.5585104, -0.8294975)) / v132;
  let v143 = v139 > v81.x;
  v81 = select(v81, vec3f(v139, -0.5585104, -0.8294975), v143);
  v82 = max(v82, (dot(v64, vec2f(-0.5585104, -0.8294975)) / v132));
  let v148 = v37 * ((fract(((v32 * 12.9) + v85)) * 0.42) + 0.58);
  let v155 = dot(v56, vec2f(0.06396732, -0.997952)) / v148;
  let v159 = v155 > v81.x;
  v81 = select(v81, vec3f(v155, 0.06396732, -0.997952), v159);
  v82 = max(v82, (dot(v64, vec2f(0.06396732, -0.997952)) / v148));
  let v164 = step(fract((v20 * 7.3)), a6);
  let v169 = @fall(0.96, 1.03, v81.x);
  let v168 = v164 * v169;
  let v171 = (fract(((v32 * 5.3) + v27)) * 0.56) + 0.3;
  let v177 = smoothstep((v171 - 0.03), (v171 + 0.03), v81.x);
  let v185 = v81.y * v51;
  let v186 = v81.z * v54;
  let v188 = v81.y * v54;
  let v189 = v81.z * v51;
  let v181 = mix(((vec2f(v20, v32) - 0.5) * 0.6), (vec2f((v185 - v186), (v188 + v189)) * ((v171 * 0.55) + 0.25)), v177);
  let v203 = @fall(0.85, 1.15, v82);
  return @stone_out(v168, v27, vec2f(((v181.x * a3) + (v181.y * a4)), ((v181.y * a3) - (v181.x * a4))), ((v164 * v203) * (1.0 - v168)));
}
fn @look(p: PixelIn, m: MaterialRow, wp: vec3f, eye: vec3f, sn: vec3f, ng: vec3f) -> vec3f {
  var v263 = 0.0;
  var v314 = 0.0;
  var v274 = 0.0;
  var v39 = 0.0;
  let v6 = @noise(m, wp.xz, 0.02173913, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y;
  let v9 = vec4f(sn.x, sn.y, sn.z, p.extra.y);
  let v12 = abs(v9.x) > abs(v9.z);
  let v8 = select(wp.x, wp.z, v12);
  let v15 = vec2f(v8, wp.y);
  let v16 = ng.y > 0.6;
  let v14 = select(v15, wp.xz, v16);
  let v19 = select(p.ddx_pos.x, p.ddx_pos.z, v12);
  let v20 = vec2f(v19, p.ddx_pos.y);
  let v21 = select(v20, p.ddx_pos.xz, v16);
  let v22 = select(p.ddy_pos.x, p.ddy_pos.z, v12);
  let v23 = vec2f(v22, p.ddy_pos.y);
  let v24 = select(v23, p.ddy_pos.xz, v16);
  let v18 = @noise(m, v14, 0.2, 0.31, v21, v24).z;
  let v26 = @noise(m, v14, 0.3030303, 0.17, v21, v24).z;
  let v28 = mix(ng.y, v9.y, 0.85);
  var v30 = v18;
  var v31 = v26;
  let v32 = ng.y < 0.75;
  if (v32) {
    let v33 = @noise(m, v15, 0.3030303, 0.17, v20, v23);
    let v35 = smoothstep(0.4, 0.75, ng.y);
    v30 = mix(v33.y, @noise(m, wp.xz, 0.2, 0.31, p.ddx_pos.xz, p.ddy_pos.xz).z, v35);
    v31 = mix(v33.z, @noise(m, wp.xz, 0.3030303, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).z, v35);
  }
  let v40 = v30 - 0.5;
  let v43 = v31 - 0.5;
  let v46 = v6 - 0.5;
  v39 = smoothstep(0.5, 0.9, (((v28 + (v40 * 0.16)) + (v43 * 0.3)) + (v46 * 0.24)));
  let v51 = v39 > 0.001;
  var v69 = vec3f(0.0);
  let v70 = v39 < 0.999;
  let v71 = v28 < 0.97;
  let v72 = v70 || v71;
  if (v72) {
    let v64 = (sin(((wp.x * 0.042) + (wp.z * 0.024))) * 1.9) + (sin(((wp.z * 0.055) - (wp.x * 0.028))) * 1.15);
    let v53 = (wp.y - v64) + ((v18 - 0.5) * 0.5);
    v69 = ws_tex(m, $strata, vec2f(0.5, (v53 * 0.001953125)), vec2f(0.0, (p.ddx_pos.y * 0.001953125)), vec2f(0.0, (p.ddy_pos.y * 0.001953125))).xyz;
    let v83 = wp.x + wp.z;
    let v88 = p.ddx_pos.x + p.ddx_pos.z;
    let v92 = p.ddy_pos.x + p.ddy_pos.z;
    let v98 = vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x);
    let v101 = smoothstep(0.36, 0.66, ws_tex(m, $noise, vec2f((v8 * 0.01351351), ((v64 * 0.2) + (v83 * 0.001639344))), vec2f((v19 * 0.01351351), (v88 * 0.001639344)), vec2f((v22 * 0.01351351), (v92 * 0.001639344))).y) * ((v98.w * 0.5) + 0.75);
    let v102 = v101 * 4.6;
    let v103 = v102 * 0.5;
    let v107 = v98.w - 0.5;
    let v108 = v107 * 2.6;
    v69 = mix(v69, vec3f(0.4534565, 0.2427964, 0.1390225), ((@fall((v103 - 0.5), (v103 + 0.12), abs(((v53 - 286.8) + v108))) * smoothstep(0.35, 1.3, v102)) * 0.72));
    let v116 = v101 * 3.6;
    let v117 = v116 * 0.5;
    v69 = mix(v69, vec3f(0.4534565, 0.2427964, 0.1390225), ((@fall((v117 - 0.5), (v117 + 0.12), abs(((v53 - 110.5) + v108))) * smoothstep(0.35, 1.3, v116)) * 0.72));
    let v132 = min(length((wp.xz - vec2f(92.40122, 414.6194))), length((wp.xz - vec2f(448.9734, 190.9671))));
    v69 = mix(v69, vec3f(0.6387795, 0.3111805, 0.1061561), (((@fall(18.0, 46.0, v132) * smoothstep(14.5, 17.5, v132)) * @fall(0.8, 1.15, abs(((wp.y - 35.0) + (v107 * 2.4))))) * 0.45));
    let v161 = fract(((((v53 + (sin((v8 * 0.04347826)) * 1.3)) + ((ws_tex(m, $noise, vec2f((v8 * 0.004761905), 0.43), vec2f((v19 * 0.004761905), 0.0), vec2f((v22 * 0.004761905), 0.0)).y - 0.5) * 9.0)) + (v107 * 1.1)) * 0.0212766));
    let v172 = (smoothstep(0.0, 1.0, @loud(m, wp, sn, p.dist)) * 0.75) + 0.25;
    v69 = mix(v69, mix(vec3f(0.2348953, 0.08241421, 0.09151835), vec3f(0.5234432, 0.183549, 0.04455263), (smoothstep(0.36, 0.366, v161) * @fall(0.43, 0.436, v161))), ((((smoothstep(0.3, 0.306, v161) * @fall(0.5, 0.506, v161)) * 0.62) * v172) * (((smoothstep(0.45, 0.75, (v9.x * -1.0)) * @fall(60.0, 110.0, wp.y)) * -0.9) + 1.0)));
    v69 = v69 * @tint(mix(vec3f(1.14, 1.12, 0.84), vec3f(0.84, 0.74, 1.12), smoothstep(0.2, 0.8, v98.w)), (v172 * 0.75));
    v69 = v69 * ((v107 * 0.405) + 1.0);
    v69 = v69 * (1.0 - (smoothstep(0.56, 0.78, ws_tex(m, $noise, (vec2f(v83, wp.y) * vec2f(0.04347826, 0.01111111)), (vec2f(v88, p.ddx_pos.y) * vec2f(0.04347826, 0.01111111)), (vec2f(v92, p.ddy_pos.y) * vec2f(0.04347826, 0.01111111))).y) * 0.22));
    v69 = v69 * ((v18 * 0.28) + 0.86);
  }
  var v243 = v69;
  var v244 = 0.0;
  var v246 = 0.0;
  let v247 = select(0.0, 1.0, v51) > 0.5;
  if (v247) {
    var v248 = mix(vec3f(0.2673581, 0.1390225, 0.1165758), vec3f(0.4995053, 0.183549, 0.07382777), smoothstep(40.0, 105.0, wp.y));
    v248 = mix(v248, vec3f(0.4995053, 0.1701384, 0.07805659), smoothstep(170.0, 235.0, wp.y));
    v248 = mix(v248, vec3f(0.4205079, 0.2309981, 0.1332085), smoothstep(290.0, 350.0, wp.y));
    let v255 = ((@noise(m, wp.xz, 0.01886792, 0.29, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.36) + ((@noise(m, wp.xz, 0.09090909, 0.61, p.ddx_pos.xz, p.ddy_pos.xz).x - 0.5) * 0.1);
    let v272 = step(200.0, wp.y);
    v263 = @fall(0.82, 1.0, (length(vec2f(((wp.x - 268.0) * 0.009615385), ((wp.z - 6.0) * 0.02380952))) + v255)) * v272;
    v274 = max((@fall(0.82, 1.0, (length(vec2f(((wp.x - 148.0) * 0.02), ((wp.z - 228.0) * 0.02173913))) + v255)) * v272), (@fall(0.82, 1.0, (length(vec2f(((wp.x - 92.0) * 0.0125), ((wp.z - 236.0) * 0.01315789))) + v255)) * v272));
    v314 = (@fall(0.82, 1.0, (length(vec2f(((wp.x - 338.0) * 0.01219512), ((wp.z - 104.0) * 0.01315789))) + v255)) * v272) * @fall(290.0, 300.0, wp.y);
    let v336 = v263 * 0.9;
    let v337 = mix(v248, vec3f(0.5604992, 0.3586539, 0.1636407), v336);
    let v338 = v274 * 0.9;
    let v340 = v314 * 0.9;
    v248 = mix(mix(v337, vec3f(0.1219857, 0.07805659, 0.07382777), v338), vec3f(0.4995053, 0.1219857, 0.05112205), v340);
    let v342 = v248 * vec3f(0.84, 0.62, 0.5);
    v248 = mix(v248, v342, ((smoothstep(0.42, 0.66, @noise(m, wp.xz, 0.008333333, 0.37, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.45) * @fall(2500.0, 8000.0, p.dist)));
    let v349 = v248 * vec3f(1.14, 1.1, 1.02);
    v248 = mix(v248, v349, (@fall(0.3, 0.55, @noise(m, wp.xz, 0.003225806, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.55));
    v248 = v248 * vec3f(0.776, 0.752, 0.776);
    v248 = v248 * (((mix(0.5, v6, @fall(900.0, 3000.0, p.dist)) * 0.16) + (mix(0.5, v26, @fall(90.0, 360.0, p.dist)) * 0.14)) + 0.86);
    v248 = v248 * @tint(vec3f(0.72, 0.62, 0.58), (((smoothstep(0.42, 0.68, @noise(m, wp.xz, 0.02702703, 0.71, p.ddx_pos.xz, p.ddy_pos.xz).y) * 0.6) * @fall(800.0, 2600.0, p.dist)) + ((smoothstep(0.46, 0.64, @noise(m, wp.xz, 0.08, 0.23, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.4) * @fall(280.0, 900.0, p.dist))));
    v248 = v248 * ((mix(0.5, @detail(m, wp.xz, 0.02631579, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y, @fall(700.0, 2400.0, p.dist)) * 0.12) + 0.94);
    let v383 = mix(v248, v69, 0.85);
    v248 = mix(v248, v383, @fall(0.78, 0.97, v28));
    v243 = mix(v69, v248, v39);
    let v387 = wp.xz * 0.002;
    let v388 = p.ddx_pos.xz * 0.002;
    let v389 = p.ddy_pos.xz * 0.002;
    let v390 = vec4f(ws_tex(m, $roads, v387, v388, v389).r, ws_tex(m, $roadHeight, v387, v388, v389).r, ws_tex(m, $roadMiddle, v387, v388, v389).r, 1.0);
    let v396 = (v390.x * step(abs((wp.y - (v390.y * 512.0))), 8.0)) * v39;
    let v404 = v396 * (((step(0.0, wp.x) * step(wp.x, 500.0)) * step(0.0, wp.z)) * step(wp.z, 500.0));
    let v407 = v26 - 0.5;
    v244 = smoothstep(0.08, 0.8, ((v404 + (v46 * 0.5)) + (v407 * 0.2))) * step(0.01, v404);
    var v413 = 0.0;
    var v414 = 0.0;
    var v415 = vec2f(0.0);
    let v416 = v244 > 0.001;
    if (v416) {
      let v417 = @noise(m, wp.xz, 0.5263158, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y;
      let v419 = v263 * 0.7;
      let v421 = v274 * 0.7;
      let v423 = v314 * 0.7;
      let v428 = v244 * 0.72;
      v243 = mix(v243, (mix(mix(mix(vec3f(0.5234432, 0.2758328, 0.1572807), vec3f(0.5604992, 0.3586539, 0.1636407), v419), vec3f(0.1219857, 0.07805659, 0.07382777), v421), vec3f(0.4995053, 0.1219857, 0.05112205), v423) * ((v417 * 0.34) + 0.8)), v428);
      let v436 = wp.xz - vec2f(228.0, 88.0);
      let v442 = exp(((v436.y * v436.y) * -0.01111111)) * step(abs(v436.x), 14.0);
      v414 = (((v390.z - 0.5) * 12.0) + ((@noise(m, wp.xz, 0.03448276, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x - 0.5) * 0.5)) + (v442 * 2.5);
      let v446 = (wp.xz + vec2f(0.8, 0.0)) * 0.002;
      let v447 = vec4f(ws_tex(m, $roads, v446, v388, v389).r, ws_tex(m, $roadHeight, v446, v388, v389).r, ws_tex(m, $roadMiddle, v446, v388, v389).r, 1.0);
      let v449 = (wp.xz + vec2f(-0.8, 0.0)) * 0.002;
      let v450 = vec4f(ws_tex(m, $roads, v449, v388, v389).r, ws_tex(m, $roadHeight, v449, v388, v389).r, ws_tex(m, $roadMiddle, v449, v388, v389).r, 1.0);
      let v453 = (wp.xz + vec2f(0.0, 0.8)) * 0.002;
      let v454 = vec4f(ws_tex(m, $roads, v453, v388, v389).r, ws_tex(m, $roadHeight, v453, v388, v389).r, ws_tex(m, $roadMiddle, v453, v388, v389).r, 1.0);
      let v456 = (wp.xz + vec2f(0.0, -0.8)) * 0.002;
      let v457 = vec4f(ws_tex(m, $roads, v456, v388, v389).r, ws_tex(m, $roadHeight, v456, v388, v389).r, ws_tex(m, $roadMiddle, v456, v388, v389).r, 1.0);
      v415 = vec2f((v447.z - v450.z), (v454.z - v457.z));
      let v461 = v244 * step(0.03, v390.z);
      let v467 = length(v415);
      v413 = (v461 * step(0.03, min(min(v447.z, v450.z), min(v454.z, v457.z)))) * @fall(1.5, 2.4, (v467 * 7.5));
      let v471 = v413;
      let v472 = v471 > 0.001;
      if (v472) {
        let v473 = abs(v414);
        let v475 = abs((v473 - 0.74));
        let v479 = @noise(m, wp.xz, 0.5882353, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z * 0.3;
        let v489 = smoothstep(0.3, 0.62, (@noise(m, wp.xz, 0.1639344, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y + v479)) * (1.0 - (smoothstep(0.42, 0.6, ((@noise(m, wp.xz, 0.4347826, 0.71, p.ddx_pos.xz, p.ddy_pos.xz).x * 0.7) + (v417 * 0.3))) * 0.85));
        let v494 = v414 + ((@noise(m, wp.xz, 0.05882353, 0.4, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.9);
        v243 = v243 * ((1.0 - (v471 * ((max((@fall(0.04, 0.2, v475) * v489), (((@fall(0.04, 0.17, abs((abs((abs(v494) - 2.7)) - 0.74))) * smoothstep(0.36, 0.66, (@noise(m, wp.xz, 0.1369863, 0.31, p.ddx_pos.xz, p.ddy_pos.xz).y + v479))) * 0.8) * (1.0 - v442))) * 0.36) + ((@fall(0.15, 0.5, v473) * v417) * 0.1)))) + ((v471 * (@fall(0.06, 0.2, abs((v475 - 0.36))) * v489)) * 0.12));
      }
      let v524 = p.dist < 70.0;
      if (v524) {
        let v527 = @fall(0.37, 0.43, @detail(m, wp.xz, 0.2439024, 0.53, p.ddx_pos.xz, p.ddy_pos.xz).z) * v244;
        v243 = v243 * (1.0 - ((v527 * @fall(25.0, 70.0, p.dist)) * 0.3));
      }
    }
    let v536 = (1.0 - abs(((vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x).z * 255.0) - 1.0))) + (v407 * 0.5);
    let v545 = v536 > 0.07;
    if (v545) {
      let v546 = v263 * 0.75;
      let v548 = v274 * 0.75;
      let v550 = v314 * 0.75;
      let v563 = v39 * ((smoothstep(0.7, 0.95, v28) * 0.7) + 0.3);
      v243 = mix(v243, (mix(mix(mix(vec3f(0.4423229, 0.2195197, 0.1061561), vec3f(0.5604992, 0.3586539, 0.1636407), v546), vec3f(0.1219857, 0.07805659, 0.07382777), v548), vec3f(0.4995053, 0.1219857, 0.05112205), v550) * ((v26 * 0.26) + 0.86)), (smoothstep(0.32, 0.68, (v536 + ((@noise(m, wp.xz, 0.1111111, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.5))) * v563));
    }
    let v566 = wp.y < 10.8;
    if (v566) {
      let v574 = @fall(8.5, 10.8, wp.y) * v39;
      v243 = mix(v243, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v26 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), v574);
    }
    let v583 = 1.0 - v244;
    let v587 = smoothstep(0.02, 0.2, v39);
    v246 = (max(@fall(0.84, 0.93, mix(v28, ng.y, 0.65)), (((@fall(0.85, 0.94, v28) * smoothstep(0.55, 0.7, ng.y)) * v583) * 0.9)) * v587) * smoothstep(0.05, 0.3, p.extra.z);
  }
  if (v247) {
    let v592 = ng.y > 0.55;
    if (v592) {
      let v596 = v244 * 0.62;
      let v598 = smoothstep(0.35, 0.6, @noise(m, wp.xz, 0.05882353, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).x);
      var v603 = vec4f(0.0);
      let v604 = p.dist < 170.0;
      if (v604) {
        let v601 = @fall(50.0, 170.0, p.dist);
        let v605 = @detail(m, wp.xz, 0.1428571, 0.13, p.ddx_pos.xz, p.ddy_pos.xz);
        let v617 = ((((((v605.y - 0.5) * 0.1) + ((@detail(m, wp.xz, 0.04347826, 0.57, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.1)) - (v605.x * 0.035)) * 2.4) * v601) * v39;
        v243 = v243 * ((v617 * smoothstep(0.55, 0.8, ng.y)) + 1.0);
        let v623 = @detail(m, wp.xz, 0.04761905, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v627 = abs(v623);
        let v635 = abs((ws_tex(m, $detail, (((wp.xz * 0.04761905) + 0.63) + vec2f(-0.003486302, 0.001961045)), (p.ddx_pos.xz * 0.04761905), (p.ddy_pos.xz * 0.04761905)).z - 0.5));
        v603 = (vec4f(smoothstep(0.06, 0.12, v623), smoothstep(0.06, 0.12, (v623 * -1.0)), max((v627 - v635), 0.0), max((v635 - v627), 0.0)) * ((v598 * 0.85) + 0.15)) * v601;
      }
      let v645 = v28 > 0.8;
      let v646 = p.dist < 420.0;
      let v647 = v645 && v646;
      if (v647) {
        let v650 = @detail(m, wp.xz, 0.125, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v654 = abs(v650);
        let v661 = abs((ws_tex(m, $detail, ((wp.xz * 0.125) + vec2f(-0.004357878, 0.002451306)), (p.ddx_pos.xz * 0.125), (p.ddy_pos.xz * 0.125)).z - 0.5));
        let v670 = (vec4f(smoothstep(0.06, 0.12, v650), smoothstep(0.06, 0.12, (v650 * -1.0)), max((v654 - v661), 0.0), max((v661 - v654), 0.0)) * ((v598 * 0.75) + 0.25)) + v603;
        let v672 = @detail(m, wp.xz, 0.1960784, 0.27, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v676 = abs(v672);
        let v684 = abs((ws_tex(m, $detail, (((wp.xz * 0.1960784) + 0.27) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.1960784), (p.ddy_pos.xz * 0.1960784)).z - 0.5));
        var v648 = v670 + (vec4f(smoothstep(0.06, 0.12, v672), smoothstep(0.06, 0.12, (v672 * -1.0)), max((v676 - v684), 0.0), max((v684 - v676), 0.0)) * v598);
        let v692 = @fall(14.0, 60.0, p.dist) * smoothstep(6.0, 11.0, p.dist);
        let v695 = v692 > 0.001;
        if (v695) {
          let v697 = @detail(m, wp.xz, 0.3703704, 0.41, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
          let v701 = abs(v697);
          let v709 = abs((ws_tex(m, $detail, (((wp.xz * 0.3703704) + 0.41) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.3703704), (p.ddy_pos.xz * 0.3703704)).z - 0.5));
          v648 = v648 + (vec4f(smoothstep(0.06, 0.12, v697), smoothstep(0.06, 0.12, (v697 * -1.0)), max((v701 - v709), 0.0), max((v709 - v701), 0.0)) * v692);
        }
        let v717 = v246 * 0.85;
        let v720 = ((1.0 - v596) * (1.0 - v717)) * v39;
        let v725 = v274 * 0.7;
        let v727 = v314 * 0.75;
        v648 = v648 * (((((v720 * smoothstep(0.8, 0.93, v28)) * smoothstep(0.55, 0.8, ng.y)) * max(((1.0 - v725) - v727), 0.0)) * 1.6) * @fall(252.0, 420.0, p.dist));
        let v735 = dot(v243, vec3f(0.3, 0.5, 0.2));
        let v739 = v243 * 1.22;
        let v740 = v244 * 0.75;
        let v742 = clamp(v648.x, 0.0, 1.0);
        v243 = mix(v243, mix(((vec3f(v735) * vec3f(1.12, 1.04, 0.96)) + 0.03), v739, v740), (v742 * 0.7));
        let v745 = clamp(v648.y, 0.0, 1.0);
        v243 = v243 * (1.0 - (v745 * 0.25));
        let v749 = clamp(v648.z, 0.0, 0.5);
        let v752 = clamp(v648.w, 0.0, 0.5);
        v243 = v243 * ((1.0 + (v749 * 0.9)) - (v752 * 0.9));
      }
      let v756 = p.dist < 11.0;
      if (v756) {
        let v759 = @fall(6.0, 11.0, p.dist) * v39;
        let v757 = v759 * smoothstep(0.55, 0.8, ng.y);
        let v763 = v244 * -0.45;
        let v768 = 1.0 - v246;
        let v762 = ((v598 * (v763 + 1.0)) * smoothstep(0.8, 0.93, v28)) * v768;
        v243 = v243 * ((((dot(@noise(m, wp.xz, 1.052632, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).yz, vec2f(0.4, 0.6)) - dot(@noise(m, (wp.xz + vec2f(-0.01394521, 0.00784418)), 1.052632, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).yz, vec2f(0.4, 0.6))) * ((v762 * 1.1) + 0.45)) * v757) + 1.0);
        let v782 = v762 > 0.02;
        if (v782) {
          let v783 = @stone(m, wp.xz, vec2f(-0.8715755, 0.4902612), 0.12, 0.8775826, 0.4794255, 71.0, (v762 * 0.6));
          v243 = v243 * (((v783.d * v757) * -0.42) + 1.0);
          let v792 = v243 * mix(vec3f(0.72, 0.68, 0.74), vec3f(1.26, 1.24, 1.2), v783.b);
          v243 = mix(v243, (v792 * ((dot(v783.c, vec2f(-0.8715755, 0.4902612)) * 0.9) + 1.0)), (v783.a * v757));
        }
      }
    }
    let v800 = v39 * smoothstep(0.62, 0.86, v9.y);
    let v801 = 1.0 - v246;
    let v798 = v800 * v801;
    let v803 = @fall(12.0, 48.0, p.dist);
    let v805 = @fall(60.0, 190.0, p.dist);
    let v807 = v263 * v798;
    let v808 = v807 > 0.01;
    if (v808) {
      let v809 = v807;
      let v820 = (((wp.z + (sin((wp.x * 0.047)) * 2.4)) + (sin(((wp.x * 0.019) + 1.1)) * 4.0)) * 0.2173913) + (sin(((wp.x * 0.033) + (wp.z * 0.06))) * 0.3);
      let v828 = p.dist * 0.0016;
      let v832 = fract(v820) - 0.5;
      let v836 = abs((abs((v832 * 4.6)) - 0.74));
      let v847 = smoothstep(0.3, 0.48, ws_tex(m, $noise, vec2f((wp.x * 0.0212766), (floor(v820) * 0.37)), vec2f((p.ddx_pos.x * 0.0212766), 0.0), vec2f((p.ddy_pos.x * 0.0212766), 0.0)).y);
      v243 = v243 * @tint(vec3f(0.5, 0.42, 0.44), (((((@fall((v828 + 0.02), (v828 + 0.12), v836) * v847) * smoothstep(0.24, 0.5, @noise(m, wp.xz, 0.1886792, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y)) * v805) * v809) * 0.9));
      v243 = v243 * (((((@fall(0.03, 0.12, abs((v836 - 0.21))) * v847) * v803) * v809) * 0.34) + 1.0);
      let v866 = @detail(m, wp.xz, 0.2941176, 0.19, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
      let v871 = abs(v866);
      let v879 = ((smoothstep(0.32, 0.5, abs(v832)) * 0.8) + 0.2) * smoothstep(0.36, 0.6, @noise(m, wp.xz, 0.05263158, 0.4, p.ddx_pos.xz, p.ddy_pos.xz).x);
      v243 = mix(v243, mix(vec3f(0.183549, 0.1636407, 0.1975164), vec3f(0.6253447, 0.5356416, 0.4205079), step(0.0, v866)), ((((smoothstep(0.06, 0.12, v871) * v879) * v809) * v803) * 0.85));
      v243 = v243 * (1.0 - ((((max((abs((@detail(m, (wp.xz + vec2f(-0.01917466, 0.01078575)), 0.2941176, 0.19, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5)) - v871), 0.0) * v879) * v809) * v803) * 1.5));
    }
    let v897 = v274 * v798;
    let v898 = v897 > 0.01;
    if (v898) {
      let v899 = v897;
      v243 = v243 * (((((@detail(m, wp.xz, 0.02439024, 0.33, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.5) * v899) * v805) + 1.0);
      let v908 = smoothstep(0.5, 0.62, ((@noise(m, wp.xz, 0.9090909, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z * 0.6) + (@noise(m, wp.xz, 0.3703704, 0.4, p.ddx_pos.xz, p.ddy_pos.xz).y * 0.4)));
      v243 = v243 * @tint(vec3f(0.6, 0.55, 0.6), ((v908 * v899) * v803));
      let v919 = wp.xz - vec2f(-0.04357878, 0.02451306);
      v243 = v243 * ((((max((smoothstep(0.5, 0.62, ((@noise(m, v919, 0.9090909, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z * 0.6) + (@noise(m, v919, 0.3703704, 0.4, p.ddx_pos.xz, p.ddy_pos.xz).y * 0.4))) - v908), 0.0) * v899) * v803) * 0.5) + 1.0);
      let v933 = (smoothstep(0.4, 0.62, @noise(m, wp.xz, 0.07142857, 0.83, p.ddx_pos.xz, p.ddy_pos.xz).y) * 0.8) + 0.2;
      v243 = mix(v243, vec3f(0.666117, 0.5731589, 0.4534565), ((((smoothstep(0.05, 0.1, abs((@detail(m, wp.xz, 0.4761905, 0.27, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5))) * v933) * v899) * v803) * 0.8));
      v243 = mix(v243, vec3f(0.3992933, 0.3203815, 0.2758328), (((v933 * v899) * (1.0 - v803)) * 0.22));
    }
    let v952 = v314 * v798;
    let v953 = v952 > 0.01;
    if (v953) {
      let v955 = v244 * 0.8;
      let v954 = v952 * (1.0 - v955);
      let v958 = (dot(wp.xz, vec2f(0.83, 0.56)) + (@noise(m, wp.xz, 0.03225806, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y * 0.45)) + (@noise(m, wp.xz, 0.1754386, 0.3, p.ddx_pos.xz, p.ddy_pos.xz).x * 0.07);
      let v966 = fract((v958 * 5.2));
      let v969 = smoothstep(0.34, 0.52, @noise(m, wp.xz, 0.03448276, 0.66, p.ddx_pos.xz, p.ddy_pos.xz).y);
      let v978 = @fall(9.0, 30.0, p.dist);
      v243 = v243 * ((((((@fall(0.08, 0.45, v966) * smoothstep(0.0, 0.08, v966)) * 0.12) * v969) * v954) * v978) + 1.0);
      v243 = v243 * @tint(vec3f(0.84, 0.76, 0.8), ((((smoothstep(0.5, 0.88, v966) * @fall(0.9, 1.0, v966)) * v969) * v954) * v978));
      v243 = mix(v243, vec3f(0.6800203, 0.2427964, 0.09151835), ((smoothstep(0.45, 0.95, ((sin(((v958 * 0.55) + (@noise(m, wp.xz, 0.01408451, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x * 5.0))) * 0.5) + 0.5)) * v954) * 0.4));
      v243 = v243 * @tint(vec3f(0.82, 0.74, 0.76), ((((1.0 - v969) * smoothstep(0.42, 0.6, @noise(m, wp.xz, 0.4761905, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z)) * v954) * v805));
    }
  }
  let v1010 = wp.y < 10.8;
  if (v1010) {
    let v1018 = 1.0 - v39;
    v243 = mix(v243, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v26 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), (@fall(8.5, 10.8, wp.y) * v1018));
  }
  let v1023 = v39 * 0.85;
  let v1027 = normalize(mix(ng, v9.xyz, v1023));
  var v1028 = vec3f(0.0);
  let v1032 = (v1027.y * 0.5) + 0.5;
  var v1030 = mix(vec3f(0.7, 0.31, 0.23), vec3f(0.62, 0.41, 0.54), ((v1032 * v1032) * ((v1032 * -2.0) + 3.0)));
  var v1038 = 0.0;
  var v1041 = vec3f(1.0);
  let v1043 = normalize(v9.xyz);
  let v1045 = length((wp - eye));
  let v1047 = smoothstep(45.0, 170.0, v1045) * 0.4;
  let v1049 = normalize(mix(v1027, v1043, v1047));
  let v1042 = dot(v1049, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v1052 = dot(v1027, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v1060 = @fall(0.5, 0.85, v1027.y);
  v1028 = ((vec3f(5.3, 3.1, 1.28) * v9.w) * mix(clamp((max(v1052, 0.0) / max(dot(v1043, vec3f(-0.9800037, 0.1960007, -0.03430013)), 0.12)), 0.0, 2.0), 1.0, v1047)) * v1060;
  v1038 = smoothstep(-0.15, 0.8, v1042);
  v1030 = v1030 * @tint(vec3f(0.48, 0.56, 0.78), (v1060 * @fall(-0.35, 0.25, v1042)));
  let v1069 = @fall(80.0, 150.0, wp.y);
  v1041 = @tint(vec3f(0.22, 0.62, 1.6), ((v1060 * @fall(-0.2, 0.45, v1042)) * v1069));
  v1030 = v1030 * v1041;
  let v1076 = normalize(mix(v1027, v1043, (v1047 * 0.6)));
  let v1085 = vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x);
  let v1086 = v1085.w - 0.5;
  let v1073 = max(dot(v1076, vec3f(0.9, 0.12, 0.42)), (dot(v1076, vec3f(0.42, -0.1, 0.9)) * @fall(40.0, 60.0, length((wp.xz - vec2f(256.0, 186.0)))))) + (v1086 * 0.3);
  v1028 = v1028 + ((mix((vec3f(1.7, 1.25, 1.15) * smoothstep(0.44, 0.72, v1073)), vec3f(3.3, 2.3, 1.35), smoothstep(0.72, 0.98, v1073)) * ((v1086 * 1.1) + 1.0)) * ((v1060 * v1069) * smoothstep(0.0, 0.12, p.extra.z)));
  v1030 = v1030 * (((dot(v1049, vec3f(-0.2, 0.25, -0.95)) * v1060) * 0.6) + 1.0);
  let v1109 = (dot(v1027, vec3f(-0.8197172, 0.3397925, 0.4610909)) * 0.5) + 0.5;
  var v1106 = mix(vec3f(0.34, 0.2, 0.36), vec3f(1.5, 0.76, 0.52), (v1109 * v1109));
  v1106 = mix(vec3f(0.24, 0.17, 0.38), vec3f(2.4, 1.36, 0.74), v1038);
  let v1113 = smoothstep(0.0, 0.1, p.extra.z);
  let v1114 = 1.0 - p.extra.z;
  let v1118 = (((v1113 * v1114) * v1114) * 5.5) * v1041;
  v1106 = v1106 * v1118;
  let v1123 = (dot(v1027, vec3f(0.62, -0.45, 0.64)) * 0.5) + 0.5;
  let v1131 = v1030 * (p.extra.z + ((v1113 * 0.5) * v1114));
  v1028 = v1028 + (((v1131 + vec3f(0.01, 0.009, 0.016)) + (mix(vec3f(0.05, 0.03, 0.13), vec3f(0.12, 0.095, 0.21), (v1123 * v1123)) * (1.0 - v1113))) * 1.8);
  v1028 = v1028 + v1106;
  let v1137 = vec3f(0.03637973, 0.01774621, 0.012866) * v1041;
  v1028 = v1028 + v1137;
  var v1139 = vec3f(0.0);
  let v1140 = max(dot(v1027, vec3f(-0.8443419, 0.2480254, 0.4749423)), 0.0) * smoothstep(0.0, 0.03, p.extra.z);
  let v1145 = v1140 > 0.0;
  if (v1145) {
    let v1164 = (wp.xz + (vec2f(-3.404255, 1.914894) * (700.0 - wp.y))) * 0.003846154;
    v1139 = (((((((vec3f(0.6, 0.7, 1.1) * mix(1.0, 0.45, smoothstep(0.5, 0.85, p.extra.z))) * (1.0 - p.sun)) * p.extra.w) + p.sun) * @tint(vec3f(0.22, 0.6, 1.5), ((@fall(0.15, 0.65, v1052) * @fall(0.35, 0.7, v1027.y)) * v1069))) * vec3f(4.6895, 3.1295, 1.992)) * v1140) * (1.0 - (mix(0.22, smoothstep(0.52, 0.68, ws_tex(m, $cloud, ((vec2f(dot(v1164, vec2f(-0.8715755, 0.4902612)), dot(v1164, vec2f(-0.4902612, -0.8715755))) * vec2f(0.42, 0.6)) + vec2f((p.time * 0.006), 0.31)), vec2f(0.0), vec2f(0.0)).x), @fall(150.0, 240.0, v1045)) * 0.5));
  }
  let v1179 = v243.xyz;
  let v1180 = v1028 * v1085.x;
  let v1182 = (v1180 + p.col.rgb) + v1139;
  return v1179 * v1182;
}` },
  corral: { textures: ["cloud","detail","noise","roadHeight","roadMiddle","roads","strata"], code: `fn @noise(m: MaterialRow, q: vec2f, s: f32, o: f32, x: vec2f, y: vec2f) -> vec4f { return ws_tex(m, $noise, q * s + o, x * s, y * s); }
fn @fall(a: f32, b: f32, x: f32) -> f32 { return 1.0 - smoothstep(a, b, x); }
fn @tint(c: vec3f, k: f32) -> vec3f { return (c - 1.0) * k + 1.0; }
fn @detail(m: MaterialRow, q: vec2f, s: f32, o: f32, x: vec2f, y: vec2f) -> vec4f { return ws_tex(m, $detail, q * s + o, x * s, y * s); }
fn @die(x: f32) -> f32 { return fract(sin(x) * 43758.5453); }
struct @pock_out { a: f32 }
fn @pock(m: MaterialRow, a0: vec2f) -> @pock_out {
  var v0 = 0.0;
  let v1 = vec2f(((a0.x * 0.92) - (a0.y * 0.39)), ((a0.x * 0.39) + (a0.y * 0.92))) * 2.12766;
  let v10 = @die(dot(floor(v1), vec2f(12.9898, 78.233)));
  let v14 = (fract(v1) - ((vec2f(v10, fract((v10 * 17.3))) * 0.62) + 0.19)) * 0.47;
  let v23 = fract((v10 * 5.3)) * 6.283;
  let v28 = cos(v23);
  let v30 = sin(v23);
  let v27 = vec2f(((v14.x * v28) + (v14.y * v30)), ((v14.y * v28) - (v14.x * v30)));
  v0 = (@fall(0.017, 0.034, length(vec2f((abs(v27.x) - 0.031), (v27.y * 0.52)))) * step(0.45, fract((v10 * 7.7)))) * ((v10 * 0.5) + 0.5);
  let v50 = (vec2f(((a0.x * 0.36) - (a0.y * 0.93)), ((a0.x * 0.93) + (a0.y * 0.36))) * 1.408451) + 3.93;
  let v60 = @die(dot(floor(v50), vec2f(12.9898, 78.233)));
  let v64 = (fract(v50) - ((vec2f(v60, fract((v60 * 17.3))) * 0.62) + 0.19)) * 0.71;
  let v73 = fract((v60 * 5.3)) * 6.283;
  let v78 = cos(v73);
  let v80 = sin(v73);
  let v77 = vec2f(((v64.x * v78) + (v64.y * v80)), ((v64.y * v78) - (v64.x * v80)));
  v0 = max(v0, ((@fall(0.017, 0.034, length(vec2f((abs(v77.x) - 0.031), (v77.y * 0.52)))) * step(0.45, fract((v60 * 7.7)))) * ((v60 * 0.5) + 0.5)));
  let v101 = (vec2f(((a0.x * -0.62) - (a0.y * 0.78)), ((a0.x * 0.78) + (a0.y * -0.62))) * 1.694915) + 9.17;
  let v111 = @die(dot(floor(v101), vec2f(12.9898, 78.233)));
  let v115 = (fract(v101) - ((vec2f(v111, fract((v111 * 17.3))) * 0.62) + 0.19)) * 0.59;
  let v124 = fract((v111 * 5.3)) * 6.283;
  let v129 = cos(v124);
  let v131 = sin(v124);
  let v128 = vec2f(((v115.x * v129) + (v115.y * v131)), ((v115.y * v129) - (v115.x * v131)));
  v0 = max(v0, ((@fall(0.017, 0.034, length(vec2f((abs(v128.x) - 0.031), (v128.y * 0.52)))) * step(0.45, fract((v111 * 7.7)))) * ((v111 * 0.5) + 0.5)));
  return @pock_out(v0);
}
fn @look(p: PixelIn, m: MaterialRow, wp: vec3f, eye: vec3f, sn: vec3f, ng: vec3f) -> vec3f {
  var v304 = 0.0;
  var v39 = 0.0;
  let v6 = @noise(m, wp.xz, 0.02173913, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y;
  let v9 = vec4f(sn.x, sn.y, sn.z, p.extra.y);
  let v12 = abs(v9.x) > abs(v9.z);
  let v8 = select(wp.x, wp.z, v12);
  let v15 = vec2f(v8, wp.y);
  let v16 = ng.y > 0.6;
  let v14 = select(v15, wp.xz, v16);
  let v19 = select(p.ddx_pos.x, p.ddx_pos.z, v12);
  let v20 = vec2f(v19, p.ddx_pos.y);
  let v21 = select(v20, p.ddx_pos.xz, v16);
  let v22 = select(p.ddy_pos.x, p.ddy_pos.z, v12);
  let v23 = vec2f(v22, p.ddy_pos.y);
  let v24 = select(v23, p.ddy_pos.xz, v16);
  let v18 = @noise(m, v14, 0.2, 0.31, v21, v24).z;
  let v26 = @noise(m, v14, 0.3030303, 0.17, v21, v24).z;
  let v28 = mix(ng.y, v9.y, 0.85);
  var v30 = v18;
  var v31 = v26;
  let v32 = ng.y < 0.75;
  if (v32) {
    let v33 = @noise(m, v15, 0.3030303, 0.17, v20, v23);
    let v35 = smoothstep(0.4, 0.75, ng.y);
    v30 = mix(v33.y, @noise(m, wp.xz, 0.2, 0.31, p.ddx_pos.xz, p.ddy_pos.xz).z, v35);
    v31 = mix(v33.z, @noise(m, wp.xz, 0.3030303, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).z, v35);
  }
  let v40 = v30 - 0.5;
  let v43 = v31 - 0.5;
  let v46 = v6 - 0.5;
  v39 = smoothstep(0.5, 0.9, (((v28 + (v40 * 0.16)) + (v43 * 0.3)) + (v46 * 0.24)));
  let v51 = v39 > 0.001;
  var v69 = vec3f(0.0);
  let v70 = v39 < 0.999;
  let v71 = v28 < 0.97;
  let v72 = v70 || v71;
  if (v72) {
    let v64 = (sin(((wp.x * 0.042) + (wp.z * 0.024))) * 1.9) + (sin(((wp.z * 0.055) - (wp.x * 0.028))) * 1.15);
    let v53 = (wp.y - v64) + ((v18 - 0.5) * 0.5);
    v69 = ws_tex(m, $strata, vec2f(0.5, (v53 * 0.001953125)), vec2f(0.0, (p.ddx_pos.y * 0.001953125)), vec2f(0.0, (p.ddy_pos.y * 0.001953125))).xyz;
    let v83 = wp.x + wp.z;
    let v88 = p.ddx_pos.x + p.ddx_pos.z;
    let v92 = p.ddy_pos.x + p.ddy_pos.z;
    let v98 = vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x);
    let v101 = smoothstep(0.36, 0.66, ws_tex(m, $noise, vec2f((v8 * 0.01351351), ((v64 * 0.2) + (v83 * 0.001639344))), vec2f((v19 * 0.01351351), (v88 * 0.001639344)), vec2f((v22 * 0.01351351), (v92 * 0.001639344))).y) * ((v98.w * 0.5) + 0.75);
    let v102 = v101 * 4.6;
    let v103 = v102 * 0.5;
    let v107 = v98.w - 0.5;
    let v108 = v107 * 2.6;
    v69 = mix(v69, vec3f(0.4534565, 0.2427964, 0.1390225), ((@fall((v103 - 0.5), (v103 + 0.12), abs(((v53 - 286.8) + v108))) * smoothstep(0.35, 1.3, v102)) * 0.72));
    let v116 = v101 * 3.6;
    let v117 = v116 * 0.5;
    v69 = mix(v69, vec3f(0.4534565, 0.2427964, 0.1390225), ((@fall((v117 - 0.5), (v117 + 0.12), abs(((v53 - 110.5) + v108))) * smoothstep(0.35, 1.3, v116)) * 0.72));
    let v132 = min(length((wp.xz - vec2f(92.40122, 414.6194))), length((wp.xz - vec2f(448.9734, 190.9671))));
    v69 = mix(v69, vec3f(0.6387795, 0.3111805, 0.1061561), (((@fall(18.0, 46.0, v132) * smoothstep(14.5, 17.5, v132)) * @fall(0.8, 1.15, abs(((wp.y - 35.0) + (v107 * 2.4))))) * 0.45));
    let v161 = fract(((((v53 + (sin((v8 * 0.04347826)) * 1.3)) + ((ws_tex(m, $noise, vec2f((v8 * 0.004761905), 0.43), vec2f((v19 * 0.004761905), 0.0), vec2f((v22 * 0.004761905), 0.0)).y - 0.5) * 9.0)) + (v107 * 1.1)) * 0.0212766));
    let v172 = (smoothstep(0.0, 1.0, @loud(m, wp, sn, p.dist)) * 0.75) + 0.25;
    v69 = mix(v69, mix(vec3f(0.2348953, 0.08241421, 0.09151835), vec3f(0.5234432, 0.183549, 0.04455263), (smoothstep(0.36, 0.366, v161) * @fall(0.43, 0.436, v161))), ((((smoothstep(0.3, 0.306, v161) * @fall(0.5, 0.506, v161)) * 0.62) * v172) * (((smoothstep(0.45, 0.75, (v9.x * -1.0)) * @fall(60.0, 110.0, wp.y)) * -0.9) + 1.0)));
    v69 = v69 * @tint(mix(vec3f(1.14, 1.12, 0.84), vec3f(0.84, 0.74, 1.12), smoothstep(0.2, 0.8, v98.w)), (v172 * 0.75));
    v69 = v69 * ((v107 * 0.405) + 1.0);
    v69 = v69 * (1.0 - (smoothstep(0.56, 0.78, ws_tex(m, $noise, (vec2f(v83, wp.y) * vec2f(0.04347826, 0.01111111)), (vec2f(v88, p.ddx_pos.y) * vec2f(0.04347826, 0.01111111)), (vec2f(v92, p.ddy_pos.y) * vec2f(0.04347826, 0.01111111))).y) * 0.22));
    v69 = v69 * ((v18 * 0.28) + 0.86);
  }
  var v243 = v69;
  var v244 = 0.0;
  var v246 = 0.0;
  let v247 = select(0.0, 1.0, v51) > 0.5;
  if (v247) {
    var v248 = mix(vec3f(0.2673581, 0.1390225, 0.1165758), vec3f(0.4995053, 0.183549, 0.07382777), smoothstep(40.0, 105.0, wp.y));
    v248 = mix(v248, vec3f(0.4995053, 0.1701384, 0.07805659), smoothstep(170.0, 235.0, wp.y));
    v248 = mix(v248, vec3f(0.4205079, 0.2309981, 0.1332085), smoothstep(290.0, 350.0, wp.y));
    v304 = @fall(0.82, 1.0, (length(vec2f(((wp.x - 428.0) * 0.01351351), ((wp.z - 250.0) * 0.01923077))) + (((@noise(m, wp.xz, 0.01886792, 0.29, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.36) + ((@noise(m, wp.xz, 0.09090909, 0.61, p.ddx_pos.xz, p.ddy_pos.xz).x - 0.5) * 0.1)))) * step(200.0, wp.y);
    let v336 = v304 * 0.9;
    v248 = mix(v248, vec3f(0.1767743, 0.06972708, 0.02775528), v336);
    let v338 = v248 * vec3f(0.84, 0.62, 0.5);
    v248 = mix(v248, v338, ((smoothstep(0.42, 0.66, @noise(m, wp.xz, 0.008333333, 0.37, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.45) * @fall(2500.0, 8000.0, p.dist)));
    let v345 = v248 * vec3f(1.14, 1.1, 1.02);
    v248 = mix(v248, v345, (@fall(0.3, 0.55, @noise(m, wp.xz, 0.003225806, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.55));
    v248 = v248 * vec3f(0.776, 0.752, 0.776);
    v248 = v248 * (((mix(0.5, v6, @fall(900.0, 3000.0, p.dist)) * 0.16) + (mix(0.5, v26, @fall(90.0, 360.0, p.dist)) * 0.14)) + 0.86);
    v248 = v248 * @tint(vec3f(0.72, 0.62, 0.58), (((smoothstep(0.42, 0.68, @noise(m, wp.xz, 0.02702703, 0.71, p.ddx_pos.xz, p.ddy_pos.xz).y) * 0.6) * @fall(800.0, 2600.0, p.dist)) + ((smoothstep(0.46, 0.64, @noise(m, wp.xz, 0.08, 0.23, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.4) * @fall(280.0, 900.0, p.dist))));
    v248 = v248 * ((mix(0.5, @detail(m, wp.xz, 0.02631579, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y, @fall(700.0, 2400.0, p.dist)) * 0.12) + 0.94);
    let v379 = mix(v248, v69, 0.85);
    v248 = mix(v248, v379, @fall(0.78, 0.97, v28));
    v243 = mix(v69, v248, v39);
    let v383 = wp.xz * 0.002;
    let v384 = p.ddx_pos.xz * 0.002;
    let v385 = p.ddy_pos.xz * 0.002;
    let v386 = vec4f(ws_tex(m, $roads, v383, v384, v385).r, ws_tex(m, $roadHeight, v383, v384, v385).r, ws_tex(m, $roadMiddle, v383, v384, v385).r, 1.0);
    let v392 = (v386.x * step(abs((wp.y - (v386.y * 512.0))), 8.0)) * v39;
    let v400 = v392 * (((step(0.0, wp.x) * step(wp.x, 500.0)) * step(0.0, wp.z)) * step(wp.z, 500.0));
    let v403 = v26 - 0.5;
    v244 = smoothstep(0.08, 0.8, ((v400 + (v46 * 0.5)) + (v403 * 0.2))) * step(0.01, v400);
    var v409 = 0.0;
    var v410 = 0.0;
    var v411 = vec2f(0.0);
    let v412 = v244 > 0.001;
    if (v412) {
      let v413 = @noise(m, wp.xz, 0.5263158, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y;
      let v415 = v304 * 0.7;
      let v420 = v244 * 0.72;
      v243 = mix(v243, (mix(vec3f(0.5234432, 0.2758328, 0.1572807), vec3f(0.1767743, 0.06972708, 0.02775528), v415) * ((v413 * 0.34) + 0.8)), v420);
      let v428 = wp.xz - vec2f(228.0, 88.0);
      let v434 = exp(((v428.y * v428.y) * -0.01111111)) * step(abs(v428.x), 14.0);
      v410 = (((v386.z - 0.5) * 12.0) + ((@noise(m, wp.xz, 0.03448276, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x - 0.5) * 0.5)) + (v434 * 2.5);
      let v438 = (wp.xz + vec2f(0.8, 0.0)) * 0.002;
      let v439 = vec4f(ws_tex(m, $roads, v438, v384, v385).r, ws_tex(m, $roadHeight, v438, v384, v385).r, ws_tex(m, $roadMiddle, v438, v384, v385).r, 1.0);
      let v441 = (wp.xz + vec2f(-0.8, 0.0)) * 0.002;
      let v442 = vec4f(ws_tex(m, $roads, v441, v384, v385).r, ws_tex(m, $roadHeight, v441, v384, v385).r, ws_tex(m, $roadMiddle, v441, v384, v385).r, 1.0);
      let v445 = (wp.xz + vec2f(0.0, 0.8)) * 0.002;
      let v446 = vec4f(ws_tex(m, $roads, v445, v384, v385).r, ws_tex(m, $roadHeight, v445, v384, v385).r, ws_tex(m, $roadMiddle, v445, v384, v385).r, 1.0);
      let v448 = (wp.xz + vec2f(0.0, -0.8)) * 0.002;
      let v449 = vec4f(ws_tex(m, $roads, v448, v384, v385).r, ws_tex(m, $roadHeight, v448, v384, v385).r, ws_tex(m, $roadMiddle, v448, v384, v385).r, 1.0);
      v411 = vec2f((v439.z - v442.z), (v446.z - v449.z));
      let v453 = v244 * step(0.03, v386.z);
      let v459 = length(v411);
      v409 = (v453 * step(0.03, min(min(v439.z, v442.z), min(v446.z, v449.z)))) * @fall(1.5, 2.4, (v459 * 7.5));
      let v463 = v409;
      let v464 = v463 > 0.001;
      if (v464) {
        let v465 = abs(v410);
        let v467 = abs((v465 - 0.74));
        let v471 = @noise(m, wp.xz, 0.5882353, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z * 0.3;
        let v481 = smoothstep(0.3, 0.62, (@noise(m, wp.xz, 0.1639344, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y + v471)) * (1.0 - (smoothstep(0.42, 0.6, ((@noise(m, wp.xz, 0.4347826, 0.71, p.ddx_pos.xz, p.ddy_pos.xz).x * 0.7) + (v413 * 0.3))) * 0.85));
        let v486 = v410 + ((@noise(m, wp.xz, 0.05882353, 0.4, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.9);
        v243 = v243 * ((1.0 - (v463 * ((max((@fall(0.04, 0.2, v467) * v481), (((@fall(0.04, 0.17, abs((abs((abs(v486) - 2.7)) - 0.74))) * smoothstep(0.36, 0.66, (@noise(m, wp.xz, 0.1369863, 0.31, p.ddx_pos.xz, p.ddy_pos.xz).y + v471))) * 0.8) * (1.0 - v434))) * 0.36) + ((@fall(0.15, 0.5, v465) * v413) * 0.1)))) + ((v463 * (@fall(0.06, 0.2, abs((v467 - 0.36))) * v481)) * 0.12));
      }
      let v516 = p.dist < 70.0;
      if (v516) {
        let v519 = @fall(0.37, 0.43, @detail(m, wp.xz, 0.2439024, 0.53, p.ddx_pos.xz, p.ddy_pos.xz).z) * v244;
        v243 = v243 * (1.0 - ((v519 * @fall(25.0, 70.0, p.dist)) * 0.3));
      }
    }
    let v528 = (1.0 - abs(((vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x).z * 255.0) - 1.0))) + (v403 * 0.5);
    let v537 = v528 > 0.07;
    if (v537) {
      let v538 = v304 * 0.75;
      let v551 = v39 * ((smoothstep(0.7, 0.95, v28) * 0.7) + 0.3);
      v243 = mix(v243, (mix(vec3f(0.4423229, 0.2195197, 0.1061561), vec3f(0.1767743, 0.06972708, 0.02775528), v538) * ((v26 * 0.26) + 0.86)), (smoothstep(0.32, 0.68, (v528 + ((@noise(m, wp.xz, 0.1111111, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.5))) * v551));
    }
    let v554 = wp.y < 10.8;
    if (v554) {
      let v562 = @fall(8.5, 10.8, wp.y) * v39;
      v243 = mix(v243, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v26 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), v562);
    }
    let v571 = 1.0 - v244;
    let v575 = smoothstep(0.02, 0.2, v39);
    v246 = (max(@fall(0.84, 0.93, mix(v28, ng.y, 0.65)), (((@fall(0.85, 0.94, v28) * smoothstep(0.55, 0.7, ng.y)) * v571) * 0.9)) * v575) * smoothstep(0.05, 0.3, p.extra.z);
  }
  if (v247) {
    let v580 = ng.y > 0.55;
    if (v580) {
      let v584 = v244 * 0.62;
      let v586 = smoothstep(0.35, 0.6, @noise(m, wp.xz, 0.05882353, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).x);
      var v591 = vec4f(0.0);
      let v592 = p.dist < 170.0;
      if (v592) {
        let v589 = @fall(50.0, 170.0, p.dist);
        let v593 = @detail(m, wp.xz, 0.1428571, 0.13, p.ddx_pos.xz, p.ddy_pos.xz);
        let v605 = ((((((v593.y - 0.5) * 0.1) + ((@detail(m, wp.xz, 0.04347826, 0.57, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.1)) - (v593.x * 0.035)) * 2.4) * v589) * v39;
        v243 = v243 * ((v605 * smoothstep(0.55, 0.8, ng.y)) + 1.0);
        let v611 = @detail(m, wp.xz, 0.04761905, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v615 = abs(v611);
        let v623 = abs((ws_tex(m, $detail, (((wp.xz * 0.04761905) + 0.63) + vec2f(-0.003486302, 0.001961045)), (p.ddx_pos.xz * 0.04761905), (p.ddy_pos.xz * 0.04761905)).z - 0.5));
        v591 = (vec4f(smoothstep(0.06, 0.12, v611), smoothstep(0.06, 0.12, (v611 * -1.0)), max((v615 - v623), 0.0), max((v623 - v615), 0.0)) * ((v586 * 0.85) + 0.15)) * v589;
      }
      let v633 = v28 > 0.8;
      let v634 = p.dist < 420.0;
      let v635 = v633 && v634;
      if (v635) {
        let v638 = @detail(m, wp.xz, 0.125, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v642 = abs(v638);
        let v649 = abs((ws_tex(m, $detail, ((wp.xz * 0.125) + vec2f(-0.004357878, 0.002451306)), (p.ddx_pos.xz * 0.125), (p.ddy_pos.xz * 0.125)).z - 0.5));
        let v658 = (vec4f(smoothstep(0.06, 0.12, v638), smoothstep(0.06, 0.12, (v638 * -1.0)), max((v642 - v649), 0.0), max((v649 - v642), 0.0)) * ((v586 * 0.75) + 0.25)) + v591;
        let v660 = @detail(m, wp.xz, 0.1960784, 0.27, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v664 = abs(v660);
        let v672 = abs((ws_tex(m, $detail, (((wp.xz * 0.1960784) + 0.27) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.1960784), (p.ddy_pos.xz * 0.1960784)).z - 0.5));
        var v636 = v658 + (vec4f(smoothstep(0.06, 0.12, v660), smoothstep(0.06, 0.12, (v660 * -1.0)), max((v664 - v672), 0.0), max((v672 - v664), 0.0)) * v586);
        let v680 = @fall(14.0, 60.0, p.dist) * smoothstep(6.0, 11.0, p.dist);
        let v683 = v680 > 0.001;
        if (v683) {
          let v685 = @detail(m, wp.xz, 0.3703704, 0.41, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
          let v689 = abs(v685);
          let v697 = abs((ws_tex(m, $detail, (((wp.xz * 0.3703704) + 0.41) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.3703704), (p.ddy_pos.xz * 0.3703704)).z - 0.5));
          v636 = v636 + (vec4f(smoothstep(0.06, 0.12, v685), smoothstep(0.06, 0.12, (v685 * -1.0)), max((v689 - v697), 0.0), max((v697 - v689), 0.0)) * v680);
        }
        let v705 = v246 * 0.85;
        let v708 = ((1.0 - v584) * (1.0 - v705)) * v39;
        let v713 = v304 * 0.85;
        v636 = v636 * (((((v708 * smoothstep(0.8, 0.93, v28)) * smoothstep(0.55, 0.8, ng.y)) * (1.0 - v713)) * 1.6) * @fall(252.0, 420.0, p.dist));
        let v720 = dot(v243, vec3f(0.3, 0.5, 0.2));
        let v724 = v243 * 1.22;
        let v725 = v244 * 0.75;
        let v727 = clamp(v636.x, 0.0, 1.0);
        v243 = mix(v243, mix(((vec3f(v720) * vec3f(1.12, 1.04, 0.96)) + 0.03), v724, v725), (v727 * 0.7));
        let v730 = clamp(v636.y, 0.0, 1.0);
        v243 = v243 * (1.0 - (v730 * 0.25));
        let v734 = clamp(v636.z, 0.0, 0.5);
        let v737 = clamp(v636.w, 0.0, 0.5);
        v243 = v243 * ((1.0 + (v734 * 0.9)) - (v737 * 0.9));
      }
    }
    let v743 = v39 * smoothstep(0.62, 0.86, v9.y);
    let v744 = 1.0 - v246;
    let v750 = v304 * (v743 * v744);
    let v751 = v750 > 0.01;
    if (v751) {
      let v746 = @fall(12.0, 48.0, p.dist);
      let v752 = v750;
      v243 = v243 * @tint(vec3f(0.6, 0.55, 0.56), (smoothstep(0.5, 0.64, @noise(m, wp.xz, 0.04761905, 0.77, p.ddx_pos.xz, p.ddy_pos.xz).y) * v752));
      let v761 = @pock(m, wp.xz).a;
      v243 = v243 * @tint(vec3f(0.55, 0.48, 0.52), ((v761 * v752) * v746));
      v243 = v243 * ((((max((@pock(m, (wp.xz + vec2f(-0.01743151, 0.009805225))).a - v761), 0.0) * v752) * v746) * 0.4) + 1.0);
      let v775 = smoothstep(0.42, 0.62, @noise(m, wp.xz, 0.07692308, 0.05, p.ddx_pos.xz, p.ddy_pos.xz).x);
      var v778 = 0.0;
      let v779 = wp.xz * 5.882353;
      let v781 = fract((sin(dot(floor(v779), vec2f(39.346, 11.135))) * 24634.63));
      let v787 = (fract(v779) - ((fract((v781 * 3.7)) * 0.3) + 0.35)) * 0.17;
      let v796 = (p.dist * 0.0006) + 0.0024;
      let v797 = v796 * 2.0;
      let v799 = (v781 * 1.5) + 0.4;
      let v800 = cos(v799);
      let v802 = sin(v799);
      v778 = (@fall(v796, v797, abs((((v787.y * v800) - (v787.x * v802)) + ((v781 - 0.5) * 0.08)))) * @fall(0.0442, 0.0578, abs(((v787.x * v800) + (v787.y * v802))))) * step(0.4, fract((v781 * 9.1)));
      let v820 = (wp.xz * 4.347826) + 6.85;
      let v823 = fract((sin(dot(floor(v820), vec2f(39.346, 11.135))) * 24634.63));
      let v829 = (fract(v820) - ((fract((v823 * 3.7)) * 0.3) + 0.35)) * 0.23;
      let v838 = (v823 * 1.5) + 1.7;
      let v839 = cos(v838);
      let v841 = sin(v838);
      v778 = max(v778, ((@fall(v796, v797, abs((((v829.y * v839) - (v829.x * v841)) + ((v823 - 0.5) * 0.08)))) * @fall(0.0598, 0.0782, abs(((v829.x * v839) + (v829.y * v841))))) * step(0.4, fract((v823 * 9.1)))));
      let v860 = (wp.xz * 3.448276) + 12.33;
      let v863 = fract((sin(dot(floor(v860), vec2f(39.346, 11.135))) * 24634.63));
      let v869 = (fract(v860) - ((fract((v863 * 3.7)) * 0.3) + 0.35)) * 0.29;
      let v878 = (v863 * 1.5) + 2.6;
      let v879 = cos(v878);
      let v881 = sin(v878);
      v778 = max(v778, ((@fall(v796, v797, abs((((v869.y * v879) - (v869.x * v881)) + ((v863 - 0.5) * 0.08)))) * @fall(0.0754, 0.0986, abs(((v869.x * v879) + (v869.y * v881))))) * step(0.4, fract((v863 * 9.1)))));
      let v900 = (wp.xz * 4.761905) + 17.81;
      let v903 = fract((sin(dot(floor(v900), vec2f(39.346, 11.135))) * 24634.63));
      let v909 = (fract(v900) - ((fract((v903 * 3.7)) * 0.3) + 0.35)) * 0.21;
      let v918 = (v903 * 1.5) + 3.4;
      let v919 = cos(v918);
      let v921 = sin(v918);
      v778 = max(v778, ((@fall(v796, v797, abs((((v909.y * v919) - (v909.x * v921)) + ((v903 - 0.5) * 0.08)))) * @fall(0.0546, 0.0714, abs(((v909.x * v919) + (v909.y * v921))))) * step(0.4, fract((v903 * 9.1)))));
      let v940 = v778 * v775;
      let v942 = @fall(7.0, 24.0, p.dist);
      v243 = mix(v243, vec3f(0.7667436, 0.4647411, 0.1165758), (((v940 * v752) * v942) * 0.9));
      v243 = mix(v243, vec3f(0.5234432, 0.2758328, 0.07382777), (((v775 * v752) * (1.0 - (v942 * 0.65))) * 0.4));
    }
  }
  let v952 = wp.y < 10.8;
  if (v952) {
    let v960 = 1.0 - v39;
    v243 = mix(v243, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v26 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), (@fall(8.5, 10.8, wp.y) * v960));
  }
  let v966 = v39 * 0.85;
  let v970 = normalize(mix(ng, v9.xyz, v966));
  var v971 = vec3f(0.0);
  let v975 = (v970.y * 0.5) + 0.5;
  var v973 = mix(vec3f(0.7, 0.31, 0.23), vec3f(0.62, 0.41, 0.54), ((v975 * v975) * ((v975 * -2.0) + 3.0)));
  var v981 = 0.0;
  var v984 = vec3f(1.0);
  let v986 = normalize(v9.xyz);
  let v988 = length((wp - eye));
  let v990 = smoothstep(45.0, 170.0, v988) * 0.4;
  let v992 = normalize(mix(v970, v986, v990));
  let v985 = dot(v992, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v995 = dot(v970, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v1003 = @fall(0.5, 0.85, v970.y);
  v971 = ((vec3f(5.3, 3.1, 1.28) * v9.w) * mix(clamp((max(v995, 0.0) / max(dot(v986, vec3f(-0.9800037, 0.1960007, -0.03430013)), 0.12)), 0.0, 2.0), 1.0, v990)) * v1003;
  v981 = smoothstep(-0.15, 0.8, v985);
  v973 = v973 * @tint(vec3f(0.48, 0.56, 0.78), (v1003 * @fall(-0.35, 0.25, v985)));
  let v1012 = @fall(80.0, 150.0, wp.y);
  v984 = @tint(vec3f(0.22, 0.62, 1.6), ((v1003 * @fall(-0.2, 0.45, v985)) * v1012));
  v973 = v973 * v984;
  let v1019 = normalize(mix(v970, v986, (v990 * 0.6)));
  let v1028 = vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x);
  let v1029 = v1028.w - 0.5;
  let v1016 = max(dot(v1019, vec3f(0.9, 0.12, 0.42)), (dot(v1019, vec3f(0.42, -0.1, 0.9)) * @fall(40.0, 60.0, length((wp.xz - vec2f(256.0, 186.0)))))) + (v1029 * 0.3);
  v971 = v971 + ((mix((vec3f(1.7, 1.25, 1.15) * smoothstep(0.44, 0.72, v1016)), vec3f(3.3, 2.3, 1.35), smoothstep(0.72, 0.98, v1016)) * ((v1029 * 1.1) + 1.0)) * ((v1003 * v1012) * smoothstep(0.0, 0.12, p.extra.z)));
  v973 = v973 * (((dot(v992, vec3f(-0.2, 0.25, -0.95)) * v1003) * 0.6) + 1.0);
  let v1052 = (dot(v970, vec3f(-0.8197172, 0.3397925, 0.4610909)) * 0.5) + 0.5;
  var v1049 = mix(vec3f(0.34, 0.2, 0.36), vec3f(1.5, 0.76, 0.52), (v1052 * v1052));
  v1049 = mix(vec3f(0.24, 0.17, 0.38), vec3f(2.4, 1.36, 0.74), v981);
  let v1056 = smoothstep(0.0, 0.1, p.extra.z);
  let v1057 = 1.0 - p.extra.z;
  let v1061 = (((v1056 * v1057) * v1057) * 5.5) * v984;
  v1049 = v1049 * v1061;
  let v1066 = (dot(v970, vec3f(0.62, -0.45, 0.64)) * 0.5) + 0.5;
  let v1074 = v973 * (p.extra.z + ((v1056 * 0.5) * v1057));
  v971 = v971 + (((v1074 + vec3f(0.01, 0.009, 0.016)) + (mix(vec3f(0.05, 0.03, 0.13), vec3f(0.12, 0.095, 0.21), (v1066 * v1066)) * (1.0 - v1056))) * 1.8);
  v971 = v971 + v1049;
  let v1080 = vec3f(0.03637973, 0.01774621, 0.012866) * v984;
  v971 = v971 + v1080;
  var v1082 = vec3f(0.0);
  let v1083 = max(dot(v970, vec3f(-0.8443419, 0.2480254, 0.4749423)), 0.0) * smoothstep(0.0, 0.03, p.extra.z);
  let v1088 = v1083 > 0.0;
  if (v1088) {
    let v1107 = (wp.xz + (vec2f(-3.404255, 1.914894) * (700.0 - wp.y))) * 0.003846154;
    v1082 = (((((((vec3f(0.6, 0.7, 1.1) * mix(1.0, 0.45, smoothstep(0.5, 0.85, p.extra.z))) * (1.0 - p.sun)) * p.extra.w) + p.sun) * @tint(vec3f(0.22, 0.6, 1.5), ((@fall(0.15, 0.65, v995) * @fall(0.35, 0.7, v970.y)) * v1012))) * vec3f(4.6895, 3.1295, 1.992)) * v1083) * (1.0 - (mix(0.22, smoothstep(0.52, 0.68, ws_tex(m, $cloud, ((vec2f(dot(v1107, vec2f(-0.8715755, 0.4902612)), dot(v1107, vec2f(-0.4902612, -0.8715755))) * vec2f(0.42, 0.6)) + vec2f((p.time * 0.006), 0.31)), vec2f(0.0), vec2f(0.0)).x), @fall(150.0, 240.0, v988)) * 0.5));
  }
  let v1122 = v243.xyz;
  let v1123 = v971 * v1028.x;
  let v1125 = (v1123 + p.col.rgb) + v1082;
  return v1122 * v1125;
}` },
  slabs: { textures: ["cloud","detail","noise","strata"], code: `fn @noise(m: MaterialRow, q: vec2f, s: f32, o: f32, x: vec2f, y: vec2f) -> vec4f { return ws_tex(m, $noise, q * s + o, x * s, y * s); }
fn @fall(a: f32, b: f32, x: f32) -> f32 { return 1.0 - smoothstep(a, b, x); }
fn @tint(c: vec3f, k: f32) -> vec3f { return (c - 1.0) * k + 1.0; }
fn @detail(m: MaterialRow, q: vec2f, s: f32, o: f32, x: vec2f, y: vec2f) -> vec4f { return ws_tex(m, $detail, q * s + o, x * s, y * s); }
fn @die(x: f32) -> f32 { return fract(sin(x) * 43758.5453); }
struct @stone_out { a: f32, b: f32, c: vec2f, d: f32 }
fn @stone(m: MaterialRow, a0: vec2f, a1: vec2f, a2: f32, a3: f32, a4: f32, a5: f32, a6: f32) -> @stone_out {
  let v0 = vec2f(((a0.x * a3) - (a0.y * a4)), ((a0.x * a4) + (a0.y * a3))) / a2;
  let v9 = floor(v0.y);
  let v11 = v0.x + @die(((v9 * 12.9898) + ((a5 + 5.0) * 37.719)));
  let v18 = floor(v11);
  let v23 = (v18 * 12.9898) + (v9 * 78.233);
  let v20 = @die((v23 + (a5 * 37.719)));
  let v27 = @die((v23 + ((a5 + 1.0) * 37.719)));
  let v32 = @die((v23 + ((a5 + 2.0) * 37.719)));
  let v37 = (v20 * 0.24) + 0.2;
  let v40 = (vec2f((v11 - v18), (v0.y - v9)) - 0.5) - ((vec2f(v27, v32) - 0.5) * (0.96 - (v37 * 2.0)));
  let v52 = v27 * 6.283;
  let v51 = cos(v52);
  let v54 = sin(v52);
  let v56 = vec2f(((v40.x * v51) + (v40.y * v54)), ((v40.y * v51) - (v40.x * v54)));
  let v73 = v40 + (vec2f(((a1.x * a3) - (a1.y * a4)), ((a1.x * a4) + (a1.y * a3))) * 0.11);
  let v64 = vec2f(((v73.x * v51) + (v73.y * v54)), ((v73.y * v51) - (v73.x * v54)));
  var v81 = vec3f(-9.0, 0.0, 0.0);
  var v82 = -9.0;
  let v85 = v20 * 5.0;
  let v83 = v37 * ((fract(((v32 * 3.7) + v85)) * 0.42) + 0.58);
  let v91 = dot(v56, vec2f(0.9800666, 0.1986693)) / v83;
  let v95 = v91 > -9.0;
  v81 = select(vec3f(-9.0, 0.0, 0.0), vec3f(v91, 0.9800666, 0.1986693), v95);
  v82 = max(-9.0, (dot(v64, vec2f(0.9800666, 0.1986693)) / v83));
  let v100 = v37 * ((fract(((v32 * 6.0) + v85)) * 0.42) + 0.58);
  let v107 = dot(v56, vec2f(0.5763019, 0.8172369)) / v100;
  let v111 = v107 > v81.x;
  v81 = select(v81, vec3f(v107, 0.5763019, 0.8172369), v111);
  v82 = max(v82, (dot(v64, vec2f(0.5763019, 0.8172369)) / v100));
  let v116 = v37 * ((fract(((v32 * 8.3) + v85)) * 0.42) + 0.58);
  let v123 = dot(v56, vec2f(-0.8636185, 0.5041459)) / v116;
  let v127 = v123 > v81.x;
  v81 = select(v81, vec3f(v123, -0.8636185, 0.5041459), v127);
  v82 = max(v82, (dot(v64, vec2f(-0.8636185, 0.5041459)) / v116));
  let v132 = v37 * ((fract(((v32 * 10.6) + v85)) * 0.42) + 0.58);
  let v139 = dot(v56, vec2f(-0.5585104, -0.8294975)) / v132;
  let v143 = v139 > v81.x;
  v81 = select(v81, vec3f(v139, -0.5585104, -0.8294975), v143);
  v82 = max(v82, (dot(v64, vec2f(-0.5585104, -0.8294975)) / v132));
  let v148 = v37 * ((fract(((v32 * 12.9) + v85)) * 0.42) + 0.58);
  let v155 = dot(v56, vec2f(0.06396732, -0.997952)) / v148;
  let v159 = v155 > v81.x;
  v81 = select(v81, vec3f(v155, 0.06396732, -0.997952), v159);
  v82 = max(v82, (dot(v64, vec2f(0.06396732, -0.997952)) / v148));
  let v164 = step(fract((v20 * 7.3)), a6);
  let v169 = @fall(0.96, 1.03, v81.x);
  let v168 = v164 * v169;
  let v171 = (fract(((v32 * 5.3) + v27)) * 0.56) + 0.3;
  let v177 = smoothstep((v171 - 0.03), (v171 + 0.03), v81.x);
  let v185 = v81.y * v51;
  let v186 = v81.z * v54;
  let v188 = v81.y * v54;
  let v189 = v81.z * v51;
  let v181 = mix(((vec2f(v20, v32) - 0.5) * 0.6), (vec2f((v185 - v186), (v188 + v189)) * ((v171 * 0.55) + 0.25)), v177);
  let v203 = @fall(0.85, 1.15, v82);
  return @stone_out(v168, v27, vec2f(((v181.x * a3) + (v181.y * a4)), ((v181.y * a3) - (v181.x * a4))), ((v164 * v203) * (1.0 - v168)));
}
fn @look(p: PixelIn, m: MaterialRow, wp: vec3f, eye: vec3f, sn: vec3f, ng: vec3f) -> vec3f {
  var v332 = 0.0;
  var v326 = 0.0;
  var v294 = 0.0;
  var v39 = 0.0;
  let v6 = @noise(m, wp.xz, 0.02173913, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y;
  let v9 = vec4f(sn.x, sn.y, sn.z, p.extra.y);
  let v12 = abs(v9.x) > abs(v9.z);
  let v8 = select(wp.x, wp.z, v12);
  let v15 = vec2f(v8, wp.y);
  let v16 = ng.y > 0.6;
  let v14 = select(v15, wp.xz, v16);
  let v19 = select(p.ddx_pos.x, p.ddx_pos.z, v12);
  let v20 = vec2f(v19, p.ddx_pos.y);
  let v21 = select(v20, p.ddx_pos.xz, v16);
  let v22 = select(p.ddy_pos.x, p.ddy_pos.z, v12);
  let v23 = vec2f(v22, p.ddy_pos.y);
  let v24 = select(v23, p.ddy_pos.xz, v16);
  let v18 = @noise(m, v14, 0.2, 0.31, v21, v24).z;
  let v26 = @noise(m, v14, 0.3030303, 0.17, v21, v24).z;
  let v28 = mix(ng.y, v9.y, 0.85);
  var v30 = v18;
  var v31 = v26;
  let v32 = ng.y < 0.75;
  if (v32) {
    let v33 = @noise(m, v15, 0.3030303, 0.17, v20, v23);
    let v35 = smoothstep(0.4, 0.75, ng.y);
    v30 = mix(v33.y, @noise(m, wp.xz, 0.2, 0.31, p.ddx_pos.xz, p.ddy_pos.xz).z, v35);
    v31 = mix(v33.z, @noise(m, wp.xz, 0.3030303, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).z, v35);
  }
  let v40 = v30 - 0.5;
  let v43 = v31 - 0.5;
  v39 = smoothstep(0.5, 0.9, (((v28 + (v40 * 0.16)) + (v43 * 0.3)) + ((v6 - 0.5) * 0.24)));
  let v51 = v39 > 0.001;
  var v69 = vec3f(0.0);
  let v70 = v39 < 0.999;
  let v71 = v28 < 0.97;
  let v72 = v70 || v71;
  if (v72) {
    let v64 = (sin(((wp.x * 0.042) + (wp.z * 0.024))) * 1.9) + (sin(((wp.z * 0.055) - (wp.x * 0.028))) * 1.15);
    let v53 = (wp.y - v64) + ((v18 - 0.5) * 0.5);
    v69 = ws_tex(m, $strata, vec2f(0.5, (v53 * 0.001953125)), vec2f(0.0, (p.ddx_pos.y * 0.001953125)), vec2f(0.0, (p.ddy_pos.y * 0.001953125))).xyz;
    let v83 = wp.x + wp.z;
    let v88 = p.ddx_pos.x + p.ddx_pos.z;
    let v92 = p.ddy_pos.x + p.ddy_pos.z;
    let v98 = vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x);
    let v101 = smoothstep(0.36, 0.66, ws_tex(m, $noise, vec2f((v8 * 0.01351351), ((v64 * 0.2) + (v83 * 0.001639344))), vec2f((v19 * 0.01351351), (v88 * 0.001639344)), vec2f((v22 * 0.01351351), (v92 * 0.001639344))).y) * ((v98.w * 0.5) + 0.75);
    let v102 = v101 * 4.6;
    let v103 = v102 * 0.5;
    let v107 = v98.w - 0.5;
    let v108 = v107 * 2.6;
    v69 = mix(v69, vec3f(0.4534565, 0.2427964, 0.1390225), ((@fall((v103 - 0.5), (v103 + 0.12), abs(((v53 - 286.8) + v108))) * smoothstep(0.35, 1.3, v102)) * 0.72));
    let v116 = v101 * 3.6;
    let v117 = v116 * 0.5;
    v69 = mix(v69, vec3f(0.4534565, 0.2427964, 0.1390225), ((@fall((v117 - 0.5), (v117 + 0.12), abs(((v53 - 110.5) + v108))) * smoothstep(0.35, 1.3, v116)) * 0.72));
    let v132 = min(length((wp.xz - vec2f(92.40122, 414.6194))), length((wp.xz - vec2f(448.9734, 190.9671))));
    v69 = mix(v69, vec3f(0.6387795, 0.3111805, 0.1061561), (((@fall(18.0, 46.0, v132) * smoothstep(14.5, 17.5, v132)) * @fall(0.8, 1.15, abs(((wp.y - 35.0) + (v107 * 2.4))))) * 0.45));
    let v161 = fract(((((v53 + (sin((v8 * 0.04347826)) * 1.3)) + ((ws_tex(m, $noise, vec2f((v8 * 0.004761905), 0.43), vec2f((v19 * 0.004761905), 0.0), vec2f((v22 * 0.004761905), 0.0)).y - 0.5) * 9.0)) + (v107 * 1.1)) * 0.0212766));
    let v172 = (smoothstep(0.0, 1.0, @loud(m, wp, sn, p.dist)) * 0.75) + 0.25;
    v69 = mix(v69, mix(vec3f(0.2348953, 0.08241421, 0.09151835), vec3f(0.5234432, 0.183549, 0.04455263), (smoothstep(0.36, 0.366, v161) * @fall(0.43, 0.436, v161))), ((((smoothstep(0.3, 0.306, v161) * @fall(0.5, 0.506, v161)) * 0.62) * v172) * (((smoothstep(0.45, 0.75, (v9.x * -1.0)) * @fall(60.0, 110.0, wp.y)) * -0.9) + 1.0)));
    v69 = v69 * @tint(mix(vec3f(1.14, 1.12, 0.84), vec3f(0.84, 0.74, 1.12), smoothstep(0.2, 0.8, v98.w)), (v172 * 0.75));
    v69 = v69 * ((v107 * 0.405) + 1.0);
    v69 = v69 * (1.0 - (smoothstep(0.56, 0.78, ws_tex(m, $noise, (vec2f(v83, wp.y) * vec2f(0.04347826, 0.01111111)), (vec2f(v88, p.ddx_pos.y) * vec2f(0.04347826, 0.01111111)), (vec2f(v92, p.ddy_pos.y) * vec2f(0.04347826, 0.01111111))).y) * 0.22));
    v69 = v69 * ((v18 * 0.28) + 0.86);
  }
  var v243 = v69;
  var v246 = 0.0;
  let v247 = select(0.0, 1.0, v51) > 0.5;
  if (v247) {
    var v248 = mix(vec3f(0.2673581, 0.1390225, 0.1165758), vec3f(0.4995053, 0.183549, 0.07382777), smoothstep(40.0, 105.0, wp.y));
    v248 = mix(v248, vec3f(0.4995053, 0.1701384, 0.07805659), smoothstep(170.0, 235.0, wp.y));
    v248 = mix(v248, vec3f(0.4205079, 0.2309981, 0.1332085), smoothstep(290.0, 350.0, wp.y));
    let v255 = ((@noise(m, wp.xz, 0.01886792, 0.29, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.36) + ((@noise(m, wp.xz, 0.09090909, 0.61, p.ddx_pos.xz, p.ddy_pos.xz).x - 0.5) * 0.1);
    v294 = @fall(0.82, 1.0, (length(vec2f(((wp.x - 442.0) * 0.01190476), ((wp.z - 48.0) * 0.01351351))) + v255)) * step(200.0, wp.y);
    v326 = smoothstep(296.0, 312.0, wp.y) * smoothstep(330.0, 372.0, (wp.z + (v255 * 90.0)));
    v332 = @fall(30.0, 38.0, wp.y) * smoothstep(0.12, 0.3, p.extra.z);
    let v336 = v294 * 0.9;
    let v337 = mix(v248, vec3f(0.5604992, 0.2195197, 0.1275298), v336);
    let v338 = v332 * 0.9;
    let v340 = v326 * 0.9;
    v248 = mix(mix(v337, vec3f(0.2427964, 0.1975164, 0.1636407), v338), vec3f(0.4761773, 0.3203815, 0.2047101), v340);
    let v342 = v248 * vec3f(0.84, 0.62, 0.5);
    v248 = mix(v248, v342, ((smoothstep(0.42, 0.66, @noise(m, wp.xz, 0.008333333, 0.37, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.45) * @fall(2500.0, 8000.0, p.dist)));
    let v349 = v248 * vec3f(1.14, 1.1, 1.02);
    v248 = mix(v248, v349, (@fall(0.3, 0.55, @noise(m, wp.xz, 0.003225806, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.55));
    v248 = v248 * vec3f(0.776, 0.752, 0.776);
    v248 = v248 * (((mix(0.5, v6, @fall(900.0, 3000.0, p.dist)) * 0.16) + (mix(0.5, v26, @fall(90.0, 360.0, p.dist)) * 0.14)) + 0.86);
    v248 = v248 * @tint(vec3f(0.72, 0.62, 0.58), (((smoothstep(0.42, 0.68, @noise(m, wp.xz, 0.02702703, 0.71, p.ddx_pos.xz, p.ddy_pos.xz).y) * 0.6) * @fall(800.0, 2600.0, p.dist)) + ((smoothstep(0.46, 0.64, @noise(m, wp.xz, 0.08, 0.23, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.4) * @fall(280.0, 900.0, p.dist))));
    v248 = v248 * ((mix(0.5, @detail(m, wp.xz, 0.02631579, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y, @fall(700.0, 2400.0, p.dist)) * 0.12) + 0.94);
    let v383 = mix(v248, v69, 0.85);
    v248 = mix(v248, v383, @fall(0.78, 0.97, v28));
    v243 = mix(v69, v248, v39);
    let v391 = (1.0 - abs(((vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x).z * 255.0) - 1.0))) + ((v26 - 0.5) * 0.5);
    let v401 = v391 > 0.07;
    if (v401) {
      let v402 = v294 * 0.75;
      let v404 = v332 * 0.75;
      let v406 = v326 * 0.75;
      let v419 = v39 * ((smoothstep(0.7, 0.95, v28) * 0.7) + 0.3);
      v243 = mix(v243, (mix(mix(mix(vec3f(0.4423229, 0.2195197, 0.1061561), vec3f(0.5604992, 0.2195197, 0.1275298), v402), vec3f(0.2427964, 0.1975164, 0.1636407), v404), vec3f(0.4761773, 0.3203815, 0.2047101), v406) * ((v26 * 0.26) + 0.86)), (smoothstep(0.32, 0.68, (v391 + ((@noise(m, wp.xz, 0.1111111, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.5))) * v419));
    }
    let v422 = wp.y < 10.8;
    if (v422) {
      let v430 = @fall(8.5, 10.8, wp.y) * v39;
      v243 = mix(v243, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v26 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), v430);
    }
    let v441 = smoothstep(0.02, 0.2, v39);
    v246 = (max(@fall(0.84, 0.93, mix(v28, ng.y, 0.65)), ((@fall(0.85, 0.94, v28) * smoothstep(0.55, 0.7, ng.y)) * 0.9)) * v441) * smoothstep(0.05, 0.3, p.extra.z);
  }
  if (v247) {
    let v446 = ng.y > 0.55;
    if (v446) {
      let v450 = smoothstep(0.35, 0.6, @noise(m, wp.xz, 0.05882353, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).x);
      var v455 = vec4f(0.0);
      let v456 = p.dist < 170.0;
      if (v456) {
        let v453 = @fall(50.0, 170.0, p.dist);
        let v457 = @detail(m, wp.xz, 0.1428571, 0.13, p.ddx_pos.xz, p.ddy_pos.xz);
        let v469 = ((((((v457.y - 0.5) * 0.1) + ((@detail(m, wp.xz, 0.04347826, 0.57, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.1)) - (v457.x * 0.035)) * 2.4) * v453) * v39;
        v243 = v243 * ((v469 * smoothstep(0.55, 0.8, ng.y)) + 1.0);
        let v475 = @detail(m, wp.xz, 0.04761905, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v479 = abs(v475);
        let v487 = abs((ws_tex(m, $detail, (((wp.xz * 0.04761905) + 0.63) + vec2f(-0.003486302, 0.001961045)), (p.ddx_pos.xz * 0.04761905), (p.ddy_pos.xz * 0.04761905)).z - 0.5));
        v455 = (vec4f(smoothstep(0.06, 0.12, v475), smoothstep(0.06, 0.12, (v475 * -1.0)), max((v479 - v487), 0.0), max((v487 - v479), 0.0)) * ((v450 * 0.85) + 0.15)) * v453;
      }
      let v497 = v28 > 0.8;
      let v498 = p.dist < 420.0;
      let v499 = v497 && v498;
      if (v499) {
        let v502 = @detail(m, wp.xz, 0.125, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v506 = abs(v502);
        let v513 = abs((ws_tex(m, $detail, ((wp.xz * 0.125) + vec2f(-0.004357878, 0.002451306)), (p.ddx_pos.xz * 0.125), (p.ddy_pos.xz * 0.125)).z - 0.5));
        let v522 = (vec4f(smoothstep(0.06, 0.12, v502), smoothstep(0.06, 0.12, (v502 * -1.0)), max((v506 - v513), 0.0), max((v513 - v506), 0.0)) * ((v450 * 0.75) + 0.25)) + v455;
        let v524 = @detail(m, wp.xz, 0.1960784, 0.27, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v528 = abs(v524);
        let v536 = abs((ws_tex(m, $detail, (((wp.xz * 0.1960784) + 0.27) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.1960784), (p.ddy_pos.xz * 0.1960784)).z - 0.5));
        var v500 = v522 + (vec4f(smoothstep(0.06, 0.12, v524), smoothstep(0.06, 0.12, (v524 * -1.0)), max((v528 - v536), 0.0), max((v536 - v528), 0.0)) * v450);
        let v544 = @fall(14.0, 60.0, p.dist) * smoothstep(6.0, 11.0, p.dist);
        let v547 = v544 > 0.001;
        if (v547) {
          let v549 = @detail(m, wp.xz, 0.3703704, 0.41, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
          let v553 = abs(v549);
          let v561 = abs((ws_tex(m, $detail, (((wp.xz * 0.3703704) + 0.41) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.3703704), (p.ddy_pos.xz * 0.3703704)).z - 0.5));
          v500 = v500 + (vec4f(smoothstep(0.06, 0.12, v549), smoothstep(0.06, 0.12, (v549 * -1.0)), max((v553 - v561), 0.0), max((v561 - v553), 0.0)) * v544);
        }
        let v569 = v246 * 0.85;
        let v571 = (1.0 - v569) * v39;
        let v576 = v294 * 0.95;
        let v578 = v326 * 0.6;
        v500 = v500 * (((((v571 * smoothstep(0.8, 0.93, v28)) * smoothstep(0.55, 0.8, ng.y)) * max(((1.0 - v576) - v578), 0.0)) * 1.6) * @fall(252.0, 420.0, p.dist));
        let v586 = dot(v243, vec3f(0.3, 0.5, 0.2));
        let v590 = clamp(v500.x, 0.0, 1.0);
        v243 = mix(v243, ((vec3f(v586) * vec3f(1.12, 1.04, 0.96)) + 0.03), (v590 * 0.7));
        let v593 = clamp(v500.y, 0.0, 1.0);
        v243 = v243 * (1.0 - (v593 * 0.25));
        let v597 = clamp(v500.z, 0.0, 0.5);
        let v600 = clamp(v500.w, 0.0, 0.5);
        v243 = v243 * ((1.0 + (v597 * 0.9)) - (v600 * 0.9));
      }
      let v604 = p.dist < 11.0;
      if (v604) {
        let v607 = @fall(6.0, 11.0, p.dist) * v39;
        let v605 = v607 * smoothstep(0.55, 0.8, ng.y);
        let v613 = 1.0 - v246;
        let v610 = (v450 * smoothstep(0.8, 0.93, v28)) * v613;
        v243 = v243 * ((((dot(@noise(m, wp.xz, 1.052632, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).yz, vec2f(0.4, 0.6)) - dot(@noise(m, (wp.xz + vec2f(-0.01394521, 0.00784418)), 1.052632, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).yz, vec2f(0.4, 0.6))) * ((v610 * 1.1) + 0.45)) * v605) + 1.0);
        let v627 = v610 > 0.02;
        if (v627) {
          let v628 = @stone(m, wp.xz, vec2f(-0.8715755, 0.4902612), 0.12, 0.8775826, 0.4794255, 71.0, (v610 * 0.6));
          v243 = v243 * (((v628.d * v605) * -0.42) + 1.0);
          let v637 = v243 * mix(vec3f(0.72, 0.68, 0.74), vec3f(1.26, 1.24, 1.2), v628.b);
          v243 = mix(v243, (v637 * ((dot(v628.c, vec2f(-0.8715755, 0.4902612)) * 0.9) + 1.0)), (v628.a * v605));
        }
      }
    }
    let v645 = v39 * smoothstep(0.62, 0.86, v9.y);
    let v646 = 1.0 - v246;
    let v643 = v645 * v646;
    let v648 = @fall(12.0, 48.0, p.dist);
    let v650 = @fall(60.0, 190.0, p.dist);
    let v652 = v294 * v643;
    let v653 = v652 > 0.01;
    if (v653) {
      let v654 = v652;
      let v655 = step(0.5, @noise(m, wp.xz, 0.02564103, 0.47, p.ddx_pos.xz, p.ddy_pos.xz).y);
      let v658 = wp.xz - vec2f(442.0, 48.0);
      let v661 = mix(0.5, 1.25, v655);
      let v660 = dot(v658, vec2f(cos(v661), sin(v661))) + ((sin(((v658.x * 0.071) + (sin((v658.y * 0.043)) * 1.3))) * 2.6) + (sin((((v658.y * 0.093) + (v658.x * 0.031)) + (v655 * 2.0))) * 1.5));
      v243 = mix(v243, mix(vec3f(0.4534565, 0.1390225, 0.08690125), vec3f(0.6800203, 0.3586539, 0.2047101), smoothstep(0.15, 0.85, ((((sin((v660 * 0.62)) * 0.6) + (sin(((v660 * 0.23) + 1.3)) * 0.4)) * 0.5) + 0.5))), (v654 * ((v650 * 0.3) + 0.3)));
      let v698 = fract(((v660 * 1.55) + (@noise(m, wp.xz, 0.09090909, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y * 0.9)));
      let v704 = ((smoothstep(0.34, 0.6, @noise(m, wp.xz, 0.05882353, 0.23, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.85) + 0.15) * v648;
      v243 = v243 * (1.0 + (((@fall(0.0, 0.16, v698) * v704) * 0.24) * v654));
      v243 = v243 * @tint(vec3f(0.72, 0.62, 0.68), ((smoothstep(0.7, 0.95, v698) * v704) * v654));
      v243 = mix(v243, vec3f(0.6253447, 0.2844521, 0.1275298), ((smoothstep(0.62, 0.7, @noise(m, wp.xz, 0.04347826, 0.55, p.ddx_pos.xz, p.ddy_pos.xz).y) * v654) * 0.85));
    }
    let v726 = v326 * v643;
    let v727 = v726 > 0.01;
    if (v727) {
      let v728 = v726;
      let v729 = (wp.xz + ((@noise(m, wp.xz, 0.1111111, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).xy - 0.5) * 0.8)) * 0.04;
      let v736 = p.ddx_pos.xz * 0.04;
      let v737 = p.ddy_pos.xz * 0.04;
      let v735 = ws_tex(m, $detail, v729, v736, v737);
      let v739 = smoothstep(0.4, 0.58, @noise(m, wp.xz, 0.03030303, 0.07, p.ddx_pos.xz, p.ddy_pos.xz).y);
      v243 = v243 * ((((((v735.y - 0.5) * 0.3) * v739) * v728) * v650) + 1.0);
      v243 = v243 * @tint(vec3f(0.62, 0.55, 0.6), (((smoothstep(0.55, 0.95, v735.x) * v739) * v728) * v650));
      v243 = v243 * (((((max((ws_tex(m, $detail, (v729 + vec2f(-0.001394521, 0.000784418)), v736, v737).x - v735.x), 0.0) * v739) * v728) * v648) * 0.3) + 1.0);
      v243 = mix(v243, vec3f(0.2508402, 0.2758328, 0.1636407), (((((smoothstep(0.62, 0.72, @noise(m, wp.xz, 0.5882353, 0.4, p.ddx_pos.xz, p.ddy_pos.xz).y) * smoothstep(0.5, 0.62, @noise(m, wp.xz, 0.08333333, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x)) * v739) * v728) * v650) * 0.6));
      let v775 = 1.0 - v739;
      v243 = mix(v243, vec3f(0.3992933, 0.1636407, 0.05112205), ((v775 * v728) * 0.6));
      let v812 = (((smoothstep(0.52, 0.7, ws_tex(m, $noise, vec2f((((wp.x * 0.8) + (wp.z * 0.6)) * 2.0), (((wp.z * 0.8) - (wp.x * 0.6)) * 0.3225806)), vec2f((((p.ddx_pos.x * 0.8) + (p.ddx_pos.z * 0.6)) * 2.0), (((p.ddx_pos.z * 0.8) - (p.ddx_pos.x * 0.6)) * 0.3225806)), vec2f((((p.ddy_pos.x * 0.8) + (p.ddy_pos.z * 0.6)) * 2.0), (((p.ddy_pos.z * 0.8) - (p.ddy_pos.x * 0.6)) * 0.3225806))).z) * v775) * v728) * v648) * 0.7;
      v243 = v243 * @tint(vec3f(0.72, 0.58, 0.54), v812);
    }
    let v815 = v332 * v643;
    let v816 = v815 > 0.01;
    if (v816) {
      let v817 = v815;
      let v824 = (wp.xz + ((@noise(m, wp.xz, 0.1428571, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).xy - 0.5) * 0.5)) * 0.07407407;
      let v831 = p.ddx_pos.xz * 0.07407407;
      let v832 = p.ddy_pos.xz * 0.07407407;
      let v830 = ws_tex(m, $detail, v824, v831, v832);
      let v834 = smoothstep(0.36, 0.52, @noise(m, wp.xz, 0.03225806, 0.21, p.ddx_pos.xz, p.ddy_pos.xz).y);
      v243 = v243 * (((((v830.y - 0.5) * 0.3) * v817) * v650) + 1.0);
      v243 = v243 * @tint(vec3f(0.34, 0.3, 0.36), (((smoothstep(0.25, 0.75, v830.x) * v834) * v817) * v648));
      v243 = v243 * (((((max((ws_tex(m, $detail, (v824 + vec2f(-0.003486302, 0.001961045)), v831, v832).x - v830.x), 0.0) * v834) * v817) * v648) * 0.35) + 1.0);
      v243 = v243 * @tint(vec3f(0.5, 0.5, 0.58), (@fall(9.4, 13.7, (wp.y + ((@noise(m, wp.xz, 0.05882353, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x - 0.5) * 3.0))) * v817));
      let v866 = @detail(m, wp.xz, 0.1612903, 0.44, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
      v243 = mix(v243, mix(vec3f(0.08690125, 0.1061561, 0.1636407), vec3f(0.3992933, 0.4205079, 0.4647411), step(0.0, v866)), ((((smoothstep(0.05, 0.11, abs(v866)) * smoothstep(0.5, 0.62, @noise(m, wp.xz, 0.06666667, 0.9, p.ddx_pos.xz, p.ddy_pos.xz).x)) * v817) * v650) * 0.85));
    }
  }
  let v878 = wp.y < 10.8;
  if (v878) {
    let v886 = 1.0 - v39;
    v243 = mix(v243, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v26 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), (@fall(8.5, 10.8, wp.y) * v886));
  }
  let v892 = v39 * 0.85;
  let v896 = normalize(mix(ng, v9.xyz, v892));
  var v897 = vec3f(0.0);
  let v901 = (v896.y * 0.5) + 0.5;
  var v899 = mix(vec3f(0.7, 0.31, 0.23), vec3f(0.62, 0.41, 0.54), ((v901 * v901) * ((v901 * -2.0) + 3.0)));
  var v907 = 0.0;
  var v910 = vec3f(1.0);
  let v912 = normalize(v9.xyz);
  let v914 = length((wp - eye));
  let v916 = smoothstep(45.0, 170.0, v914) * 0.4;
  let v918 = normalize(mix(v896, v912, v916));
  let v911 = dot(v918, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v921 = dot(v896, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v929 = @fall(0.5, 0.85, v896.y);
  v897 = ((vec3f(5.3, 3.1, 1.28) * v9.w) * mix(clamp((max(v921, 0.0) / max(dot(v912, vec3f(-0.9800037, 0.1960007, -0.03430013)), 0.12)), 0.0, 2.0), 1.0, v916)) * v929;
  v907 = smoothstep(-0.15, 0.8, v911);
  v899 = v899 * @tint(vec3f(0.48, 0.56, 0.78), (v929 * @fall(-0.35, 0.25, v911)));
  let v938 = @fall(80.0, 150.0, wp.y);
  v910 = @tint(vec3f(0.22, 0.62, 1.6), ((v929 * @fall(-0.2, 0.45, v911)) * v938));
  v899 = v899 * v910;
  let v945 = normalize(mix(v896, v912, (v916 * 0.6)));
  let v954 = vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x);
  let v955 = v954.w - 0.5;
  let v942 = max(dot(v945, vec3f(0.9, 0.12, 0.42)), (dot(v945, vec3f(0.42, -0.1, 0.9)) * @fall(40.0, 60.0, length((wp.xz - vec2f(256.0, 186.0)))))) + (v955 * 0.3);
  v897 = v897 + ((mix((vec3f(1.7, 1.25, 1.15) * smoothstep(0.44, 0.72, v942)), vec3f(3.3, 2.3, 1.35), smoothstep(0.72, 0.98, v942)) * ((v955 * 1.1) + 1.0)) * ((v929 * v938) * smoothstep(0.0, 0.12, p.extra.z)));
  v899 = v899 * (((dot(v918, vec3f(-0.2, 0.25, -0.95)) * v929) * 0.6) + 1.0);
  let v978 = (dot(v896, vec3f(-0.8197172, 0.3397925, 0.4610909)) * 0.5) + 0.5;
  var v975 = mix(vec3f(0.34, 0.2, 0.36), vec3f(1.5, 0.76, 0.52), (v978 * v978));
  v975 = mix(vec3f(0.24, 0.17, 0.38), vec3f(2.4, 1.36, 0.74), v907);
  let v982 = smoothstep(0.0, 0.1, p.extra.z);
  let v983 = 1.0 - p.extra.z;
  let v987 = (((v982 * v983) * v983) * 5.5) * v910;
  v975 = v975 * v987;
  let v992 = (dot(v896, vec3f(0.62, -0.45, 0.64)) * 0.5) + 0.5;
  let v1000 = v899 * (p.extra.z + ((v982 * 0.5) * v983));
  v897 = v897 + (((v1000 + vec3f(0.01, 0.009, 0.016)) + (mix(vec3f(0.05, 0.03, 0.13), vec3f(0.12, 0.095, 0.21), (v992 * v992)) * (1.0 - v982))) * 1.8);
  v897 = v897 + v975;
  let v1006 = vec3f(0.03637973, 0.01774621, 0.012866) * v910;
  v897 = v897 + v1006;
  var v1008 = vec3f(0.0);
  let v1009 = max(dot(v896, vec3f(-0.8443419, 0.2480254, 0.4749423)), 0.0) * smoothstep(0.0, 0.03, p.extra.z);
  let v1014 = v1009 > 0.0;
  if (v1014) {
    let v1033 = (wp.xz + (vec2f(-3.404255, 1.914894) * (700.0 - wp.y))) * 0.003846154;
    v1008 = (((((((vec3f(0.6, 0.7, 1.1) * mix(1.0, 0.45, smoothstep(0.5, 0.85, p.extra.z))) * (1.0 - p.sun)) * p.extra.w) + p.sun) * @tint(vec3f(0.22, 0.6, 1.5), ((@fall(0.15, 0.65, v921) * @fall(0.35, 0.7, v896.y)) * v938))) * vec3f(4.6895, 3.1295, 1.992)) * v1009) * (1.0 - (mix(0.22, smoothstep(0.52, 0.68, ws_tex(m, $cloud, ((vec2f(dot(v1033, vec2f(-0.8715755, 0.4902612)), dot(v1033, vec2f(-0.4902612, -0.8715755))) * vec2f(0.42, 0.6)) + vec2f((p.time * 0.006), 0.31)), vec2f(0.0), vec2f(0.0)).x), @fall(150.0, 240.0, v914)) * 0.5));
  }
  let v1048 = v243.xyz;
  let v1049 = v897 * v954.x;
  let v1051 = (v1049 + p.col.rgb) + v1008;
  return v1048 * v1051;
}` },
  street: { textures: ["cloud","detail","noise","roadHeight","roadMiddle","roads"], code: `fn @noise(m: MaterialRow, q: vec2f, s: f32, o: f32, x: vec2f, y: vec2f) -> vec4f { return ws_tex(m, $noise, q * s + o, x * s, y * s); }
fn @fall(a: f32, b: f32, x: f32) -> f32 { return 1.0 - smoothstep(a, b, x); }
fn @tint(c: vec3f, k: f32) -> vec3f { return (c - 1.0) * k + 1.0; }
fn @detail(m: MaterialRow, q: vec2f, s: f32, o: f32, x: vec2f, y: vec2f) -> vec4f { return ws_tex(m, $detail, q * s + o, x * s, y * s); }
fn @die(x: f32) -> f32 { return fract(sin(x) * 43758.5453); }
struct @print_out { a: f32, b: f32 }
fn @print(m: MaterialRow, a0: f32, a1: f32, a2: f32, a3: f32, a4: f32, a5: f32, a6: f32, a7: f32, a8: vec2f, a9: vec2f, a10: vec3f) -> @print_out {
  var v0 = 0.0;
  var v1 = 0.0;
  let v8 = (a5 - a0) + ((ws_tex(m, $noise, ((a10.xz * 0.07692308) + a2), vec2f(0.0), vec2f(0.0)).x - 0.5) * 0.7);
  let v13 = step(0.0, v8);
  let v15 = (dot(a10.xz, a8) / a1) + (v13 * 0.5);
  let v21 = @die((((floor(v15) + (v13 * 57.0)) + a2) * 12.9898));
  let v22 = v21 - 0.5;
  let v29 = (((fract(v15) - 0.5) * a1) + (v22 * 0.2)) * a3;
  let v33 = (abs(v8) - 0.15) + ((v22 * a6) * ((v29 * 0.56) + 0.105));
  let v34 = vec2f(v33, v29);
  let v36 = length((v34 * vec2f(1.12, 1.0)));
  let v53 = abs(v33);
  let v63 = ((mix(smoothstep(0.34, 0.48, ws_tex(m, $noise, ((a10.xz * 0.08333333) + ((a2 * 0.13) + 0.37)), vec2f(0.0), vec2f(0.0)).y), 1.0, (a4 * 0.46)) * step((0.24 - (a4 * 0.14)), v21)) * (1.0 - (smoothstep(0.012, 0.03, ((v29 * -1.0) - (v53 * 0.4))) * @fall(0.018, 0.036, v53)))) * ((v21 * 0.4) + 0.65);
  v0 = (@fall(0.008, 0.024, abs((v36 - 0.064))) * v63) * mix((a7 * 0.7), 1.0, smoothstep(-0.03, 0.045, v29));
  v1 = ((@fall(0.008, 0.028, abs((v36 - 0.095))) * v63) * ((a7 * 0.5) + 0.5)) * smoothstep(-0.1, 0.6, ((dot(v34, vec2f((dot(vec2f(-0.8715755, 0.4902612), a9) * ((v13 * 2.0) - 1.0)), (dot(vec2f(-0.8715755, 0.4902612), a8) * a3))) / max(v36, 0.001)) * -1.0));
  v0 = v0 + ((@fall(0.03, 0.062, v36) * v63) * 0.3);
  return @print_out(v0, v1);
}
struct @stone_out { a: f32, b: f32, c: vec2f, d: f32 }
fn @stone(m: MaterialRow, a0: vec2f, a1: vec2f, a2: f32, a3: f32, a4: f32, a5: f32, a6: f32) -> @stone_out {
  let v0 = vec2f(((a0.x * a3) - (a0.y * a4)), ((a0.x * a4) + (a0.y * a3))) / a2;
  let v9 = floor(v0.y);
  let v11 = v0.x + @die(((v9 * 12.9898) + ((a5 + 5.0) * 37.719)));
  let v18 = floor(v11);
  let v23 = (v18 * 12.9898) + (v9 * 78.233);
  let v20 = @die((v23 + (a5 * 37.719)));
  let v27 = @die((v23 + ((a5 + 1.0) * 37.719)));
  let v32 = @die((v23 + ((a5 + 2.0) * 37.719)));
  let v37 = (v20 * 0.24) + 0.2;
  let v40 = (vec2f((v11 - v18), (v0.y - v9)) - 0.5) - ((vec2f(v27, v32) - 0.5) * (0.96 - (v37 * 2.0)));
  let v52 = v27 * 6.283;
  let v51 = cos(v52);
  let v54 = sin(v52);
  let v56 = vec2f(((v40.x * v51) + (v40.y * v54)), ((v40.y * v51) - (v40.x * v54)));
  let v73 = v40 + (vec2f(((a1.x * a3) - (a1.y * a4)), ((a1.x * a4) + (a1.y * a3))) * 0.11);
  let v64 = vec2f(((v73.x * v51) + (v73.y * v54)), ((v73.y * v51) - (v73.x * v54)));
  var v81 = vec3f(-9.0, 0.0, 0.0);
  var v82 = -9.0;
  let v85 = v20 * 5.0;
  let v83 = v37 * ((fract(((v32 * 3.7) + v85)) * 0.42) + 0.58);
  let v91 = dot(v56, vec2f(0.9800666, 0.1986693)) / v83;
  let v95 = v91 > -9.0;
  v81 = select(vec3f(-9.0, 0.0, 0.0), vec3f(v91, 0.9800666, 0.1986693), v95);
  v82 = max(-9.0, (dot(v64, vec2f(0.9800666, 0.1986693)) / v83));
  let v100 = v37 * ((fract(((v32 * 6.0) + v85)) * 0.42) + 0.58);
  let v107 = dot(v56, vec2f(0.5763019, 0.8172369)) / v100;
  let v111 = v107 > v81.x;
  v81 = select(v81, vec3f(v107, 0.5763019, 0.8172369), v111);
  v82 = max(v82, (dot(v64, vec2f(0.5763019, 0.8172369)) / v100));
  let v116 = v37 * ((fract(((v32 * 8.3) + v85)) * 0.42) + 0.58);
  let v123 = dot(v56, vec2f(-0.8636185, 0.5041459)) / v116;
  let v127 = v123 > v81.x;
  v81 = select(v81, vec3f(v123, -0.8636185, 0.5041459), v127);
  v82 = max(v82, (dot(v64, vec2f(-0.8636185, 0.5041459)) / v116));
  let v132 = v37 * ((fract(((v32 * 10.6) + v85)) * 0.42) + 0.58);
  let v139 = dot(v56, vec2f(-0.5585104, -0.8294975)) / v132;
  let v143 = v139 > v81.x;
  v81 = select(v81, vec3f(v139, -0.5585104, -0.8294975), v143);
  v82 = max(v82, (dot(v64, vec2f(-0.5585104, -0.8294975)) / v132));
  let v148 = v37 * ((fract(((v32 * 12.9) + v85)) * 0.42) + 0.58);
  let v155 = dot(v56, vec2f(0.06396732, -0.997952)) / v148;
  let v159 = v155 > v81.x;
  v81 = select(v81, vec3f(v155, 0.06396732, -0.997952), v159);
  v82 = max(v82, (dot(v64, vec2f(0.06396732, -0.997952)) / v148));
  let v164 = step(fract((v20 * 7.3)), a6);
  let v169 = @fall(0.96, 1.03, v81.x);
  let v168 = v164 * v169;
  let v171 = (fract(((v32 * 5.3) + v27)) * 0.56) + 0.3;
  let v177 = smoothstep((v171 - 0.03), (v171 + 0.03), v81.x);
  let v185 = v81.y * v51;
  let v186 = v81.z * v54;
  let v188 = v81.y * v54;
  let v189 = v81.z * v51;
  let v181 = mix(((vec2f(v20, v32) - 0.5) * 0.6), (vec2f((v185 - v186), (v188 + v189)) * ((v171 * 0.55) + 0.25)), v177);
  let v203 = @fall(0.85, 1.15, v82);
  return @stone_out(v168, v27, vec2f(((v181.x * a3) + (v181.y * a4)), ((v181.y * a3) - (v181.x * a4))), ((v164 * v203) * (1.0 - v168)));
}
struct @dice_out { a: f32 }
fn @dice(m: MaterialRow, a0: vec2f, a1: f32) -> @dice_out {
  let v0 = fract((vec3f(a0.x, a0.y, (a1 + 930.0)) * vec3f(0.1031, 0.103, 0.0973)));
  let v5 = v0 + dot(v0, (v0.yzx + 33.33));
  return @dice_out(fract(((v5.x + v5.y) * v5.z)));
}
struct @stalk_out { a: f32 }
fn @stalk(m: MaterialRow, a0: vec2f, a1: vec2f, a2: f32, a3: f32, a4: f32) -> @stalk_out {
  let v2 = @dice(m, a0, (a4 + 5.0)).a;
  let v3 = (a2 + ((a4 - 2.5) * 0.21)) + ((v2 - 0.5) * 0.78);
  let v14 = a1 - ((vec2f(@dice(m, a0, (a4 + 11.0)).a, @dice(m, a0, (a4 + 17.0)).a) - 0.5) * 0.095);
  let v20 = cos(v3);
  let v22 = sin(v3);
  let v28 = (v2 * 0.043) + 0.032;
  return @stalk_out(((@fall(a3, (a3 * 2.1), abs(((v14.y * v20) - (v14.x * v22)))) * @fall((v28 * 0.72), v28, abs(((v14.x * v20) + (v14.y * v22))))) * ((v2 * 0.35) + 0.65)));
}
fn @look(p: PixelIn, m: MaterialRow, wp: vec3f, eye: vec3f, sn: vec3f, ng: vec3f) -> vec3f {
  let v6 = @noise(m, wp.xz, 0.02173913, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y;
  let v9 = vec4f(sn.x, sn.y, sn.z, p.extra.y);
  let v17 = @noise(m, wp.xz, 0.3030303, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).z;
  var v42 = vec3f(0.0);
  var v43 = 0.0;
  let v51 = (smoothstep(20.0, 27.0, wp.z) * @fall(112.0, 118.0, wp.z)) * @fall(8.5, 10.5, abs((wp.x - 228.0)));
  let v54 = step(abs((wp.y - 250.5)), 3.0);
  let v44 = v51 * v54;
  var v57 = vec3f(0.4995053, 0.183549, 0.07382777);
  v57 = vec3f(0.4995053, 0.1701384, 0.07805659);
  v57 = vec3f(0.4995053, 0.1701384, 0.07805659);
  v57 = vec3f(0.4995053, 0.1701384, 0.07805659);
  v57 = mix(vec3f(0.4995053, 0.1701384, 0.07805659), vec3f(0.4195844, 0.1054858, 0.03902829), ((smoothstep(0.42, 0.66, @noise(m, wp.xz, 0.008333333, 0.37, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.45) * @fall(2500.0, 8000.0, p.dist)));
  let v128 = v57 * vec3f(1.14, 1.1, 1.02);
  v57 = mix(v57, v128, (@fall(0.3, 0.55, @noise(m, wp.xz, 0.003225806, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.55));
  v57 = v57 * vec3f(0.776, 0.752, 0.776);
  v57 = v57 * (((mix(0.5, v6, @fall(900.0, 3000.0, p.dist)) * 0.16) + (mix(0.5, v17, @fall(90.0, 360.0, p.dist)) * 0.14)) + 0.86);
  v57 = v57 * @tint(vec3f(0.72, 0.62, 0.58), (((smoothstep(0.42, 0.68, @noise(m, wp.xz, 0.02702703, 0.71, p.ddx_pos.xz, p.ddy_pos.xz).y) * 0.6) * @fall(800.0, 2600.0, p.dist)) + ((smoothstep(0.46, 0.64, @noise(m, wp.xz, 0.08, 0.23, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.4) * @fall(280.0, 900.0, p.dist))));
  v57 = v57 * ((mix(0.5, @detail(m, wp.xz, 0.02631579, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y, @fall(700.0, 2400.0, p.dist)) * 0.12) + 0.94);
  v42 = v57;
  let v162 = wp.xz * 0.002;
  let v163 = p.ddx_pos.xz * 0.002;
  let v164 = p.ddy_pos.xz * 0.002;
  let v165 = vec4f(ws_tex(m, $roads, v162, v163, v164).r, ws_tex(m, $roadHeight, v162, v163, v164).r, ws_tex(m, $roadMiddle, v162, v163, v164).r, 1.0);
  let v178 = (v165.x * step(abs((wp.y - (v165.y * 512.0))), 8.0)) * (((step(0.0, wp.x) * step(wp.x, 500.0)) * step(0.0, wp.z)) * step(wp.z, 500.0));
  let v182 = v17 - 0.5;
  v43 = smoothstep(0.08, 0.8, ((v178 + ((v6 - 0.5) * 0.5)) + (v182 * 0.2))) * step(0.01, v178);
  let v191 = v43 > 0.001;
  if (v191) {
    let v197 = v43 * 0.72;
    v42 = mix(v42, (vec3f(0.5234432, 0.2758328, 0.1572807) * ((@noise(m, wp.xz, 0.5263158, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y * 0.34) + 0.8)), v197);
    let v240 = p.dist < 70.0;
    if (v240) {
      let v243 = @fall(0.37, 0.43, @detail(m, wp.xz, 0.2439024, 0.53, p.ddx_pos.xz, p.ddy_pos.xz).z) * v43;
      v42 = v42 * (1.0 - ((v243 * @fall(25.0, 70.0, p.dist)) * 0.3));
    }
  }
  let v249 = v44 * @fall(3.0, 13.0, p.dist);
  let v252 = v249 > 0.001;
  if (v252) {
    var v253 = 0.0;
    var v254 = 0.0;
    let v265 = wp.x - (((228.53 + (smoothstep(46.64, 54.4, wp.z) * -3.3)) + (smoothstep(54.4, 66.0, wp.z) * 1.7)) + (smoothstep(66.0, 88.0, wp.z) * -2.65));
    let v267 = smoothstep(0.38, 0.6, @noise(m, wp.xz, 2.702703, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y);
    let v255 = @print(m, 0.18, 0.92, 0.0, 1.0, 1.0, v265, 1.0, v267, vec2f(0.0, 1.0), vec2f(1.0, 0.0), wp);
    v253 = v255.a;
    v254 = v255.b;
    let v268 = @print(m, -1.45, 1.05, 7.3, -1.0, 0.0, v265, 1.0, v267, vec2f(0.0, 1.0), vec2f(1.0, 0.0), wp);
    v253 = v253 + v268.a;
    v254 = v254 + v268.b;
    let v271 = min(v253, 1.0);
    let v275 = min(v254, 1.0);
    v42 = v42 * ((1.0 - ((v271 * v249) * 0.72)) + ((v275 * v249) * 0.62));
  }
  let v282 = vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x);
  let v280 = (1.0 - abs(((v282.z * 255.0) - 1.0))) + (v182 * 0.5);
  let v289 = v280 > 0.07;
  if (v289) {
    v42 = mix(v42, (vec3f(0.4423229, 0.2195197, 0.1061561) * ((v17 * 0.26) + 0.86)), smoothstep(0.32, 0.68, (v280 + ((@noise(m, wp.xz, 0.1111111, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.5))));
  }
  let v306 = v43 * 0.62;
  let v308 = smoothstep(0.35, 0.6, @noise(m, wp.xz, 0.05882353, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).x);
  var v313 = vec4f(0.0);
  let v314 = p.dist < 170.0;
  if (v314) {
    let v311 = @fall(50.0, 170.0, p.dist);
    let v315 = @detail(m, wp.xz, 0.1428571, 0.13, p.ddx_pos.xz, p.ddy_pos.xz);
    v42 = v42 * (((((((v315.y - 0.5) * 0.1) + ((@detail(m, wp.xz, 0.04347826, 0.57, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.1)) - (v315.x * 0.035)) * 2.4) * v311) + 1.0);
    let v330 = @detail(m, wp.xz, 0.04761905, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
    let v334 = abs(v330);
    let v342 = abs((ws_tex(m, $detail, (((wp.xz * 0.04761905) + 0.63) + vec2f(-0.003486302, 0.001961045)), (p.ddx_pos.xz * 0.04761905), (p.ddy_pos.xz * 0.04761905)).z - 0.5));
    v313 = (vec4f(smoothstep(0.06, 0.12, v330), smoothstep(0.06, 0.12, (v330 * -1.0)), max((v334 - v342), 0.0), max((v342 - v334), 0.0)) * ((v308 * 0.85) + 0.15)) * v311;
  }
  let v352 = p.dist < 420.0;
  if (v352) {
    let v355 = @detail(m, wp.xz, 0.125, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
    let v359 = abs(v355);
    let v366 = abs((ws_tex(m, $detail, ((wp.xz * 0.125) + vec2f(-0.004357878, 0.002451306)), (p.ddx_pos.xz * 0.125), (p.ddy_pos.xz * 0.125)).z - 0.5));
    let v375 = (vec4f(smoothstep(0.06, 0.12, v355), smoothstep(0.06, 0.12, (v355 * -1.0)), max((v359 - v366), 0.0), max((v366 - v359), 0.0)) * ((v308 * 0.75) + 0.25)) + v313;
    let v377 = @detail(m, wp.xz, 0.1960784, 0.27, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
    let v381 = abs(v377);
    let v389 = abs((ws_tex(m, $detail, (((wp.xz * 0.1960784) + 0.27) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.1960784), (p.ddy_pos.xz * 0.1960784)).z - 0.5));
    var v353 = v375 + (vec4f(smoothstep(0.06, 0.12, v377), smoothstep(0.06, 0.12, (v377 * -1.0)), max((v381 - v389), 0.0), max((v389 - v381), 0.0)) * v308);
    let v397 = @fall(14.0, 60.0, p.dist) * smoothstep(6.0, 11.0, p.dist);
    let v400 = v397 > 0.001;
    if (v400) {
      let v402 = @detail(m, wp.xz, 0.3703704, 0.41, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
      let v406 = abs(v402);
      let v414 = abs((ws_tex(m, $detail, (((wp.xz * 0.3703704) + 0.41) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.3703704), (p.ddy_pos.xz * 0.3703704)).z - 0.5));
      v353 = v353 + (vec4f(smoothstep(0.06, 0.12, v402), smoothstep(0.06, 0.12, (v402 * -1.0)), max((v406 - v414), 0.0), max((v414 - v406), 0.0)) * v397);
    }
    v353 = v353 * (((1.0 - v306) * 1.6) * @fall(252.0, 420.0, p.dist));
    let v426 = dot(v42, vec3f(0.3, 0.5, 0.2));
    let v430 = v42 * 1.22;
    let v431 = v43 * 0.75;
    let v433 = clamp(v353.x, 0.0, 1.0);
    v42 = mix(v42, mix(((vec3f(v426) * vec3f(1.12, 1.04, 0.96)) + 0.03), v430, v431), (v433 * 0.7));
    let v436 = clamp(v353.y, 0.0, 1.0);
    v42 = v42 * (1.0 - (v436 * 0.25));
    let v440 = clamp(v353.z, 0.0, 0.5);
    let v443 = clamp(v353.w, 0.0, 0.5);
    v42 = v42 * ((1.0 + (v440 * 0.9)) - (v443 * 0.9));
  }
  let v447 = p.dist < 11.0;
  if (v447) {
    let v448 = @fall(6.0, 11.0, p.dist);
    let v451 = v43 * -0.45;
    let v450 = v308 * (v451 + 1.0);
    v42 = v42 * ((((dot(@noise(m, wp.xz, 1.052632, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).yz, vec2f(0.4, 0.6)) - dot(@noise(m, (wp.xz + vec2f(-0.01394521, 0.00784418)), 1.052632, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).yz, vec2f(0.4, 0.6))) * ((v450 * 1.1) + 0.45)) * v448) + 1.0);
    let v466 = v450 > 0.02;
    if (v466) {
      let v467 = @stone(m, wp.xz, vec2f(-0.8715755, 0.4902612), 0.12, 0.8775826, 0.4794255, 71.0, (v450 * 0.6));
      v42 = v42 * (((v467.d * v448) * -0.42) + 1.0);
      let v476 = v42 * mix(vec3f(0.72, 0.68, 0.74), vec3f(1.26, 1.24, 1.2), v467.b);
      v42 = mix(v42, (v476 * ((dot(v467.c, vec2f(-0.8715755, 0.4902612)) * 0.9) + 1.0)), (v467.a * v448));
    }
  }
  let v488 = v44 > 0.004;
  if (v488) {
    var v489 = v42;
    let v490 = v51 * v54;
    v489 = v489 * @tint(vec3f(1.4, 1.06, 0.76), v490);
    let v503 = wp.x - (((228.53 + (smoothstep(46.64, 54.4, wp.z) * -3.3)) + (smoothstep(54.4, 66.0, wp.z) * 1.7)) + (smoothstep(66.0, 88.0, wp.z) * -2.65));
    let v506 = clamp(((wp.z - 46.64) * 0.128866), 0.0, 1.0);
    let v512 = clamp(((wp.z - 54.4) * 0.0862069), 0.0, 1.0);
    let v519 = clamp(((wp.z - 66.0) * 0.04545455), 0.0, 1.0);
    let v523 = (((v506 * (1.0 - v506)) * -2.551546) + ((v512 * (1.0 - v512)) * 0.8793103)) + ((v519 * (1.0 - v519)) * -0.7227273);
    let v526 = sqrt(((v523 * v523) + 1.0));
    let v493 = v503 / v526;
    let v528 = (v493 - mix(-0.7, 0.7, step(0.0, v493))) + ((@noise(m, wp.xz, 0.2702703, 0.31, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.075);
    let v546 = v528 * 10.30928;
    let v568 = vec3f(@fall(0.035, 0.093, abs(v528)), (@fall(0.009, 0.055, abs((v528 - 0.105))) + (@fall(0.0, 0.043, abs((v528 + 0.125))) * 0.28)), ((v546 * exp(((v546 * v546) * -1.0))) * -1.0)) * (((((smoothstep(0.36, 0.57, ws_tex(m, $noise, vec2f((wp.z * 0.02702703), 0.13), vec2f((p.ddx_pos.z * 0.02702703), 0.0), vec2f((p.ddy_pos.z * 0.02702703), 0.0)).x) * 0.34) + 0.66) * smoothstep(24.0, 31.0, wp.z)) * @fall(95.0, 97.0, wp.z)) * v490);
    v489 = v489 * ((1.0 - (v568.x * 0.36)) + (v568.y * 0.37));
    v489 = v489 * (vec3f(1.0) - (vec3f(0.02, 0.06, 0.0) * v568.x));
    let v577 = wp.z - 49.14;
    let v579 = abs(v577) < 1.0;
    let v582 = abs((wp.x - 227.0)) < 1.5;
    let v583 = v579 && v582;
    if (v583) {
      let v584 = ws_tex(m, $noise, (wp.xz * 0.6756757), vec2f(0.00390625, 0.0), vec2f(0.0, 0.00390625));
      let v604 = ((v584.y - 0.5) * 0.084) + ((v584.z - 0.5) * 0.054);
      let v587 = ((length(vec2f((((v503 / v526) + 0.668) + ((ws_tex(m, $noise, ((wp.xz * 0.2702703) + 0.31), vec2f(0.00390625, 0.0), vec2f(0.0, 0.00390625)).y - 0.5) * 0.075)), (v577 * 0.273913))) - 0.126) + v604) + (@fall(0.01, 0.095, abs((v577 + 0.185))) * 0.048);
      let v611 = vec3f(@fall(-0.023, 0.006, v587), v587, @fall(0.008, 0.085, (v587 + (v604 * 0.42))));
      v489 = v489 * @tint(vec3f(0.36, 0.31, 0.33), v611.z);
      v489 = v489 * (1.0 - (v611.x * 0.22));
    }
    v42 = v489;
  }
  let v622 = p.dist < 13.0;
  let v625 = abs((wp.y - 250.4)) < 0.6;
  let v626 = v622 && v625;
  let v629 = abs((wp.x - 214.0)) < 23.0;
  let v630 = v626 && v629;
  let v633 = abs((wp.z - 90.0)) < 38.0;
  let v634 = v630 && v633;
  if (v634) {
    let v678 = min(min(length(vec2f((wp.x - 221.7), min(max((abs((wp.z - 56.0)) - 1.6), 0.0), min(max((abs((wp.z - 81.5)) - 4.1), 0.0), max((abs((wp.z - 107.0)) - 1.6), 0.0))))), length(vec2f((wp.x - 234.3), min(max((abs((wp.z - 70.5)) - 3.2), 0.0), min(max((abs((wp.z - 78.5)) - 1.6), 0.0), max((abs((wp.z - 97.0)) - 1.6), 0.0)))))), min(length(((wp.xz - vec2f(205.8, 112.0)) * 0.42)), length(((wp.xz - vec2f(193.0, 124.0)) * 0.56))));
    let v635 = @fall(0.5, 1.13, v678) * @fall(6.0, 13.0, p.dist);
    let v682 = v635 > 0.004;
    if (v682) {
      let v683 = wp.xz * 1.162791;
      let v687 = floor(v683) - vec2f(220.0, 60.0);
      let v689 = (fract(v683) - ((vec2f(@dice(m, v687, 2.0).a, @dice(m, v687, 3.0).a) * 0.54) + 0.23)) * 0.86;
      let v698 = length(v689) < 0.18;
      let v699 = @dice(m, v687, 1.0).a > 0.36;
      let v700 = v698 && v699;
      if (v700) {
        let v702 = @dice(m, v687, 4.0).a * 6.283;
        let v704 = (p.dist * 0.00038) + 0.003;
        var v707 = 0.0;
        v707 = max(0.0, @stalk(m, v687, v689, v702, v704, 0.0).a);
        v707 = max(v707, @stalk(m, v687, v689, v702, v704, 1.0).a);
        v707 = max(v707, @stalk(m, v687, v689, v702, v704, 2.0).a);
        v707 = max(v707, @stalk(m, v687, v689, v702, v704, 3.0).a);
        v707 = max(v707, @stalk(m, v687, v689, v702, v704, 4.0).a);
        v707 = max(v707, @stalk(m, v687, v689, v702, v704, 5.0).a);
        v42 = v42 * (1.0 - ((@fall(0.01, 0.12, length((v689 + vec2f(-0.01435381, 0.008074019)))) * v635) * 0.31));
        let v727 = v707 * v635;
        v42 = mix(v42, vec3f(0.5989418, 0.325037, 0.1036341), (v727 * 0.92));
      }
    }
  }
  var v730 = normalize(mix(ng, v9.xyz, 0.85));
  let v733 = v51 * v54;
  let v734 = v733 > 0.004;
  if (v734) {
    let v748 = clamp(((wp.z - 46.64) * 0.128866), 0.0, 1.0);
    let v754 = clamp(((wp.z - 54.4) * 0.0862069), 0.0, 1.0);
    let v761 = clamp(((wp.z - 66.0) * 0.04545455), 0.0, 1.0);
    let v765 = (((v748 * (1.0 - v748)) * -2.551546) + ((v754 * (1.0 - v754)) * 0.8793103)) + ((v761 * (1.0 - v761)) * -0.7227273);
    let v735 = (wp.x - (((228.53 + (smoothstep(46.64, 54.4, wp.z) * -3.3)) + (smoothstep(54.4, 66.0, wp.z) * 1.7)) + (smoothstep(66.0, 88.0, wp.z) * -2.65))) / sqrt(((v765 * v765) + 1.0));
    let v770 = (v735 - mix(-0.7, 0.7, step(0.0, v735))) + ((@noise(m, wp.xz, 0.2702703, 0.31, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.075);
    let v788 = v770 * 10.30928;
    let v810 = vec3f(@fall(0.035, 0.093, abs(v770)), (@fall(0.009, 0.055, abs((v770 - 0.105))) + (@fall(0.0, 0.043, abs((v770 + 0.125))) * 0.28)), ((v788 * exp(((v788 * v788) * -1.0))) * -1.0)) * (((((smoothstep(0.36, 0.57, ws_tex(m, $noise, vec2f((wp.z * 0.02702703), 0.13), vec2f((p.ddx_pos.z * 0.02702703), 0.0), vec2f((p.ddy_pos.z * 0.02702703), 0.0)).x) * 0.34) + 0.66) * smoothstep(24.0, 31.0, wp.z)) * @fall(95.0, 97.0, wp.z)) * v733);
    let v817 = v730 + (vec3f((v810.z * 0.42), 0.0, 0.0) * @fall(16.0, 45.0, length((wp - eye))));
    v730 = normalize(v817);
  }
  var v819 = vec3f(0.0);
  let v820 = wp.z - 49.14;
  let v822 = abs(v820) < 1.0;
  let v825 = abs((wp.x - 227.0)) < 1.5;
  let v826 = v822 && v825;
  let v827 = v826 && v734;
  if (v827) {
    let v828 = ws_tex(m, $noise, (wp.xz * 0.6756757), vec2f(0.00390625, 0.0), vec2f(0.0, 0.00390625));
    let v844 = clamp(((wp.z - 46.64) * 0.128866), 0.0, 1.0);
    let v850 = clamp(((wp.z - 54.4) * 0.0862069), 0.0, 1.0);
    let v857 = clamp(((wp.z - 66.0) * 0.04545455), 0.0, 1.0);
    let v861 = (((v844 * (1.0 - v844)) * -2.551546) + ((v850 * (1.0 - v850)) * 0.8793103)) + ((v857 * (1.0 - v857)) * -0.7227273);
    let v881 = ((v828.y - 0.5) * 0.084) + ((v828.z - 0.5) * 0.054);
    let v831 = ((length(vec2f(((((wp.x - (((228.53 + (smoothstep(46.64, 54.4, wp.z) * -3.3)) + (smoothstep(54.4, 66.0, wp.z) * 1.7)) + (smoothstep(66.0, 88.0, wp.z) * -2.65))) / sqrt(((v861 * v861) + 1.0))) + 0.668) + ((ws_tex(m, $noise, ((wp.xz * 0.2702703) + 0.31), vec2f(0.00390625, 0.0), vec2f(0.0, 0.00390625)).y - 0.5) * 0.075)), (v820 * 0.273913))) - 0.126) + v881) + (@fall(0.01, 0.095, abs((v820 + 0.185))) * 0.048);
    let v888 = vec3f(@fall(-0.023, 0.006, v831), v831, @fall(0.008, 0.085, (v831 + (v881 * 0.42))));
    let v895 = wp.xz - vec2f(226.9585, 49.14);
    let v898 = normalize(((vec2f(226.9585, 49.14) - eye.xz) + vec2f(0.00001, 0.0)));
    let v894 = dot(v895, v898) * 2.173913;
    let v901 = dot(v895, vec2f((v898.y * -1.0), v898.x)) * 2.173913;
    let v906 = (v894 + (v901 * 0.28)) + (sin(((v901 * 19.0) + (v894 * 5.0))) * 0.026);
    v819 = ((mix(vec3f(0.1165758, 0.06381487, 0.1390225), vec3f(0.5989418, 0.3066348, 0.3440257), smoothstep(-0.55, 0.62, v906)) + (vec3f(1.38, 0.71, 0.24) * ((@fall(0.0, 0.047, abs((v906 - 0.25))) + (@fall(0.0, 0.022, abs((v906 - 0.15))) * 0.45)) * @fall(0.025, 0.22, abs((v901 + 0.08)))))) * (mix(0.12, 1.0, @fall(0.16, 0.94, abs(normalize((eye - wp)).y))) * ((@fall(-0.07, 0.008, v888.y) * 0.63) + 0.37))) * v888.x;
  }
  let v942 = v730;
  var v943 = vec3f(0.0);
  let v947 = (v942.y * 0.5) + 0.5;
  var v945 = mix(vec3f(0.7, 0.31, 0.23), vec3f(0.62, 0.41, 0.54), ((v947 * v947) * ((v947 * -2.0) + 3.0)));
  var v953 = 0.0;
  let v958 = normalize(v9.xyz);
  let v960 = length((wp - eye));
  let v962 = smoothstep(45.0, 170.0, v960) * 0.4;
  let v964 = normalize(mix(v942, v958, v962));
  let v957 = dot(v964, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v975 = @fall(0.5, 0.85, v942.y);
  v943 = ((vec3f(5.3, 3.1, 1.28) * v9.w) * mix(clamp((max(dot(v942, vec3f(-0.9800037, 0.1960007, -0.03430013)), 0.0) / max(dot(v958, vec3f(-0.9800037, 0.1960007, -0.03430013)), 0.12)), 0.0, 2.0), 1.0, v962)) * v975;
  v953 = smoothstep(-0.15, 0.8, v957);
  v945 = v945 * @tint(vec3f(0.48, 0.56, 0.78), (v975 * @fall(-0.35, 0.25, v957)));
  v945 = v945 * (((dot(v964, vec3f(-0.2, 0.25, -0.95)) * v975) * 0.6) + 1.0);
  v945 = v945 * @tint(vec3f(0.52, 0.9, 1.34), v733);
  let v1006 = (dot(v942, vec3f(-0.8197172, 0.3397925, 0.4610909)) * 0.5) + 0.5;
  var v1003 = mix(vec3f(0.34, 0.2, 0.36), vec3f(1.5, 0.76, 0.52), (v1006 * v1006));
  v1003 = mix(vec3f(0.24, 0.17, 0.38), vec3f(2.4, 1.36, 0.74), v953);
  let v1010 = smoothstep(0.0, 0.1, p.extra.z);
  let v1011 = 1.0 - p.extra.z;
  v1003 = v1003 * vec3f((((v1010 * v1011) * v1011) * 5.5));
  let v1020 = (dot(v942, vec3f(0.62, -0.45, 0.64)) * 0.5) + 0.5;
  let v1028 = v945 * (p.extra.z + ((v1010 * 0.5) * v1011));
  v943 = v943 + (((v1028 + vec3f(0.01, 0.009, 0.016)) + (mix(vec3f(0.05, 0.03, 0.13), vec3f(0.12, 0.095, 0.21), (v1020 * v1020)) * (1.0 - v1010))) * 1.8);
  v943 = v943 + v1003;
  v943 = v943 + vec3f(0.03637973, 0.01774621, 0.012866);
  var v1035 = vec3f(0.0);
  let v1036 = max(dot(v942, vec3f(-0.8443419, 0.2480254, 0.4749423)), 0.0) * smoothstep(0.0, 0.03, p.extra.z);
  let v1041 = v1036 > 0.0;
  if (v1041) {
    let v1054 = (wp.xz + (vec2f(-3.404255, 1.914894) * (700.0 - wp.y))) * 0.003846154;
    v1035 = ((((((vec3f(0.6, 0.7, 1.1) * mix(1.0, 0.45, smoothstep(0.5, 0.85, p.extra.z))) * (1.0 - p.sun)) * p.extra.w) + p.sun) * vec3f(4.6895, 3.1295, 1.992)) * v1036) * (1.0 - (mix(0.22, smoothstep(0.52, 0.68, ws_tex(m, $cloud, ((vec2f(dot(v1054, vec2f(-0.8715755, 0.4902612)), dot(v1054, vec2f(-0.4902612, -0.8715755))) * vec2f(0.42, 0.6)) + vec2f((p.time * 0.006), 0.31)), vec2f(0.0), vec2f(0.0)).x), @fall(150.0, 240.0, v960)) * 0.5));
  }
  let v1069 = v42.xyz;
  let v1070 = v943 * v282.x;
  let v1072 = (v1070 + p.col.rgb) + v1035;
  let v1074 = (v1069 * v1072) + v819;
  return v1074;
}` },
  under: { textures: ["detail","noise","strata"], code: `fn @noise(m: MaterialRow, q: vec2f, s: f32, o: f32, x: vec2f, y: vec2f) -> vec4f { return ws_tex(m, $noise, q * s + o, x * s, y * s); }
fn @fall(a: f32, b: f32, x: f32) -> f32 { return 1.0 - smoothstep(a, b, x); }
fn @tint(c: vec3f, k: f32) -> vec3f { return (c - 1.0) * k + 1.0; }
fn @detail(m: MaterialRow, q: vec2f, s: f32, o: f32, x: vec2f, y: vec2f) -> vec4f { return ws_tex(m, $detail, q * s + o, x * s, y * s); }
fn @die(x: f32) -> f32 { return fract(sin(x) * 43758.5453); }
struct @stone_out { a: f32, b: f32, c: vec2f, d: f32 }
fn @stone(m: MaterialRow, a0: vec2f, a1: vec2f, a2: f32, a3: f32, a4: f32, a5: f32, a6: f32) -> @stone_out {
  let v0 = vec2f(((a0.x * a3) - (a0.y * a4)), ((a0.x * a4) + (a0.y * a3))) / a2;
  let v9 = floor(v0.y);
  let v11 = v0.x + @die(((v9 * 12.9898) + ((a5 + 5.0) * 37.719)));
  let v18 = floor(v11);
  let v23 = (v18 * 12.9898) + (v9 * 78.233);
  let v20 = @die((v23 + (a5 * 37.719)));
  let v27 = @die((v23 + ((a5 + 1.0) * 37.719)));
  let v32 = @die((v23 + ((a5 + 2.0) * 37.719)));
  let v37 = (v20 * 0.24) + 0.2;
  let v40 = (vec2f((v11 - v18), (v0.y - v9)) - 0.5) - ((vec2f(v27, v32) - 0.5) * (0.96 - (v37 * 2.0)));
  let v52 = v27 * 6.283;
  let v51 = cos(v52);
  let v54 = sin(v52);
  let v56 = vec2f(((v40.x * v51) + (v40.y * v54)), ((v40.y * v51) - (v40.x * v54)));
  let v73 = v40 + (vec2f(((a1.x * a3) - (a1.y * a4)), ((a1.x * a4) + (a1.y * a3))) * 0.11);
  let v64 = vec2f(((v73.x * v51) + (v73.y * v54)), ((v73.y * v51) - (v73.x * v54)));
  var v81 = vec3f(-9.0, 0.0, 0.0);
  var v82 = -9.0;
  let v85 = v20 * 5.0;
  let v83 = v37 * ((fract(((v32 * 3.7) + v85)) * 0.42) + 0.58);
  let v91 = dot(v56, vec2f(0.9800666, 0.1986693)) / v83;
  let v95 = v91 > -9.0;
  v81 = select(vec3f(-9.0, 0.0, 0.0), vec3f(v91, 0.9800666, 0.1986693), v95);
  v82 = max(-9.0, (dot(v64, vec2f(0.9800666, 0.1986693)) / v83));
  let v100 = v37 * ((fract(((v32 * 6.0) + v85)) * 0.42) + 0.58);
  let v107 = dot(v56, vec2f(0.5763019, 0.8172369)) / v100;
  let v111 = v107 > v81.x;
  v81 = select(v81, vec3f(v107, 0.5763019, 0.8172369), v111);
  v82 = max(v82, (dot(v64, vec2f(0.5763019, 0.8172369)) / v100));
  let v116 = v37 * ((fract(((v32 * 8.3) + v85)) * 0.42) + 0.58);
  let v123 = dot(v56, vec2f(-0.8636185, 0.5041459)) / v116;
  let v127 = v123 > v81.x;
  v81 = select(v81, vec3f(v123, -0.8636185, 0.5041459), v127);
  v82 = max(v82, (dot(v64, vec2f(-0.8636185, 0.5041459)) / v116));
  let v132 = v37 * ((fract(((v32 * 10.6) + v85)) * 0.42) + 0.58);
  let v139 = dot(v56, vec2f(-0.5585104, -0.8294975)) / v132;
  let v143 = v139 > v81.x;
  v81 = select(v81, vec3f(v139, -0.5585104, -0.8294975), v143);
  v82 = max(v82, (dot(v64, vec2f(-0.5585104, -0.8294975)) / v132));
  let v148 = v37 * ((fract(((v32 * 12.9) + v85)) * 0.42) + 0.58);
  let v155 = dot(v56, vec2f(0.06396732, -0.997952)) / v148;
  let v159 = v155 > v81.x;
  v81 = select(v81, vec3f(v155, 0.06396732, -0.997952), v159);
  v82 = max(v82, (dot(v64, vec2f(0.06396732, -0.997952)) / v148));
  let v164 = step(fract((v20 * 7.3)), a6);
  let v169 = @fall(0.96, 1.03, v81.x);
  let v168 = v164 * v169;
  let v171 = (fract(((v32 * 5.3) + v27)) * 0.56) + 0.3;
  let v177 = smoothstep((v171 - 0.03), (v171 + 0.03), v81.x);
  let v185 = v81.y * v51;
  let v186 = v81.z * v54;
  let v188 = v81.y * v54;
  let v189 = v81.z * v51;
  let v181 = mix(((vec2f(v20, v32) - 0.5) * 0.6), (vec2f((v185 - v186), (v188 + v189)) * ((v171 * 0.55) + 0.25)), v177);
  let v203 = @fall(0.85, 1.15, v82);
  return @stone_out(v168, v27, vec2f(((v181.x * a3) + (v181.y * a4)), ((v181.y * a3) - (v181.x * a4))), ((v164 * v203) * (1.0 - v168)));
}
fn @look(p: PixelIn, m: MaterialRow, wp: vec3f, eye: vec3f, sn: vec3f, ng: vec3f) -> vec3f {
  var v742 = vec3f(0.0);
  var v39 = 0.0;
  var v0 = 0.0;
  let v6 = @noise(m, wp.xz, 0.02173913, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y;
  let v9 = vec4f(sn.x, sn.y, sn.z, p.extra.y);
  let v12 = abs(v9.x) > abs(v9.z);
  let v8 = select(wp.x, wp.z, v12);
  let v15 = vec2f(v8, wp.y);
  let v16 = ng.y > 0.6;
  let v14 = select(v15, wp.xz, v16);
  let v19 = select(p.ddx_pos.x, p.ddx_pos.z, v12);
  let v20 = vec2f(v19, p.ddx_pos.y);
  let v21 = select(v20, p.ddx_pos.xz, v16);
  let v22 = select(p.ddy_pos.x, p.ddy_pos.z, v12);
  let v23 = vec2f(v22, p.ddy_pos.y);
  let v24 = select(v23, p.ddy_pos.xz, v16);
  let v18 = @noise(m, v14, 0.2, 0.31, v21, v24).z;
  let v26 = @noise(m, v14, 0.3030303, 0.17, v21, v24).z;
  let v28 = mix(ng.y, v9.y, 0.85);
  var v30 = v18;
  var v31 = v26;
  let v32 = ng.y < 0.75;
  if (v32) {
    let v33 = @noise(m, v15, 0.3030303, 0.17, v20, v23);
    let v35 = smoothstep(0.4, 0.75, ng.y);
    v30 = mix(v33.y, @noise(m, wp.xz, 0.2, 0.31, p.ddx_pos.xz, p.ddy_pos.xz).z, v35);
    v31 = mix(v33.z, @noise(m, wp.xz, 0.3030303, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).z, v35);
  }
  let v40 = v30 - 0.5;
  let v43 = v31 - 0.5;
  v39 = smoothstep(0.5, 0.9, (((v28 + (v40 * 0.16)) + (v43 * 0.3)) + ((v6 - 0.5) * 0.24)));
  let v51 = v39 > 0.001;
  let v64 = (sin(((wp.x * 0.042) + (wp.z * 0.024))) * 1.9) + (sin(((wp.z * 0.055) - (wp.x * 0.028))) * 1.15);
  let v53 = (wp.y - v64) + ((v18 - 0.5) * 0.5);
  var v69 = vec3f(0.0);
  v69 = ws_tex(m, $strata, vec2f(0.5, (v53 * 0.001953125)), vec2f(0.0, (p.ddx_pos.y * 0.001953125)), vec2f(0.0, (p.ddy_pos.y * 0.001953125))).xyz;
  let v80 = wp.x + wp.z;
  let v85 = p.ddx_pos.x + p.ddx_pos.z;
  let v89 = p.ddy_pos.x + p.ddy_pos.z;
  let v95 = vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x);
  let v98 = smoothstep(0.36, 0.66, ws_tex(m, $noise, vec2f((v8 * 0.01351351), ((v64 * 0.2) + (v80 * 0.001639344))), vec2f((v19 * 0.01351351), (v85 * 0.001639344)), vec2f((v22 * 0.01351351), (v89 * 0.001639344))).y) * ((v95.w * 0.5) + 0.75);
  let v99 = v98 * 4.6;
  let v100 = v99 * 0.5;
  let v104 = v95.w - 0.5;
  let v105 = v104 * 2.6;
  v69 = mix(v69, vec3f(0.4534565, 0.2427964, 0.1390225), ((@fall((v100 - 0.5), (v100 + 0.12), abs(((v53 - 286.8) + v105))) * smoothstep(0.35, 1.3, v99)) * 0.72));
  let v113 = v98 * 3.6;
  let v114 = v113 * 0.5;
  v69 = mix(v69, vec3f(0.4534565, 0.2427964, 0.1390225), ((@fall((v114 - 0.5), (v114 + 0.12), abs(((v53 - 110.5) + v105))) * smoothstep(0.35, 1.3, v113)) * 0.72));
  let v129 = min(length((wp.xz - vec2f(92.40122, 414.6194))), length((wp.xz - vec2f(448.9734, 190.9671))));
  v69 = mix(v69, vec3f(0.6387795, 0.3111805, 0.1061561), (((@fall(18.0, 46.0, v129) * smoothstep(14.5, 17.5, v129)) * @fall(0.8, 1.15, abs(((wp.y - 35.0) + (v104 * 2.4))))) * 0.45));
  v69 = v69 * @tint(mix(vec3f(1.14, 1.12, 0.84), vec3f(0.84, 0.74, 1.12), smoothstep(0.2, 0.8, v95.w)), (((smoothstep(0.0, 1.0, @loud(m, wp, sn, p.dist)) * 0.75) + 0.25) * 0.75));
  v69 = v69 * ((v104 * 0.405) + 1.0);
  v69 = v69 * (1.0 - (smoothstep(0.56, 0.78, ws_tex(m, $noise, (vec2f(v80, wp.y) * vec2f(0.04347826, 0.01111111)), (vec2f(v85, p.ddx_pos.y) * vec2f(0.04347826, 0.01111111)), (vec2f(v89, p.ddy_pos.y) * vec2f(0.04347826, 0.01111111))).y) * 0.22));
  v69 = v69 * ((v18 * 0.28) + 0.86);
  var v193 = v69;
  let v197 = select(0.0, 1.0, v51) > 0.5;
  if (v197) {
    var v198 = mix(vec3f(0.2673581, 0.1390225, 0.1165758), vec3f(0.4995053, 0.183549, 0.07382777), smoothstep(40.0, 105.0, wp.y));
    v198 = mix(v198, vec3f(0.4995053, 0.1701384, 0.07805659), smoothstep(170.0, 235.0, wp.y));
    v198 = mix(v198, vec3f(0.4205079, 0.2309981, 0.1332085), smoothstep(290.0, 350.0, wp.y));
    let v286 = v198 * vec3f(0.84, 0.62, 0.5);
    v198 = mix(v198, v286, ((smoothstep(0.42, 0.66, @noise(m, wp.xz, 0.008333333, 0.37, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.45) * @fall(2500.0, 8000.0, p.dist)));
    let v293 = v198 * vec3f(1.14, 1.1, 1.02);
    v198 = mix(v198, v293, (@fall(0.3, 0.55, @noise(m, wp.xz, 0.003225806, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.55));
    v198 = v198 * vec3f(0.776, 0.752, 0.776);
    v198 = v198 * (((mix(0.5, v6, @fall(900.0, 3000.0, p.dist)) * 0.16) + (mix(0.5, v26, @fall(90.0, 360.0, p.dist)) * 0.14)) + 0.86);
    v198 = v198 * @tint(vec3f(0.72, 0.62, 0.58), (((smoothstep(0.42, 0.68, @noise(m, wp.xz, 0.02702703, 0.71, p.ddx_pos.xz, p.ddy_pos.xz).y) * 0.6) * @fall(800.0, 2600.0, p.dist)) + ((smoothstep(0.46, 0.64, @noise(m, wp.xz, 0.08, 0.23, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.4) * @fall(280.0, 900.0, p.dist))));
    v198 = v198 * ((mix(0.5, @detail(m, wp.xz, 0.02631579, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y, @fall(700.0, 2400.0, p.dist)) * 0.12) + 0.94);
    let v327 = mix(v198, v69, 0.85);
    v198 = mix(v198, v327, @fall(0.78, 0.97, v28));
    v193 = mix(v69, v198, v39);
    let v335 = (v26 - 0.5) * 0.5;
    let v338 = v335 > 0.07;
    if (v338) {
      let v350 = v39 * ((smoothstep(0.7, 0.95, v28) * 0.7) + 0.3);
      v193 = mix(v193, (vec3f(0.4423229, 0.2195197, 0.1061561) * ((v26 * 0.26) + 0.86)), (smoothstep(0.32, 0.68, (v335 + ((@noise(m, wp.xz, 0.1111111, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.5))) * v350));
    }
  }
  var v356 = 0.0;
  let v357 = v95.z * 255.0;
  let v365 = floor(((floor((v357 + 0.5)) + (floor((v95.w * 4.99)) * 0.1666667)) + 0.01));
  let v366 = v365 < 2.5;
  if (v366) {
    let v367 = v69 * vec3f(0.8, 0.7, 0.7);
    let v368 = dot(v69, vec3f(0.3, 0.5, 0.2));
    let v384 = max(((@fall(0.2, 0.6, (v365 - 2.0)) * smoothstep(7.0, 24.0, v129)) * @fall(55.0, 70.0, wp.y)), (@fall(0.2, 0.6, abs((v365 - 3.0))) * @fall(97.0, 113.0, wp.y)));
    v193 = mix(mix(v367, ((vec3f(0.4, 0.46, 0.92) * v368) * ((v95.w * 0.7) + 0.65)), v384), (mix(vec3f(0.07382777, 0.04614884, 0.04455263), vec3f(0.02775528, 0.03561437, 0.08690125), v384) * ((v26 * 0.3) + 0.8)), v39);
    v356 = v384;
  } else {
    let v391 = v365 > 2.5;
    let v392 = v365 < 3.5;
    let v393 = v391 && v392;
    if (v393) {
      v356 = 1.0;
    } else {
      let v394 = v365 > 3.5;
      if (v394) {
        let v403 = step(0.6, abs(ng.y));
        let v404 = mix(((vec2f((v80 * 0.7), wp.y) * 0.01333333) + (wp.zx * 0.006060606)), ((wp.xz * 0.01538462) + 0.3), v403);
        let v411 = mix(((vec2f((v85 * 0.7), p.ddx_pos.y) * 0.01333333) + (p.ddx_pos.zx * 0.006060606)), (p.ddx_pos.xz * 0.01538462), v403);
        let v418 = mix(((vec2f((v89 * 0.7), p.ddy_pos.y) * 0.01333333) + (p.ddy_pos.zx * 0.006060606)), (p.ddy_pos.xz * 0.01538462), v403);
        let v421 = (@noise(m, v404, 5.5, 0.0, v411, v418).z * 0.09) + 0.02;
        let v448 = abs((fract(((ws_tex(m, $noise, v404, v411, v418).x + ((@noise(m, v404, 5.3, 0.0, v411, v418).y - 0.5) * 0.028)) * 5.0)) - 0.5)) / max(((length(vec2f((ws_tex(m, $noise, (v404 + vec2f(0.005859375, 0.0)), v411, v418).x - ws_tex(m, $noise, (v404 - vec2f(0.005859375, 0.0)), v411, v418).x), (ws_tex(m, $noise, (v404 + vec2f(0.0, 0.005859375)), v411, v418).x - ws_tex(m, $noise, (v404 - vec2f(0.0, 0.005859375)), v411, v418).x))) * 426.6667) / mix(75.0, 65.0, v403)), 0.05);
        let v464 = smoothstep(0.24, 0.46, @noise(m, v404, 2.1, 0.71, v411, v418).y) * smoothstep(0.26, 0.48, ws_tex(m, $noise, (((wp.xz * 0.01886792) + (wp.y * 0.03225806)) + 0.4), ((p.ddx_pos.xz * 0.01886792) + (p.ddx_pos.y * 0.03225806)), ((p.ddy_pos.xz * 0.01886792) + (p.ddy_pos.y * 0.03225806))).x);
        let v466 = @noise(m, wp.xz, 0.1428571, 0.2, p.ddx_pos.xz, p.ddy_pos.xz);
        let v467 = smoothstep(0.3, 0.7, v466.y);
        let v468 = mix(0.7, 0.5, v467);
        let v473 = wp.xz + ((@noise(m, wp.xz, 0.01639344, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).xy - 0.5) * vec2f(5.0, 2.4));
        let v474 = @detail(m, v473, 0.008264463, 0.29, p.ddx_pos.xz, p.ddy_pos.xz);
        let v478 = step(0.6, ng.y);
        let v479 = smoothstep(0.12, 0.4, @noise(m, wp.xz, 0.01754386, 0.43, p.ddx_pos.xz, p.ddy_pos.xz).y) * v478;
        let v481 = @detail(m, v473, 0.0212766, 0.61, p.ddx_pos.xz, p.ddy_pos.xz);
        let v485 = smoothstep(0.18, 0.5, @noise(m, wp.xz, 0.02631579, 0.9, p.ddx_pos.xz, p.ddy_pos.xz).y) * v478;
        let v490 = @detail(m, v473, 0.05882353, 0.33, p.ddx_pos.xz, p.ddy_pos.xz);
        let v497 = max((@fall((v421 * 0.35), v421, v448) * v464), max((max((smoothstep((v468 - 0.15), 0.97, v474.x) * v479), (smoothstep(v468, 0.97, v481.x) * v485)) * mix(0.3, 1.0, v467)), (((smoothstep(0.6, 0.98, v490.x) * v485) * smoothstep(0.55, 0.75, v466.y)) * 0.45)));
        let v498 = wp.xz - vec2f(394.0, 422.0);
        let v500 = atan2(v498.x, v498.y) * 21.0;
        let v501 = vec2f(v500, wp.y);
        let v502 = mix(v501, wp.xz, v478);
        let v508 = (v498.y * v498.y) + (v498.x * v498.x);
        let v511 = vec2f(((((v498.y * p.ddx_pos.x) - (v498.x * p.ddx_pos.z)) / v508) * 21.0), p.ddx_pos.y);
        let v512 = mix(v511, p.ddx_pos.xz, v478);
        let v518 = vec2f(((((v498.y * p.ddy_pos.x) - (v498.x * p.ddy_pos.z)) / v508) * 21.0), p.ddy_pos.y);
        let v519 = mix(v518, p.ddy_pos.xz, v478);
        let v520 = @noise(m, v502, 0.2, 0.31, v512, v519);
        let v522 = (v520.z * 0.5) + 0.75;
        v0 = v497 * v522;
        let v525 = v501 + vec2f(7.1, 3.3);
        let v528 = v511 / vec2f(97.0, 61.0);
        let v529 = v518 / vec2f(97.0, 61.0);
        let v531 = ws_tex(m, $noise, ((v525 / vec2f(97.0, 61.0)) + 0.169), v528, v529).xy - 0.5;
        let v538 = ((v525.y + (v531.x * 10.0)) + (v525.x * 0.06)) * 0.1333333;
        let v539 = floor(v538);
        let v545 = ((@die(dot(vec2f(v539, 7.7), vec2f(127.1, 311.7))) * 0.9) + 0.55) * 13.0;
        let v551 = ((v525.x + (v531.y * 6.0)) / v545) + (@die(dot(vec2f(v539, 3.1), vec2f(127.1, 311.7))) * 9.7);
        let v553 = vec2f(floor(v551), v539);
        let v557 = fract(v551);
        let v564 = fract(v538);
        let v573 = ws_tex(m, $noise, ((v501 / vec2f(97.0, 61.0)) + 0.0598), v528, v529).xy - 0.5;
        let v580 = ((wp.y + (v573.x * 5.0)) + (v500 * 0.06)) * 0.4;
        let v581 = floor(v580);
        let v587 = ((@die(dot(vec2f(v581, 7.7), vec2f(127.1, 311.7))) * 0.9) + 0.55) * 4.6;
        let v593 = ((v500 + (v573.y * 3.0)) / v587) + (@die(dot(vec2f(v581, 3.1), vec2f(127.1, 311.7))) * 9.7);
        let v595 = vec2f(floor(v593), v581);
        let v600 = fract(v593);
        let v607 = fract(v580);
        let v613 = v501 + vec2f(31.7, 11.3);
        let v617 = ws_tex(m, $noise, ((v613 / vec2f(97.0, 61.0)) + 0.0286), v528, v529).xy - 0.5;
        let v624 = ((v613.y + (v617.x * 4.0)) + (v613.x * 0.06)) * 1.25;
        let v625 = floor(v624);
        let v631 = ((@die(dot(vec2f(v625, 7.7), vec2f(127.1, 311.7))) * 0.9) + 0.55) * 2.2;
        let v637 = ((v613.x + (v617.y * 2.4)) / v631) + (@die(dot(vec2f(v625, 3.1), vec2f(127.1, 311.7))) * 9.7);
        let v643 = ((((@die(dot(v553, vec2f(127.1, 311.7))) * 0.22) + (step((v557 + ((@die(dot((v553 + vec2f(13.7, 5.3)), vec2f(127.1, 311.7))) - 0.5) * 0.5)), ((v564 * 0.6) + 0.2)) * 0.13)) + (@die(dot(v595, vec2f(127.1, 311.7))) * 0.35)) + (step((v600 + ((@die(dot((v595 + vec2f(13.7, 5.3)), vec2f(127.1, 311.7))) - 0.5) * 0.7)), ((v607 * 0.7) + 0.15)) * 0.2)) + (@die(dot(vec2f(floor(v637), v625), vec2f(127.1, 311.7))) * 0.1);
        let v651 = mix(v643, (((((v474.y * 0.45) + (v481.y * 0.35)) + (v490.y * 0.2)) * 0.5) + 0.32), v478);
        let v664 = fract(v624);
        let v690 = fract(v637);
        let v703 = mix(((((@fall(0.0, 0.22, v607) * 0.6) + (@fall(0.0, 0.1, v564) * 0.5)) + (@fall(0.0, 0.2, v664) * 0.12)) + (((@fall(0.0, 0.09, (min(v600, (1.0 - v600)) * v587)) * 0.6) + (@fall(0.0, 0.14, (min(v557, (1.0 - v557)) * v545)) * 0.6)) + (@fall(0.0, 0.05, (min(v690, (1.0 - v690)) * v631)) * 0.12))), (max(max(v474.x, (v481.x * 0.85)), (v490.x * 0.7)) * 0.6), v478);
        let v716 = ((mix(vec3f(0.001963416, 0.001433135, 0.009021492), mix(vec3f(0.3488648, 0.3021255, 0.6253447), vec3f(0.2120444, 0.1869885, 0.3992933), v478), (v651 * mix(((v651 * 0.95) + 0.2), ((v651 * 0.6) + 0.4), v478))) * (mix((((smoothstep(0.8, 0.97, v607) * 0.7) + (smoothstep(0.88, 0.98, v564) * 0.5)) + (smoothstep(0.75, 0.95, v664) * 0.12)), 0.0, v478) + 1.0)) * (1.0 - min(v703, 0.85))) * mix(((smoothstep(0.3, 0.7, ws_tex(m, $noise, ((v501 / vec2f(64.0, 41.0)) + 0.37), (v511 / vec2f(64.0, 41.0)), (v518 / vec2f(64.0, 41.0))).y) * 0.8) + 0.36), 1.3, v478);
        let v717 = @noise(m, v502, 0.3030303, 0.17, v512, v519);
        let v735 = v497 * v522;
        v193 = mix((((v716 * ((v717.z * 0.34) + 0.8)) * ((v520.z * 0.2) + 0.9)) * mix(1.0, ((clamp(((@detail(m, wp.xz, 0.1587302, 0.47, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5) * 1.5), -0.35, 0.6) + ((@detail(m, wp.xz, 0.3448276, 0.11, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5) * 0.5)) + 1.0), v478)), vec3f(0.4877652, 0.5479935, 0.7226725), v735);
        let v744 = @fall(v421, 0.6, v448);
        let v765 = max((ws_tex(m, $detail, ((v473 * 0.008264463) + 0.29), ((p.ddx_pos.xz * 0.008264463) * 6.062866), ((p.ddy_pos.xz * 0.008264463) * 6.062866)).x * v479), ((ws_tex(m, $detail, ((v473 * 0.0212766) + 0.61), ((p.ddx_pos.xz * 0.0212766) * 6.062866), ((p.ddy_pos.xz * 0.0212766) * 6.062866)).x * v485) * 0.8));
        v742 = vec3f(0.34, 0.62, 1.5) * ((v735 * 1.4) + (((((v744 * v744) * v464) * 0.6) + ((v765 * v765) * 0.55)) * ((((v651 * 0.9) + 0.35) * ((v717.z * 0.5) + 0.6)) * (1.0 - (min(v703, 0.8) * 0.6)))));
      }
    }
  }
  let v781 = v356 > 0.0;
  if (v781) {
    let v782 = dot(v69, vec3f(0.3, 0.5, 0.2));
    let v784 = mix(v69, vec3f(v782), 0.5);
    let v800 = max(((@fall(0.2, 0.6, (v365 - 2.0)) * smoothstep(7.0, 24.0, v129)) * @fall(55.0, 70.0, wp.y)), (@fall(0.2, 0.6, abs((v365 - 3.0))) * @fall(97.0, 113.0, wp.y)));
    let v806 = mix(mix((v784 * vec3f(0.6, 0.54, 0.52)), ((vec3f(0.38, 0.34, 0.94) * v782) * (v95.w + 0.52)), v800), (mix(vec3f(0.08690125, 0.05459228, 0.05112205), vec3f(0.05112205, 0.04145189, 0.08241421), v800) * ((v26 * 0.35) + 0.75)), v39);
    let v814 = v15 + ((ws_tex(m, $noise, ((v15 / vec2f(53.0, 37.0)) + 0.23), (v20 / vec2f(53.0, 37.0)), (v23 / vec2f(53.0, 37.0))).xy - 0.5) * vec2f(1.6, 0.9));
    let v815 = v814 / vec2f(54.0, 25.0);
    let v817 = v20 / vec2f(54.0, 25.0);
    let v818 = v23 / vec2f(54.0, 25.0);
    let v819 = ws_tex(m, $detail, (v815 + 0.13), v817, v818);
    let v826 = ws_tex(m, $detail, ((v814 / vec2f(17.0, 9.0)) + 0.57), (v20 / vec2f(17.0, 9.0)), (v23 / vec2f(17.0, 9.0)));
    let v845 = 1.0 - v39;
    v193 = mix(v193, (v806 * mix(1.0, ((((((v819.y - 0.5) * 0.55) + ((v826.y - 0.5) * 0.3)) + 1.04) * (1.0 - max((smoothstep(0.6, 0.95, v819.x) * 0.6), (smoothstep(0.72, 0.97, v826.x) * 0.34)))) + (max((ws_tex(m, $detail, (v815 + vec2f(0.13, 0.126)), v817, v818).x - v819.x), 0.0) * 0.5)), ((mix(1.0, 0.42, v800) * v845) * @fall(0.0, 0.3, p.extra.z)))), v356);
  }
  if (v197) {
    let v852 = ng.y > 0.55;
    if (v852) {
      let v856 = smoothstep(0.35, 0.6, @noise(m, wp.xz, 0.05882353, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).x);
      var v861 = vec4f(0.0);
      let v862 = p.dist < 170.0;
      if (v862) {
        let v866 = @detail(m, wp.xz, 0.04761905, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v870 = abs(v866);
        let v878 = abs((ws_tex(m, $detail, (((wp.xz * 0.04761905) + 0.63) + vec2f(-0.003486302, 0.001961045)), (p.ddx_pos.xz * 0.04761905), (p.ddy_pos.xz * 0.04761905)).z - 0.5));
        v861 = (vec4f(smoothstep(0.06, 0.12, v866), smoothstep(0.06, 0.12, (v866 * -1.0)), max((v870 - v878), 0.0), max((v878 - v870), 0.0)) * ((v856 * 0.85) + 0.15)) * @fall(50.0, 170.0, p.dist);
      }
      let v888 = v28 > 0.8;
      let v889 = p.dist < 420.0;
      let v890 = v888 && v889;
      let v891 = v365 < 3.5;
      let v892 = v890 && v891;
      if (v892) {
        let v895 = @detail(m, wp.xz, 0.125, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v899 = abs(v895);
        let v906 = abs((ws_tex(m, $detail, ((wp.xz * 0.125) + vec2f(-0.004357878, 0.002451306)), (p.ddx_pos.xz * 0.125), (p.ddy_pos.xz * 0.125)).z - 0.5));
        let v915 = (vec4f(smoothstep(0.06, 0.12, v895), smoothstep(0.06, 0.12, (v895 * -1.0)), max((v899 - v906), 0.0), max((v906 - v899), 0.0)) * ((v856 * 0.75) + 0.25)) + v861;
        let v917 = @detail(m, wp.xz, 0.1960784, 0.27, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v921 = abs(v917);
        let v929 = abs((ws_tex(m, $detail, (((wp.xz * 0.1960784) + 0.27) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.1960784), (p.ddy_pos.xz * 0.1960784)).z - 0.5));
        var v893 = v915 + (vec4f(smoothstep(0.06, 0.12, v917), smoothstep(0.06, 0.12, (v917 * -1.0)), max((v921 - v929), 0.0), max((v929 - v921), 0.0)) * v856);
        let v937 = @fall(14.0, 60.0, p.dist) * smoothstep(6.0, 11.0, p.dist);
        let v940 = v937 > 0.001;
        if (v940) {
          let v942 = @detail(m, wp.xz, 0.3703704, 0.41, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
          let v946 = abs(v942);
          let v954 = abs((ws_tex(m, $detail, (((wp.xz * 0.3703704) + 0.41) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.3703704), (p.ddy_pos.xz * 0.3703704)).z - 0.5));
          v893 = v893 + (vec4f(smoothstep(0.06, 0.12, v942), smoothstep(0.06, 0.12, (v942 * -1.0)), max((v946 - v954), 0.0), max((v954 - v946), 0.0)) * v937);
        }
        let v963 = v39 * smoothstep(0.8, 0.93, v28);
        v893 = v893 * (((v963 * smoothstep(0.55, 0.8, ng.y)) * 1.6) * @fall(252.0, 420.0, p.dist));
        let v970 = dot(v193, vec3f(0.3, 0.5, 0.2));
        let v974 = clamp(v893.x, 0.0, 1.0);
        v193 = mix(v193, ((vec3f(v970) * vec3f(1.12, 1.04, 0.96)) + 0.03), (v974 * 0.7));
        let v977 = clamp(v893.y, 0.0, 1.0);
        v193 = v193 * (1.0 - (v977 * 0.25));
        let v981 = clamp(v893.z, 0.0, 0.5);
        let v984 = clamp(v893.w, 0.0, 0.5);
        v193 = v193 * ((1.0 + (v981 * 0.9)) - (v984 * 0.9));
      }
      let v988 = p.dist < 11.0;
      let v989 = v28 > 0.6;
      let v990 = v988 && v989;
      let v991 = v990 && v891;
      if (v991) {
        let v994 = @fall(6.0, 11.0, p.dist) * v39;
        let v992 = v994 * smoothstep(0.55, 0.8, ng.y);
        let v997 = v856 * smoothstep(0.8, 0.93, v28);
        v193 = v193 * ((((dot(@noise(m, wp.xz, 1.052632, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).yz, vec2f(0.4, 0.6)) - dot(@noise(m, (wp.xz + vec2f(-0.01394521, 0.00784418)), 1.052632, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).yz, vec2f(0.4, 0.6))) * ((v997 * 1.1) + 0.45)) * v992) + 1.0);
        let v1012 = v997 > 0.02;
        if (v1012) {
          let v1013 = @stone(m, wp.xz, vec2f(-0.8715755, 0.4902612), 0.12, 0.8775826, 0.4794255, 71.0, (v997 * 0.6));
          v193 = v193 * (((v1013.d * v992) * -0.42) + 1.0);
          let v1022 = v193 * mix(vec3f(0.72, 0.68, 0.74), vec3f(1.26, 1.24, 1.2), v1013.b);
          v193 = mix(v193, (v1022 * ((dot(v1013.c, vec2f(-0.8715755, 0.4902612)) * 0.9) + 1.0)), (v1013.a * v992));
        }
      }
    }
  }
  let v1038 = v39 * 0.85;
  let v1042 = normalize(mix(ng, v9.xyz, v1038));
  var v1043 = vec3f(0.0);
  let v1047 = (v1042.y * 0.5) + 0.5;
  var v1045 = mix(vec3f(0.7, 0.31, 0.23), vec3f(0.62, 0.41, 0.54), ((v1047 * v1047) * ((v1047 * -2.0) + 3.0)));
  var v1053 = 0.0;
  var v1056 = vec3f(1.0);
  let v1058 = normalize(v9.xyz);
  let v1062 = smoothstep(45.0, 170.0, length((wp - eye))) * 0.4;
  let v1064 = normalize(mix(v1042, v1058, v1062));
  let v1057 = dot(v1064, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v1075 = @fall(0.5, 0.85, v1042.y);
  v1043 = ((vec3f(5.3, 3.1, 1.28) * v9.w) * mix(clamp((max(dot(v1042, vec3f(-0.9800037, 0.1960007, -0.03430013)), 0.0) / max(dot(v1058, vec3f(-0.9800037, 0.1960007, -0.03430013)), 0.12)), 0.0, 2.0), 1.0, v1062)) * v1075;
  v1053 = smoothstep(-0.15, 0.8, v1057);
  v1045 = v1045 * @tint(vec3f(0.48, 0.56, 0.78), (v1075 * @fall(-0.35, 0.25, v1057)));
  let v1084 = @fall(80.0, 150.0, wp.y);
  v1056 = @tint(vec3f(0.22, 0.62, 1.6), ((v1075 * @fall(-0.2, 0.45, v1057)) * v1084));
  v1045 = v1045 * v1056;
  let v1091 = normalize(mix(v1042, v1058, (v1062 * 0.6)));
  let v1088 = max(dot(v1091, vec3f(0.9, 0.12, 0.42)), (dot(v1091, vec3f(0.42, -0.1, 0.9)) * @fall(40.0, 60.0, length((wp.xz - vec2f(256.0, 186.0)))))) + (v104 * 0.3);
  v1043 = v1043 + ((mix((vec3f(1.7, 1.25, 1.15) * smoothstep(0.44, 0.72, v1088)), vec3f(3.3, 2.3, 1.35), smoothstep(0.72, 0.98, v1088)) * ((v104 * 1.1) + 1.0)) * ((v1075 * v1084) * smoothstep(0.0, 0.12, p.extra.z)));
  v1045 = v1045 * (((dot(v1064, vec3f(-0.2, 0.25, -0.95)) * v1075) * 0.6) + 1.0);
  let v1121 = (dot(v1042, vec3f(-0.8197172, 0.3397925, 0.4610909)) * 0.5) + 0.5;
  var v1118 = mix(vec3f(0.34, 0.2, 0.36), vec3f(1.5, 0.76, 0.52), (v1121 * v1121));
  v1118 = mix(vec3f(0.24, 0.17, 0.38), vec3f(2.4, 1.36, 0.74), v1053);
  let v1125 = smoothstep(0.0, 0.1, p.extra.z);
  let v1126 = 1.0 - p.extra.z;
  let v1130 = (((v1125 * v1126) * v1126) * 5.5) * v1056;
  v1118 = v1118 * v1130;
  let v1135 = (dot(v1042, vec3f(0.62, -0.45, 0.64)) * 0.5) + 0.5;
  let v1136 = v1135 * v1135;
  let v1138 = 1.0 - v1125;
  var v1132 = mix(vec3f(0.05, 0.03, 0.13), vec3f(0.12, 0.095, 0.21), v1136) * v1138;
  let v1142 = abs((wp.x - 323.0));
  let v1143 = v1142 < 34.0;
  let v1144 = wp.z > 465.0;
  let v1145 = v1143 && v1144;
  let v1146 = v357 > 2.0;
  let v1147 = v1145 && v1146;
  let v1148 = v357 < 3.0;
  let v1149 = v1147 && v1148;
  let v1150 = select(v357, 3.0, v1149);
  let v1162 = max(((@fall(0.2, 0.6, (v1150 - 2.0)) * smoothstep(7.0, 24.0, v129)) * @fall(55.0, 70.0, wp.y)), (@fall(0.2, 0.6, abs((v1150 - 3.0))) * @fall(97.0, 113.0, wp.y)));
  v1132 = v1132 + ((mix(vec3f(0.045, 0.06, 0.14), vec3f(0.24, 0.31, 0.6), v1136) * v1162) * v1138);
  v1132 = v1132 + ((mix(vec3f(0.07, 0.075, 0.15), vec3f(0.42, 0.44, 0.78), v1135) * ((v1162 * max(@fall(2.4, 2.6, v357), (smoothstep(460.0, 470.0, wp.z) * @fall(34.0, 37.0, v1142)))) * smoothstep(12.0, 30.0, v1142))) * v1138);
  v1132 = v1132 + ((((mix(vec3f(0.8, 0.44, 0.52), vec3f(1.25, 0.72, 0.8), v1135) * ((v95.w * 0.7) + 0.65)) / max(v95.x, 0.16)) * ((smoothstep(2.6, 2.85, v357) * @fall(3.1, 3.35, v357)) * smoothstep(1.08, 1.25, length(((wp - vec3f(322.0, 28.0, 454.0)) / vec3f(32.0, 13.0, 25.0)))))) * v1138);
  let v1198 = v1045 * (p.extra.z + ((v1125 * 0.5) * v1126));
  let v1200 = (v1198 + vec3f(0.01, 0.009, 0.016)) + v1132;
  v1043 = v1043 + (v1200 * 1.8);
  v1043 = v1043 + v1118;
  let v1204 = vec3f(0.03637973, 0.01774621, 0.012866) * v1056;
  v1043 = v1043 + v1204;
  var v1206 = vec3f(0.0);
  let v1207 = max(dot(v1042, vec3f(-0.8443419, 0.2480254, 0.4749423)), 0.0) * smoothstep(0.0, 0.03, p.extra.z);
  let v1212 = v1207 > 0.0;
  if (v1212) {
    v1206 = ((((vec3f(0.6, 0.7, 1.1) * (1.0 - p.sun)) * p.extra.w) + p.sun) * vec3f(4.6895, 3.1295, 1.992)) * v1207;
  }
  let v1219 = v193.xyz;
  let v1220 = v0 * 0.6;
  let v1223 = v1043 * v95.x;
  let v1225 = (v1223 + p.col.rgb) + v1206;
  let v1227 = vec3f(0.3111805, 0.4368128, 0.7969165) * v0;
  let v1229 = (v1227 * 0.05) + v742;
  return ((v1219 * (1.0 - v1220)) * v1225) + v1229;
}` },
  channel: { textures: ["cloud","detail","noise","strata"], code: `fn @noise(m: MaterialRow, q: vec2f, s: f32, o: f32, x: vec2f, y: vec2f) -> vec4f { return ws_tex(m, $noise, q * s + o, x * s, y * s); }
fn @fall(a: f32, b: f32, x: f32) -> f32 { return 1.0 - smoothstep(a, b, x); }
fn @tint(c: vec3f, k: f32) -> vec3f { return (c - 1.0) * k + 1.0; }
fn @die(x: f32) -> f32 { return fract(sin(x) * 43758.5453); }
fn @detail(m: MaterialRow, q: vec2f, s: f32, o: f32, x: vec2f, y: vec2f) -> vec4f { return ws_tex(m, $detail, q * s + o, x * s, y * s); }
struct @stone_out { a: f32, b: f32, c: vec2f, d: f32 }
fn @stone(m: MaterialRow, a0: vec2f, a1: vec2f, a2: f32, a3: f32, a4: f32, a5: f32, a6: f32) -> @stone_out {
  let v0 = vec2f(((a0.x * a3) - (a0.y * a4)), ((a0.x * a4) + (a0.y * a3))) / a2;
  let v9 = floor(v0.y);
  let v11 = v0.x + @die(((v9 * 12.9898) + ((a5 + 5.0) * 37.719)));
  let v18 = floor(v11);
  let v23 = (v18 * 12.9898) + (v9 * 78.233);
  let v20 = @die((v23 + (a5 * 37.719)));
  let v27 = @die((v23 + ((a5 + 1.0) * 37.719)));
  let v32 = @die((v23 + ((a5 + 2.0) * 37.719)));
  let v37 = (v20 * 0.24) + 0.2;
  let v40 = (vec2f((v11 - v18), (v0.y - v9)) - 0.5) - ((vec2f(v27, v32) - 0.5) * (0.96 - (v37 * 2.0)));
  let v52 = v27 * 6.283;
  let v51 = cos(v52);
  let v54 = sin(v52);
  let v56 = vec2f(((v40.x * v51) + (v40.y * v54)), ((v40.y * v51) - (v40.x * v54)));
  let v73 = v40 + (vec2f(((a1.x * a3) - (a1.y * a4)), ((a1.x * a4) + (a1.y * a3))) * 0.11);
  let v64 = vec2f(((v73.x * v51) + (v73.y * v54)), ((v73.y * v51) - (v73.x * v54)));
  var v81 = vec3f(-9.0, 0.0, 0.0);
  var v82 = -9.0;
  let v85 = v20 * 5.0;
  let v83 = v37 * ((fract(((v32 * 3.7) + v85)) * 0.42) + 0.58);
  let v91 = dot(v56, vec2f(0.9800666, 0.1986693)) / v83;
  let v95 = v91 > -9.0;
  v81 = select(vec3f(-9.0, 0.0, 0.0), vec3f(v91, 0.9800666, 0.1986693), v95);
  v82 = max(-9.0, (dot(v64, vec2f(0.9800666, 0.1986693)) / v83));
  let v100 = v37 * ((fract(((v32 * 6.0) + v85)) * 0.42) + 0.58);
  let v107 = dot(v56, vec2f(0.5763019, 0.8172369)) / v100;
  let v111 = v107 > v81.x;
  v81 = select(v81, vec3f(v107, 0.5763019, 0.8172369), v111);
  v82 = max(v82, (dot(v64, vec2f(0.5763019, 0.8172369)) / v100));
  let v116 = v37 * ((fract(((v32 * 8.3) + v85)) * 0.42) + 0.58);
  let v123 = dot(v56, vec2f(-0.8636185, 0.5041459)) / v116;
  let v127 = v123 > v81.x;
  v81 = select(v81, vec3f(v123, -0.8636185, 0.5041459), v127);
  v82 = max(v82, (dot(v64, vec2f(-0.8636185, 0.5041459)) / v116));
  let v132 = v37 * ((fract(((v32 * 10.6) + v85)) * 0.42) + 0.58);
  let v139 = dot(v56, vec2f(-0.5585104, -0.8294975)) / v132;
  let v143 = v139 > v81.x;
  v81 = select(v81, vec3f(v139, -0.5585104, -0.8294975), v143);
  v82 = max(v82, (dot(v64, vec2f(-0.5585104, -0.8294975)) / v132));
  let v148 = v37 * ((fract(((v32 * 12.9) + v85)) * 0.42) + 0.58);
  let v155 = dot(v56, vec2f(0.06396732, -0.997952)) / v148;
  let v159 = v155 > v81.x;
  v81 = select(v81, vec3f(v155, 0.06396732, -0.997952), v159);
  v82 = max(v82, (dot(v64, vec2f(0.06396732, -0.997952)) / v148));
  let v164 = step(fract((v20 * 7.3)), a6);
  let v169 = @fall(0.96, 1.03, v81.x);
  let v168 = v164 * v169;
  let v171 = (fract(((v32 * 5.3) + v27)) * 0.56) + 0.3;
  let v177 = smoothstep((v171 - 0.03), (v171 + 0.03), v81.x);
  let v185 = v81.y * v51;
  let v186 = v81.z * v54;
  let v188 = v81.y * v54;
  let v189 = v81.z * v51;
  let v181 = mix(((vec2f(v20, v32) - 0.5) * 0.6), (vec2f((v185 - v186), (v188 + v189)) * ((v171 * 0.55) + 0.25)), v177);
  let v203 = @fall(0.85, 1.15, v82);
  return @stone_out(v168, v27, vec2f(((v181.x * a3) + (v181.y * a4)), ((v181.y * a3) - (v181.x * a4))), ((v164 * v203) * (1.0 - v168)));
}
fn @look(p: PixelIn, m: MaterialRow, wp: vec3f, eye: vec3f, sn: vec3f, ng: vec3f) -> vec3f {
  var v39 = 0.0;
  var v2 = vec2f(0.0);
  v2 = vec2f(0.0);
  let v6 = @noise(m, wp.xz, 0.02173913, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y;
  let v9 = vec4f(sn.x, sn.y, sn.z, p.extra.y);
  let v12 = abs(v9.x) > abs(v9.z);
  let v8 = select(wp.x, wp.z, v12);
  let v15 = vec2f(v8, wp.y);
  let v16 = ng.y > 0.6;
  let v14 = select(v15, wp.xz, v16);
  let v19 = select(p.ddx_pos.x, p.ddx_pos.z, v12);
  let v20 = vec2f(v19, p.ddx_pos.y);
  let v21 = select(v20, p.ddx_pos.xz, v16);
  let v22 = select(p.ddy_pos.x, p.ddy_pos.z, v12);
  let v23 = vec2f(v22, p.ddy_pos.y);
  let v24 = select(v23, p.ddy_pos.xz, v16);
  let v18 = @noise(m, v14, 0.2, 0.31, v21, v24).z;
  let v26 = @noise(m, v14, 0.3030303, 0.17, v21, v24).z;
  let v28 = mix(ng.y, v9.y, 0.85);
  var v30 = v18;
  var v31 = v26;
  let v32 = ng.y < 0.75;
  if (v32) {
    let v33 = @noise(m, v15, 0.3030303, 0.17, v20, v23);
    let v35 = smoothstep(0.4, 0.75, ng.y);
    v30 = mix(v33.y, @noise(m, wp.xz, 0.2, 0.31, p.ddx_pos.xz, p.ddy_pos.xz).z, v35);
    v31 = mix(v33.z, @noise(m, wp.xz, 0.3030303, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).z, v35);
  }
  let v40 = v30 - 0.5;
  let v43 = v31 - 0.5;
  v39 = smoothstep(0.5, 0.9, (((v28 + (v40 * 0.16)) + (v43 * 0.3)) + ((v6 - 0.5) * 0.24)));
  let v51 = v39 > 0.001;
  let v64 = (sin(((wp.x * 0.042) + (wp.z * 0.024))) * 1.9) + (sin(((wp.z * 0.055) - (wp.x * 0.028))) * 1.15);
  let v53 = (wp.y - v64) + ((v18 - 0.5) * 0.5);
  var v69 = vec3f(0.0);
  v69 = ws_tex(m, $strata, vec2f(0.5, (v53 * 0.001953125)), vec2f(0.0, (p.ddx_pos.y * 0.001953125)), vec2f(0.0, (p.ddy_pos.y * 0.001953125))).xyz;
  let v80 = wp.x + wp.z;
  let v85 = p.ddx_pos.x + p.ddx_pos.z;
  let v89 = p.ddy_pos.x + p.ddy_pos.z;
  let v94 = vec4f(p.col.a, 0.3, 0.01960784, p.extra.x);
  let v97 = smoothstep(0.36, 0.66, ws_tex(m, $noise, vec2f((v8 * 0.01351351), ((v64 * 0.2) + (v80 * 0.001639344))), vec2f((v19 * 0.01351351), (v85 * 0.001639344)), vec2f((v22 * 0.01351351), (v89 * 0.001639344))).y) * ((v94.w * 0.5) + 0.75);
  let v98 = v97 * 4.6;
  let v99 = v98 * 0.5;
  let v103 = v94.w - 0.5;
  let v104 = v103 * 2.6;
  v69 = mix(v69, vec3f(0.4534565, 0.2427964, 0.1390225), ((@fall((v99 - 0.5), (v99 + 0.12), abs(((v53 - 286.8) + v104))) * smoothstep(0.35, 1.3, v98)) * 0.72));
  let v112 = v97 * 3.6;
  let v113 = v112 * 0.5;
  v69 = mix(v69, vec3f(0.4534565, 0.2427964, 0.1390225), ((@fall((v113 - 0.5), (v113 + 0.12), abs(((v53 - 110.5) + v104))) * smoothstep(0.35, 1.3, v112)) * 0.72));
  let v128 = min(length((wp.xz - vec2f(92.40122, 414.6194))), length((wp.xz - vec2f(448.9734, 190.9671))));
  v69 = mix(v69, vec3f(0.6387795, 0.3111805, 0.1061561), (((@fall(18.0, 46.0, v128) * smoothstep(14.5, 17.5, v128)) * @fall(0.8, 1.15, abs(((wp.y - 35.0) + (v103 * 2.4))))) * 0.45));
  v69 = v69 * @tint(mix(vec3f(1.14, 1.12, 0.84), vec3f(0.84, 0.74, 1.12), smoothstep(0.2, 0.8, v94.w)), (((smoothstep(0.0, 1.0, @loud(m, wp, sn, p.dist)) * 0.75) + 0.25) * 0.75));
  v69 = v69 * ((v103 * 0.405) + 1.0);
  v69 = v69 * (1.0 - (smoothstep(0.56, 0.78, ws_tex(m, $noise, (vec2f(v80, wp.y) * vec2f(0.04347826, 0.01111111)), (vec2f(v85, p.ddx_pos.y) * vec2f(0.04347826, 0.01111111)), (vec2f(v89, p.ddy_pos.y) * vec2f(0.04347826, 0.01111111))).y) * 0.22));
  v69 = v69 * ((v18 * 0.28) + 0.86);
  let v195 = smoothstep(0.05, 0.3, p.extra.z);
  let v199 = @fall(0.8, 0.97, v39);
  let v191 = (((smoothstep(0.0, 0.18, v28) * @fall(0.6, 0.76, v28)) * v195) * @fall(60.0, 150.0, p.dist)) * v199;
  let v201 = v191 > 0.004;
  if (v201) {
    let v202 = (p.dist * 0.0014) + 0.012;
    let v205 = ws_tex(m, $detail, (vec2f((v8 * 0.1639344), (wp.y * 0.212766)) + 0.61), vec2f((v19 * 0.1639344), (p.ddx_pos.y * 0.212766)), vec2f((v22 * 0.1639344), (p.ddy_pos.y * 0.212766)));
    let v217 = wp.y + ((ws_tex(m, $noise, vec2f((v8 * 0.01030928), (wp.y * 0.007633588)), vec2f((v19 * 0.01030928), (p.ddx_pos.y * 0.007633588)), vec2f((v22 * 0.01030928), (p.ddy_pos.y * 0.007633588))).y - 0.5) * 0.9);
    let v236 = floor((v217 * 0.2604167)) * 12.9898;
    let v242 = v205.y - 0.5;
    let v234 = floor((((v8 * 0.08695652) + (@die(((v236 + 391.165) + 1169.289)) * 6.0)) + (v242 * 0.06)));
    let v247 = v234 * 78.233;
    let v246 = @die(((v236 + v247) + 1207.008));
    let v252 = v246 < 0.68;
    let v254 = v246 < 0.3;
    let v251 = select(select(1.28, 0.96, v252), 0.48, v254);
    let v256 = ((v217 / v251) + (sin(((v217 * 2.7) + v234)) * 0.13)) + (v242 * 0.07);
    let v265 = floor(v256);
    let v267 = fract(v256);
    let v273 = v265 * 12.9898;
    let v269 = (((v8 / ((v251 * 1.5) + 0.9)) + (@die(((v273 + v247) + 792.099)) * 9.0)) + (((v267 - 0.5) * (@die(((v273 + 234.699) + 829.818)) - 0.5)) * 0.5)) + (v242 * 0.03);
    let v289 = floor(v269);
    let v291 = fract(v269);
    let v295 = v265 * 78.233;
    let v296 = (v289 * 12.9898) + v295;
    let v299 = (@die((v296 + 905.256)) * 0.4) + 0.3;
    let v304 = step(0.4, @die((v296 + 867.537)));
    let v306 = @die((((((v289 * 2.0) + (step(v299, v291) * v304)) * 12.9898) + v295) + 942.975));
    let v315 = 0.5 + (v306 * 0.36);
    let v318 = smoothstep((v315 - v202), (v315 + v202), v267);
    let v326 = ((smoothstep(0.3, 0.52, ws_tex(m, $noise, (vec2f((v8 * 0.03703704), (wp.y * 0.03225806)) + 0.4), vec2f((v19 * 0.03703704), (p.ddx_pos.y * 0.03225806)), vec2f((v22 * 0.03703704), (p.ddy_pos.y * 0.03225806))).y) * 0.45) + 0.55) * v191;
    let v343 = v306 - 0.5;
    var v342 = vec3f(((v343 * 0.42) + 1.0));
    v342 = v342 * ((v242 * 0.24) + 1.0);
    v342 = v342 * mix(vec3f(0.9, 0.87, 0.92), vec3f(1.24, 1.26, 1.2), v318);
    v342 = v342 * @tint(vec3f(0.42, 0.32, 0.42), (@fall(0.0, ((v306 * 0.16) + 0.09), v267) * 0.85));
    v342 = v342 * @tint(vec3f(0.48, 0.36, 0.44), ((@fall((v202 * 0.6), ((v202 * 1.6) + 0.02), (min(min(v291, (1.0 - v291)), mix(1.0, abs((v291 - v299)), v304)) * 1.7)) * ((v318 * -0.5) + 1.0)) * 0.85));
    v342 = v342 * (((((fract((((v267 * (v251 * 3.2)) + (v306 * 0.8)) + (v205.y * 0.3))) - 0.5) * 0.3) * step(0.9, v251)) * @fall(20.0, 45.0, p.dist)) + 1.0);
    v342 = v342 * @tint(vec3f(0.72, 0.62, 0.68), ((v205.x * @fall(9.0, 26.0, p.dist)) * 0.6));
    let v393 = @tint(v342, v326);
    v69 = v69 * v393;
    v2 = vec2f(((v343 * 0.7) + (v242 * 0.3)), (mix(-0.34, 0.42, v318) + ((v205.z - 0.5) * 0.3))) * v326;
  }
  var v404 = v69;
  var v407 = 0.0;
  let v408 = select(0.0, 1.0, v51) > 0.5;
  if (v408) {
    var v409 = mix(vec3f(0.2673581, 0.1390225, 0.1165758), vec3f(0.4995053, 0.183549, 0.07382777), smoothstep(40.0, 105.0, wp.y));
    v409 = mix(v409, vec3f(0.4995053, 0.1701384, 0.07805659), smoothstep(170.0, 235.0, wp.y));
    v409 = mix(v409, vec3f(0.4205079, 0.2309981, 0.1332085), smoothstep(290.0, 350.0, wp.y));
    let v497 = v409 * vec3f(0.84, 0.62, 0.5);
    v409 = mix(v409, v497, ((smoothstep(0.42, 0.66, @noise(m, wp.xz, 0.008333333, 0.37, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.45) * @fall(2500.0, 8000.0, p.dist)));
    let v504 = v409 * vec3f(1.14, 1.1, 1.02);
    v409 = mix(v409, v504, (@fall(0.3, 0.55, @noise(m, wp.xz, 0.003225806, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.55));
    v409 = v409 * vec3f(0.776, 0.752, 0.776);
    v409 = v409 * (((mix(0.5, v6, @fall(900.0, 3000.0, p.dist)) * 0.16) + (mix(0.5, v26, @fall(90.0, 360.0, p.dist)) * 0.14)) + 0.86);
    v409 = v409 * @tint(vec3f(0.72, 0.62, 0.58), (((smoothstep(0.42, 0.68, @noise(m, wp.xz, 0.02702703, 0.71, p.ddx_pos.xz, p.ddy_pos.xz).y) * 0.6) * @fall(800.0, 2600.0, p.dist)) + ((smoothstep(0.46, 0.64, @noise(m, wp.xz, 0.08, 0.23, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.4) * @fall(280.0, 900.0, p.dist))));
    v409 = v409 * ((mix(0.5, @detail(m, wp.xz, 0.02631579, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y, @fall(700.0, 2400.0, p.dist)) * 0.12) + 0.94);
    let v538 = mix(v409, v69, 0.85);
    v409 = mix(v409, v538, @fall(0.78, 0.97, v28));
    v404 = mix(v69, v409, v39);
    let v546 = (v26 - 0.5) * 0.5;
    let v549 = v546 > 0.07;
    if (v549) {
      let v561 = v39 * ((smoothstep(0.7, 0.95, v28) * 0.7) + 0.3);
      v404 = mix(v404, (vec3f(0.4423229, 0.2195197, 0.1061561) * ((v26 * 0.26) + 0.86)), (smoothstep(0.32, 0.68, (v546 + ((@noise(m, wp.xz, 0.1111111, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.5))) * v561));
    }
    let v564 = wp.y < 10.8;
    if (v564) {
      let v572 = @fall(8.5, 10.8, wp.y) * v39;
      v404 = mix(v404, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v26 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), v572);
    }
    let v574 = mix(v28, ng.y, 0.65);
    let v579 = smoothstep(0.36, 0.5, v574) * @fall(0.84, 0.93, v574);
    let v585 = ((smoothstep(0.36, 0.5, v28) * @fall(0.85, 0.94, v28)) * smoothstep(0.55, 0.7, ng.y)) * 0.9;
    let v587 = smoothstep(0.02, 0.2, v39);
    let v576 = (max(v579, v585) * v587) * v195;
    v407 = v576;
    let v590 = v576 > 0.01;
    if (v590) {
      let v598 = @fall(18.0, 60.0, p.dist);
      let v600 = ws_tex(m, $noise, vec2f(((atan2(v9.z, v9.x) * 0.9) + (v8 * 0.0212766)), (wp.y * 0.005882353)), vec2f((v19 * 0.0212766), (p.ddx_pos.y * 0.005882353)), vec2f((v22 * 0.0212766), (p.ddy_pos.y * 0.005882353))).y;
      let v614 = smoothstep(0.52, 0.66, v600);
      let v622 = @detail(m, v14, 0.2702703, 0.53, v21, v24);
      var v624 = vec3f((((((@detail(m, (v14 + ((@noise(m, v14, 0.3703704, 0.0, v21, v24).xy - 0.5) * 0.38)), 0.05882353, 0.29, v21, v24).y - 0.5) * mix(0.55, 0.16, v598)) * @fall(120.0, 420.0, p.dist)) * (1.0 - (v614 * 0.7))) + 1.0));
      let v634 = v622.y - 0.5;
      v624 = v624 * (((v634 * 0.42) * v598) + 1.0);
      v624 = v624 * @tint(vec3f(0.72, 0.62, 0.7), ((v622.x * v598) * 0.4));
      var v643 = (vec2f(v634, (sin((v622.y * 19.0)) * 0.5)) * 0.4) * v598;
      let v650 = v598 > 0.01;
      if (v650) {
        let v651 = p.dist < 9.0;
        if (v651) {
          let v652 = @stone(m, v14, select(vec2f(dot(select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), v12), vec3f(-0.8443419, 0.2480254, 0.4749423)), 0.2480254), vec2f(-0.8443419, 0.4749423), v16), 0.17, 0.1699671, 0.9854497, 71.0, 0.5);
          let v658 = @fall(4.5, 9.0, p.dist);
          let v657 = v652.a * v658;
          v624 = v624 * (((v652.d * v658) * -0.55) + 1.0);
          v624 = mix(v624, mix(vec3f(0.7, 0.63, 0.7), vec3f(1.32, 1.28, 1.2), v652.b), v657);
          v643 = mix(v643, v652.c, v657);
        }
        let v668 = select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), v12);
        let v667 = @stone(m, v14, select(vec2f(dot(v668, vec3f(-0.8443419, 0.2480254, 0.4749423)), 0.2480254), vec2f(-0.8443419, 0.4749423), v16), 0.4, 0.7648422, 0.6442177, 31.0, 0.44);
        let v673 = @fall(12.0, 30.0, p.dist);
        let v672 = v667.a * v673;
        v624 = v624 * (((v667.d * v673) * -0.55) + 1.0);
        v624 = mix(v624, mix(vec3f(0.7, 0.63, 0.7), vec3f(1.32, 1.28, 1.2), v667.b), v672);
        v643 = mix(v643, v667.c, v672);
        let v683 = v668 * v643.x;
        let v684 = vec3f(0.0, v643.y, 0.0);
        let v686 = vec3f(v643.x, 0.0, v643.y);
        let v682 = select((v683 + v684), v686, v16);
        let v691 = normalize((vec3f(v9.z, 0.0, (v9.x * -1.0)) + vec3f(0.0001, 0.0, 0.0)));
        v2 = v2 + (vec2f(dot(v682, v691), dot(v682, cross(v9.xyz, v691))) * v576);
      }
      v624 = v624 * @tint(vec3f(0.74, 0.66, 0.74), v614);
      v624 = v624 * @tint(vec3f(1.22, 1.14, 1.04), @fall(0.3, 0.42, v600));
      let v704 = v404 * 1.08;
      let v710 = mix((ws_tex(m, $strata, vec2f(0.5, ((v53 + 16.0) * 0.001953125)), vec2f(0.03125, 0.0), vec2f(0.0, 0.03125)).xyz * 1.12), v704, max(0.55, (clamp((v585 - v579), 0.0, 1.0) * 0.85))) * v624;
      v404 = mix(v404, v710, (v576 * 0.92));
    }
  }
  if (v408) {
    let v714 = ng.y > 0.55;
    if (v714) {
      let v718 = smoothstep(0.35, 0.6, @noise(m, wp.xz, 0.05882353, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).x);
      var v723 = vec4f(0.0);
      let v724 = p.dist < 170.0;
      if (v724) {
        let v721 = @fall(50.0, 170.0, p.dist);
        let v725 = @detail(m, wp.xz, 0.1428571, 0.13, p.ddx_pos.xz, p.ddy_pos.xz);
        let v737 = ((((((v725.y - 0.5) * 0.1) + ((@detail(m, wp.xz, 0.04347826, 0.57, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.1)) - (v725.x * 0.035)) * 2.4) * v721) * v39;
        v404 = v404 * ((v737 * smoothstep(0.55, 0.8, ng.y)) + 1.0);
        let v743 = @detail(m, wp.xz, 0.04761905, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v747 = abs(v743);
        let v755 = abs((ws_tex(m, $detail, (((wp.xz * 0.04761905) + 0.63) + vec2f(-0.003486302, 0.001961045)), (p.ddx_pos.xz * 0.04761905), (p.ddy_pos.xz * 0.04761905)).z - 0.5));
        v723 = (vec4f(smoothstep(0.06, 0.12, v743), smoothstep(0.06, 0.12, (v743 * -1.0)), max((v747 - v755), 0.0), max((v755 - v747), 0.0)) * ((v718 * 0.85) + 0.15)) * v721;
      }
      let v765 = v28 > 0.8;
      let v766 = p.dist < 420.0;
      let v767 = v765 && v766;
      if (v767) {
        let v770 = @detail(m, wp.xz, 0.125, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v774 = abs(v770);
        let v781 = abs((ws_tex(m, $detail, ((wp.xz * 0.125) + vec2f(-0.004357878, 0.002451306)), (p.ddx_pos.xz * 0.125), (p.ddy_pos.xz * 0.125)).z - 0.5));
        let v790 = (vec4f(smoothstep(0.06, 0.12, v770), smoothstep(0.06, 0.12, (v770 * -1.0)), max((v774 - v781), 0.0), max((v781 - v774), 0.0)) * ((v718 * 0.75) + 0.25)) + v723;
        let v792 = @detail(m, wp.xz, 0.1960784, 0.27, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v796 = abs(v792);
        let v804 = abs((ws_tex(m, $detail, (((wp.xz * 0.1960784) + 0.27) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.1960784), (p.ddy_pos.xz * 0.1960784)).z - 0.5));
        var v768 = v790 + (vec4f(smoothstep(0.06, 0.12, v792), smoothstep(0.06, 0.12, (v792 * -1.0)), max((v796 - v804), 0.0), max((v804 - v796), 0.0)) * v718);
        let v812 = @fall(14.0, 60.0, p.dist) * smoothstep(6.0, 11.0, p.dist);
        let v815 = v812 > 0.001;
        if (v815) {
          let v817 = @detail(m, wp.xz, 0.3703704, 0.41, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
          let v821 = abs(v817);
          let v829 = abs((ws_tex(m, $detail, (((wp.xz * 0.3703704) + 0.41) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.3703704), (p.ddy_pos.xz * 0.3703704)).z - 0.5));
          v768 = v768 + (vec4f(smoothstep(0.06, 0.12, v817), smoothstep(0.06, 0.12, (v817 * -1.0)), max((v821 - v829), 0.0), max((v829 - v821), 0.0)) * v812);
        }
        let v837 = v407 * 0.85;
        let v839 = (1.0 - v837) * v39;
        v768 = v768 * ((((v839 * smoothstep(0.8, 0.93, v28)) * smoothstep(0.55, 0.8, ng.y)) * 1.6) * @fall(252.0, 420.0, p.dist));
        let v848 = dot(v404, vec3f(0.3, 0.5, 0.2));
        let v852 = clamp(v768.x, 0.0, 1.0);
        v404 = mix(v404, ((vec3f(v848) * vec3f(1.12, 1.04, 0.96)) + 0.03), (v852 * 0.7));
        let v855 = clamp(v768.y, 0.0, 1.0);
        v404 = v404 * (1.0 - (v855 * 0.25));
        let v859 = clamp(v768.z, 0.0, 0.5);
        let v862 = clamp(v768.w, 0.0, 0.5);
        v404 = v404 * ((1.0 + (v859 * 0.9)) - (v862 * 0.9));
      }
      let v866 = p.dist < 11.0;
      let v867 = v28 > 0.6;
      let v868 = v866 && v867;
      if (v868) {
        let v871 = @fall(6.0, 11.0, p.dist) * v39;
        let v869 = v871 * smoothstep(0.55, 0.8, ng.y);
        let v877 = 1.0 - v407;
        let v874 = (v718 * smoothstep(0.8, 0.93, v28)) * v877;
        v404 = v404 * ((((dot(@noise(m, wp.xz, 1.052632, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).yz, vec2f(0.4, 0.6)) - dot(@noise(m, (wp.xz + vec2f(-0.01394521, 0.00784418)), 1.052632, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).yz, vec2f(0.4, 0.6))) * ((v874 * 1.1) + 0.45)) * v869) + 1.0);
        let v891 = v874 > 0.02;
        if (v891) {
          let v892 = @stone(m, wp.xz, vec2f(-0.8715755, 0.4902612), 0.12, 0.8775826, 0.4794255, 71.0, (v874 * 0.6));
          v404 = v404 * (((v892.d * v869) * -0.42) + 1.0);
          let v901 = v404 * mix(vec3f(0.72, 0.68, 0.74), vec3f(1.26, 1.24, 1.2), v892.b);
          v404 = mix(v404, (v901 * ((dot(v892.c, vec2f(-0.8715755, 0.4902612)) * 0.9) + 1.0)), (v892.a * v869));
        }
      }
    }
  }
  let v918 = wp.y < 10.8;
  if (v918) {
    let v926 = 1.0 - v39;
    v404 = mix(v404, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v26 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), (@fall(8.5, 10.8, wp.y) * v926));
  }
  let v931 = v39 * 0.85;
  var v930 = normalize(mix(ng, v9.xyz, v931));
  let v934 = abs(v2.x);
  let v935 = abs(v2.y);
  let v937 = (v934 + v935) > 0.002;
  if (v937) {
    let v938 = v930.x * -1.0;
    let v939 = vec3f(v930.z, 0.0, v938);
    let v941 = normalize((v939 + vec3f(0.0001, 0.0, 0.0)));
    let v942 = v941 * v2.x;
    let v943 = v930 + v942;
    let v944 = cross(v930, v941);
    let v945 = v944 * v2.y;
    v930 = normalize((v943 + v945));
  }
  let v949 = v930;
  var v950 = vec3f(0.0);
  let v954 = (v949.y * 0.5) + 0.5;
  var v952 = mix(vec3f(0.7, 0.31, 0.23), vec3f(0.62, 0.41, 0.54), ((v954 * v954) * ((v954 * -2.0) + 3.0)));
  var v960 = 0.0;
  var v963 = vec3f(1.0);
  let v965 = normalize(v9.xyz);
  let v967 = length((wp - eye));
  let v969 = smoothstep(45.0, 170.0, v967) * 0.4;
  let v971 = normalize(mix(v949, v965, v969));
  let v964 = dot(v971, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v974 = dot(v949, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v982 = @fall(0.5, 0.85, v949.y);
  v950 = ((vec3f(5.3, 3.1, 1.28) * v9.w) * mix(clamp((max(v974, 0.0) / max(dot(v965, vec3f(-0.9800037, 0.1960007, -0.03430013)), 0.12)), 0.0, 2.0), 1.0, v969)) * v982;
  v960 = smoothstep(-0.15, 0.8, v964);
  v952 = v952 * @tint(vec3f(0.48, 0.56, 0.78), (v982 * @fall(-0.35, 0.25, v964)));
  let v991 = @fall(80.0, 150.0, wp.y);
  v963 = @tint(vec3f(0.22, 0.62, 1.6), ((v982 * @fall(-0.2, 0.45, v964)) * v991));
  v952 = v952 * v963;
  let v998 = normalize(mix(v949, v965, (v969 * 0.6)));
  let v995 = max(dot(v998, vec3f(0.9, 0.12, 0.42)), (dot(v998, vec3f(0.42, -0.1, 0.9)) * @fall(40.0, 60.0, length((wp.xz - vec2f(256.0, 186.0)))))) + (v103 * 0.3);
  v950 = v950 + ((mix((vec3f(1.7, 1.25, 1.15) * smoothstep(0.44, 0.72, v995)), vec3f(3.3, 2.3, 1.35), smoothstep(0.72, 0.98, v995)) * ((v103 * 1.1) + 1.0)) * ((v982 * v991) * smoothstep(0.0, 0.12, p.extra.z)));
  v952 = v952 * (((dot(v971, vec3f(-0.2, 0.25, -0.95)) * v982) * 0.6) + 1.0);
  let v1028 = (dot(v949, vec3f(-0.8197172, 0.3397925, 0.4610909)) * 0.5) + 0.5;
  var v1025 = mix(vec3f(0.34, 0.2, 0.36), vec3f(1.5, 0.76, 0.52), (v1028 * v1028));
  v1025 = mix(vec3f(0.24, 0.17, 0.38), vec3f(2.4, 1.36, 0.74), v960);
  let v1032 = smoothstep(0.0, 0.1, p.extra.z);
  let v1033 = 1.0 - p.extra.z;
  let v1037 = (((v1032 * v1033) * v1033) * 5.5) * v963;
  v1025 = v1025 * v1037;
  let v1042 = (dot(v949, vec3f(0.62, -0.45, 0.64)) * 0.5) + 0.5;
  let v1050 = v952 * (p.extra.z + ((v1032 * 0.5) * v1033));
  v950 = v950 + (((v1050 + vec3f(0.01, 0.009, 0.016)) + (mix(vec3f(0.05, 0.03, 0.13), vec3f(0.12, 0.095, 0.21), (v1042 * v1042)) * (1.0 - v1032))) * 1.8);
  v950 = v950 + v1025;
  let v1056 = vec3f(0.03637973, 0.01774621, 0.012866) * v963;
  v950 = v950 + v1056;
  var v1058 = vec3f(0.0);
  let v1059 = max(dot(v949, vec3f(-0.8443419, 0.2480254, 0.4749423)), 0.0) * smoothstep(0.0, 0.03, p.extra.z);
  let v1064 = v1059 > 0.0;
  if (v1064) {
    let v1083 = (wp.xz + (vec2f(-3.404255, 1.914894) * (700.0 - wp.y))) * 0.003846154;
    v1058 = (((((((vec3f(0.6, 0.7, 1.1) * mix(1.0, 0.45, smoothstep(0.5, 0.85, p.extra.z))) * (1.0 - p.sun)) * p.extra.w) + p.sun) * @tint(vec3f(0.22, 0.6, 1.5), ((@fall(0.15, 0.65, v974) * @fall(0.35, 0.7, v949.y)) * v991))) * vec3f(4.6895, 3.1295, 1.992)) * v1059) * (1.0 - (mix(0.22, smoothstep(0.52, 0.68, ws_tex(m, $cloud, ((vec2f(dot(v1083, vec2f(-0.8715755, 0.4902612)), dot(v1083, vec2f(-0.4902612, -0.8715755))) * vec2f(0.42, 0.6)) + vec2f((p.time * 0.006), 0.31)), vec2f(0.0), vec2f(0.0)).x), @fall(150.0, 240.0, v967)) * 0.5));
  }
  let v1098 = v404.xyz;
  let v1099 = v950 * v94.x;
  let v1101 = (v1099 + p.col.rgb) + v1058;
  return v1098 * v1101;
}` },
};
