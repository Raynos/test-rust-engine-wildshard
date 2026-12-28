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
  v60 = mix(v60, mix(vec3f(0.2348953, 0.08241421, 0.09151835), vec3f(0.5234432, 0.183549, 0.04455263), (smoothstep(0.36, 0.366, v148) * @fall(0.43, 0.436, v148))), (((smoothstep(0.3, 0.306, v148) * @fall(0.5, 0.506, v148)) * 0.62) * (((smoothstep(0.45, 0.75, (v9.x * -1.0)) * @fall(60.0, 110.0, wp.y)) * -0.9) + 1.0)));
  v60 = v60 * @tint(mix(vec3f(1.14, 1.12, 0.84), vec3f(0.84, 0.74, 1.12), smoothstep(0.2, 0.8, v85.w)), 0.75);
  v60 = v60 * ((v94 * 0.405) + 1.0);
  v60 = v60 * (1.0 - (smoothstep(0.56, 0.78, ws_tex(m, $noise, (vec2f(v71, wp.y) * vec2f(0.04347826, 0.01111111)), (vec2f(v76, p.ddx_pos.y) * vec2f(0.04347826, 0.01111111)), (vec2f(v80, p.ddy_pos.y) * vec2f(0.04347826, 0.01111111))).y) * 0.22));
  v60 = v60 * ((v16 * 0.28) + 0.86);
  var v186 = vec2f(0.0);
  let v187 = p.dist < 26.0;
  if (v187) {
    let v188 = @fall(9.0, 26.0, p.dist);
    let v195 = fract(((floor((v85.w * 4.99)) * 0.1666667) + 0.01));
    let v190 = (v195 - 0.33) * 1.7;
    let v198 = (fract((v195 * 3.7)) * 0.9) + 0.6;
    let v204 = cos(v190);
    let v206 = sin(v190);
    let v203 = vec2f(((v14.x * v204) + (v14.y * v206)), ((v14.y * v204) - (v14.x * v206)));
    let v213 = ((v203 * vec2f(1.0, 2.2)) / v198) + ((@noise(m, v14, 0.5263158, 0.0, v18, v20).xy - 0.5) * 0.3);
    let v223 = (v18.x * v204) + (v18.y * v206);
    let v226 = (v18.y * v204) - (v18.x * v206);
    let v229 = (vec2f(v223, v226) * vec2f(1.0, 2.2)) / v198;
    let v232 = (v20.x * v204) + (v20.y * v206);
    let v235 = (v20.y * v204) - (v20.x * v206);
    let v238 = (vec2f(v232, v235) * vec2f(1.0, 2.2)) / v198;
    let v220 = @detail(m, v213, 0.1639344, 0.37, v229, v238);
    let v240 = @detail(m, v213, 0.5882353, 0.11, v229, v238);
    let v242 = smoothstep(0.42, 0.6, @noise(m, v14, 0.1587302, 0.2, v18, v20).y);
    let v245 = ((v242 * 0.5) + 0.5) * v188;
    let v249 = v220.y - 0.5;
    v60 = v60 * (((v249 * 0.34) * v245) + 1.0);
    v60 = v60 * clamp(((((v220.y - @detail(m, (v213 + vec2f(0.02, 0.055)), 0.1639344, 0.37, v229, v238).y) * 0.95) * v245) + 1.0), 0.5, 1.45);
    v186 = (vec2f(v249, (sin((v220.y * 23.0)) * 0.5)) * 0.62) * v245;
    v60 = v60 * @tint(vec3f(0.55, 0.45, 0.52), ((((v220.x * v242) * v188) * 0.7) * ((smoothstep(0.0, 0.18, v24) * -0.8) + 1.0)));
    v60 = v60 * (((((v240.y - 0.5) * 0.16) + ((v240.w - 0.5) * 0.22)) * v188) + 1.0);
    let v286 = p.dist < 9.0;
    if (v286) {
      let v287 = @fall(3.5, 9.0, p.dist);
      let v297 = (v198 * 1.3) + 0.15;
      let v289 = (vec2f((v203.x + (v203.y * 0.35)), ((v203.y * 1.6) - (v203.x * 0.3))) / v297) + ((v220.z - 0.5) * 0.1);
      let v309 = vec2f((v223 + (v226 * 0.35)), ((v226 * 1.6) - (v223 * 0.3))) / v297;
      let v316 = vec2f((v232 + (v235 * 0.35)), ((v235 * 1.6) - (v232 * 0.3))) / v297;
      let v302 = @detail(m, v289, 0.5882353, 0.0, v309, v316);
      let v318 = ((v242 * 0.65) + 0.35) * v287;
      let v326 = v302.y - 0.5;
      v60 = v60 * clamp(((((((v302.y - @detail(m, (v289 + vec2f(0.011, 0.02)), 0.5882353, 0.0, v309, v316).y) * 0.8) + (v326 * 0.24)) * v318) + (((@noise(m, v14, 3.225806, 0.0, v18, v20).z - @noise(m, (v14 + vec2f(0.004, 0.006)), 3.225806, 0.0, v18, v20).z) * ((smoothstep(0.4, 0.62, v220.z) * 0.5) + 0.12)) * v287)) + 1.0), 0.55, 1.5);
      v60 = v60 * @tint(vec3f(0.58, 0.48, 0.54), ((v302.x * v318) * 0.55));
      v186 = v186 + ((vec2f((sin((v302.y * 17.0)) * 0.5), v326) * 0.5) * v318);
    }
  }
  let v354 = (ws_tex(m, $noise, vec2f((v8 * 0.09090909), (v44 * 0.0212766)), vec2f((v17 * 0.09090909), (p.ddx_pos.y * 0.0212766)), vec2f((v19 * 0.09090909), (p.ddy_pos.y * 0.0212766))).y - 0.5) * 0.5;
  let v367 = p.dist < 420.0;
  if (v367) {
    let v368 = (((((v61.w - 0.5) * 4.0) - v58) - 0.4) - (v94 * 0.4)) + v354;
    let v391 = smoothstep(0.47, 0.53, ws_tex(m, $noise, vec2f((v8 * 0.03030303), (v44 * 0.05263158)), vec2f((v17 * 0.03030303), (p.ddx_pos.y * 0.05263158)), vec2f((v19 * 0.03030303), (p.ddy_pos.y * 0.05263158))).y) * @fall(170.0, 420.0, p.dist);
    v60 = v60 * @tint(vec3f(1.9, 2.2, 1.25), ((smoothstep(-0.02, 0.03, v368) * @fall(0.13, 0.22, v368)) * v391));
    v60 = v60 * @tint(vec3f(0.52, 0.42, 0.62), (((smoothstep(-0.5, -0.06, v368) * @fall(-0.03, 0.01, v368)) * v391) * ((smoothstep(0.3, 0.7, ws_tex(m, $noise, vec2f((v8 * 0.05263158), ((v44 * 0.04347826) + 0.37)), vec2f((v17 * 0.05263158), (p.ddx_pos.y * 0.04347826)), vec2f((v19 * 0.05263158), (p.ddy_pos.y * 0.04347826))).x) * 0.85) + 0.15)));
  }
  let v416 = ws_tex(m, $noise, vec2f((v8 * 0.1111111), (wp.y * 0.004761905)), vec2f((v17 * 0.1111111), (p.ddx_pos.y * 0.004761905)), vec2f((v19 * 0.1111111), (p.ddy_pos.y * 0.004761905)));
  let v429 = smoothstep(0.05, 0.3, p.extra.z);
  v60 = v60 * (1.0 - ((smoothstep(0.58, 0.72, v416.y) * 0.14) * v429));
  let v433 = (v429 * @fall(260.0, 560.0, p.dist)) * 1.1;
  let v437 = v433 > 0.01;
  if (v437) {
    let v438 = v56;
    let v439 = (v438 + (sin((v438 * 0.23)) * 2.0)) * 0.1;
    let v445 = floor(v439);
    let v447 = fract(v439);
    let v449 = (v8 * 0.1176471) + (@die(((v445 * 12.9898) + 37.719)) * 7.0);
    let v456 = floor(v449);
    let v458 = @fall(22.0, 75.0, p.dist);
    let v461 = fract(v449);
    let v463 = v445 * 78.233;
    let v464 = (v456 * 12.9898) + v463;
    let v460 = ((((v461 - ((@die((v464 + 75.438)) * 0.6) + 0.2)) + (v354 * 0.05)) + (((v447 - 0.5) * (@die((v464 + 113.157)) - 0.5)) * 0.17)) + ((max((v447 - ((@die((v464 + 414.909)) * 0.5) + 0.25)), 0.0) * (@die((v464 + 452.628)) - 0.5)) * 0.3)) * 8.5;
    let v496 = @fall(0.24, 0.4, v9.y);
    let v492 = (step(0.3, @die((v464 + 150.876))) * v496) * mix(1.0, step(0.34, @die((v464 + 490.347))), v458);
    let v513 = @die((v464 + 528.066)) > 0.5;
    let v514 = select((1.0 - v447), v447, v513);
    let v503 = (((@die((v464 + 188.595)) * 0.17) + 0.07) * mix(((v447 * -0.6) + 1.15), ((smoothstep(0.04, 0.8, v514) * @fall(0.86, 0.99, v514)) * 1.25), v458)) + 0.004;
    let v526 = ((v456 + step(0.0, v460)) * 12.9898) + v463;
    let v535 = @die((v464 + 603.504)) > 0.5;
    let v536 = select((1.0 - v461), v461, v535);
    let v531 = mix(1.0, ((smoothstep(0.1, 0.75, v536) * @fall(0.8, 0.98, v536)) * ((v354 * 1.2) + 0.95)), v458) * 0.011;
    let v545 = v8 * 0.1851852;
    var v547 = vec3f((((((@die((v526 + 226.314)) - 0.5) * v496) * ((v458 * -0.45) + 1.0)) * 0.36) + 1.0));
    let v560 = v439 * 0.3333333;
    let v563 = (floor(v545) * 12.9898) + (floor(v560) * 78.233);
    let v571 = fract(v545);
    let v582 = (1.0 - fract(v560)) * 30.0;
    let v588 = (@die((v563 + 301.752)) * 20.0) + 8.0;
    v547 = v547 * @tint(mix(vec3f(0.56, 0.46, 0.62), vec3f(1.22, 1.28, 1.36), step(0.78, @die((v563 + 377.19)))), ((((((step(0.52, @die((v563 + 339.471))) * smoothstep(0.0, 0.22, v571)) * @fall(0.72, 1.0, v571)) * smoothstep(0.3, 0.7, ((v416.z + v416.x) * 0.5))) * smoothstep(0.0, 1.2, v582)) * @fall((v588 * 0.35), v588, v582)) * 0.75));
    v547 = v547 * @tint(vec3f(0.52, 0.4, 0.5), (((@fall(v531, ((v531 * 1.9) + 0.0004), abs(((v447 - (@die((v526 + 565.785)) * 0.05)) - 0.011))) * step(0.24, @die((v526 + 264.033)))) * v496) * ((@die((v526 + 641.223)) * 0.85) + 0.1)));
    let v614 = select(-0.8443419, 0.4749423, v12) > 0.0;
    let v616 = v460 * select(1.0, -1.0, v614);
    v547 = v547 * @tint(vec3f(1.34, 1.36, 1.2), ((((smoothstep((v503 * 0.7), v503, v616) * @fall((v503 + 0.1), (v503 + 0.42), v616)) * v492) * smoothstep(0.01, 0.07, v503)) * 0.8));
    v547 = v547 * @tint(vec3f(0.42, 0.3, 0.42), ((@fall((v503 * 0.45), v503, abs(v460)) * v492) * ((@die((v464 + 678.942)) * 0.75) + 0.25)));
    let v639 = @tint(v547, v433);
    v60 = v60 * v639;
  }
  let v641 = (smoothstep(0.0, 0.18, v24) * v429) * @fall(60.0, 150.0, p.dist);
  let v646 = v641 > 0.004;
  if (v646) {
    let v647 = (p.dist * 0.0014) + 0.012;
    let v650 = ws_tex(m, $detail, (vec2f((v8 * 0.1639344), (wp.y * 0.212766)) + 0.61), vec2f((v17 * 0.1639344), (p.ddx_pos.y * 0.212766)), vec2f((v19 * 0.1639344), (p.ddy_pos.y * 0.212766)));
    let v662 = wp.y + ((ws_tex(m, $noise, vec2f((v8 * 0.01030928), (wp.y * 0.007633588)), vec2f((v17 * 0.01030928), (p.ddx_pos.y * 0.007633588)), vec2f((v19 * 0.01030928), (p.ddy_pos.y * 0.007633588))).y - 0.5) * 0.9);
    let v681 = floor((v662 * 0.2604167)) * 12.9898;
    let v687 = v650.y - 0.5;
    let v679 = floor((((v8 * 0.08695652) + (@die(((v681 + 391.165) + 1169.289)) * 6.0)) + (v687 * 0.06)));
    let v692 = v679 * 78.233;
    let v691 = @die(((v681 + v692) + 1207.008));
    let v697 = v691 < 0.68;
    let v699 = v691 < 0.3;
    let v696 = select(select(1.28, 0.96, v697), 0.48, v699);
    let v701 = ((v662 / v696) + (sin(((v662 * 2.7) + v679)) * 0.13)) + (v687 * 0.07);
    let v710 = floor(v701);
    let v712 = fract(v701);
    let v718 = v710 * 12.9898;
    let v714 = (((v8 / ((v696 * 1.5) + 0.9)) + (@die(((v718 + v692) + 792.099)) * 9.0)) + (((v712 - 0.5) * (@die(((v718 + 234.699) + 829.818)) - 0.5)) * 0.5)) + (v687 * 0.03);
    let v734 = floor(v714);
    let v736 = fract(v714);
    let v740 = v710 * 78.233;
    let v741 = (v734 * 12.9898) + v740;
    let v744 = (@die((v741 + 905.256)) * 0.4) + 0.3;
    let v749 = step(0.4, @die((v741 + 867.537)));
    let v751 = @die((((((v734 * 2.0) + (step(v744, v736) * v749)) * 12.9898) + v740) + 942.975));
    let v760 = 0.5 + (v751 * 0.36);
    let v763 = smoothstep((v760 - v647), (v760 + v647), v712);
    let v771 = ((smoothstep(0.3, 0.52, ws_tex(m, $noise, (vec2f((v8 * 0.03703704), (wp.y * 0.03225806)) + 0.4), vec2f((v17 * 0.03703704), (p.ddx_pos.y * 0.03225806)), vec2f((v19 * 0.03703704), (p.ddy_pos.y * 0.03225806))).y) * 0.45) + 0.55) * v641;
    let v788 = v751 - 0.5;
    var v787 = vec3f(((v788 * 0.42) + 1.0));
    v787 = v787 * ((v687 * 0.24) + 1.0);
    v787 = v787 * mix(vec3f(0.9, 0.87, 0.92), vec3f(1.24, 1.26, 1.2), v763);
    v787 = v787 * @tint(vec3f(0.42, 0.32, 0.42), (@fall(0.0, ((v751 * 0.16) + 0.09), v712) * 0.85));
    v787 = v787 * @tint(vec3f(0.48, 0.36, 0.44), ((@fall((v647 * 0.6), ((v647 * 1.6) + 0.02), (min(min(v736, (1.0 - v736)), mix(1.0, abs((v736 - v744)), v749)) * 1.7)) * ((v763 * -0.5) + 1.0)) * 0.85));
    v787 = v787 * (((((fract((((v712 * (v696 * 3.2)) + (v751 * 0.8)) + (v650.y * 0.3))) - 0.5) * 0.3) * step(0.9, v696)) * @fall(20.0, 45.0, p.dist)) + 1.0);
    v787 = v787 * @tint(vec3f(0.72, 0.62, 0.68), ((v650.x * @fall(9.0, 26.0, p.dist)) * 0.6));
    let v838 = @tint(v787, v771);
    v60 = v60 * v838;
    v2 = vec2f(((v788 * 0.7) + (v687 * 0.3)), (mix(-0.34, 0.42, v763) + ((v650.z - 0.5) * 0.3))) * v771;
  }
  let v849 = 1.0 - v30;
  let v850 = v186 * v849;
  v2 = v2 + v850;
  var v852 = v60;
  let v856 = select(0.0, 1.0, v42) > 0.5;
  if (v856) {
    var v857 = mix(vec3f(0.2673581, 0.1390225, 0.1165758), vec3f(0.4995053, 0.183549, 0.07382777), smoothstep(40.0, 105.0, wp.y));
    v857 = mix(v857, vec3f(0.4995053, 0.1701384, 0.07805659), smoothstep(170.0, 235.0, wp.y));
    v857 = mix(v857, vec3f(0.4205079, 0.2309981, 0.1332085), smoothstep(290.0, 350.0, wp.y));
    let v945 = v857 * vec3f(0.84, 0.62, 0.5);
    v857 = mix(v857, v945, ((smoothstep(0.42, 0.66, @noise(m, wp.xz, 0.008333333, 0.37, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.45) * @fall(2500.0, 8000.0, p.dist)));
    let v952 = v857 * vec3f(1.14, 1.1, 1.02);
    v857 = mix(v857, v952, (@fall(0.3, 0.55, @noise(m, wp.xz, 0.003225806, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.55));
    v857 = v857 * vec3f(0.776, 0.752, 0.776);
    v857 = v857 * (((mix(0.5, v6, @fall(900.0, 3000.0, p.dist)) * 0.16) + (mix(0.5, v22, @fall(90.0, 360.0, p.dist)) * 0.14)) + 0.86);
    v857 = v857 * @tint(vec3f(0.72, 0.62, 0.58), (((smoothstep(0.42, 0.68, @noise(m, wp.xz, 0.02702703, 0.71, p.ddx_pos.xz, p.ddy_pos.xz).y) * 0.6) * @fall(800.0, 2600.0, p.dist)) + ((smoothstep(0.46, 0.64, @noise(m, wp.xz, 0.08, 0.23, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.4) * @fall(280.0, 900.0, p.dist))));
    v857 = v857 * ((mix(0.5, @detail(m, wp.xz, 0.02631579, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y, @fall(700.0, 2400.0, p.dist)) * 0.12) + 0.94);
    v857 = mix(v857, v60, 0.85);
    v852 = mix(v60, v857, v30);
    let v992 = (v22 - 0.5) * 0.5;
    let v995 = v992 > 0.07;
    if (v995) {
      let v1004 = v30 * 0.3;
      v852 = mix(v852, (vec3f(0.4423229, 0.2195197, 0.1061561) * ((v22 * 0.26) + 0.86)), (smoothstep(0.32, 0.68, (v992 + ((@noise(m, wp.xz, 0.1111111, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.5))) * v1004));
    }
    let v1007 = wp.y < 10.8;
    if (v1007) {
      let v1015 = @fall(8.5, 10.8, wp.y) * v30;
      v852 = mix(v852, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v22 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), v1015);
    }
  }
  let v1030 = wp.y < 10.8;
  if (v1030) {
    v852 = mix(v852, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v22 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), (@fall(8.5, 10.8, wp.y) * v849));
  }
  let v1042 = v30 * 0.85;
  var v1041 = normalize(mix(ng, v9.xyz, v1042));
  let v1045 = abs(v2.x);
  let v1046 = abs(v2.y);
  let v1048 = (v1045 + v1046) > 0.002;
  if (v1048) {
    let v1049 = v1041.x * -1.0;
    let v1050 = vec3f(v1041.z, 0.0, v1049);
    let v1052 = normalize((v1050 + vec3f(0.0001, 0.0, 0.0)));
    let v1053 = v1052 * v2.x;
    let v1054 = v1041 + v1053;
    let v1055 = cross(v1041, v1052);
    let v1056 = v1055 * v2.y;
    v1041 = normalize((v1054 + v1056));
  }
  let v1060 = v1041;
  var v1061 = vec3f(0.0);
  let v1065 = (v1060.y * 0.5) + 0.5;
  var v1063 = mix(vec3f(0.7, 0.31, 0.23), vec3f(0.62, 0.41, 0.54), ((v1065 * v1065) * ((v1065 * -2.0) + 3.0)));
  var v1071 = 0.0;
  var v1074 = vec3f(1.0);
  let v1076 = normalize(v9.xyz);
  let v1078 = length((wp - eye));
  let v1080 = smoothstep(45.0, 170.0, v1078) * 0.4;
  let v1082 = normalize(mix(v1060, v1076, v1080));
  let v1075 = dot(v1082, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v1085 = dot(v1060, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v1093 = @fall(0.5, 0.85, v1060.y);
  v1061 = ((vec3f(5.3, 3.1, 1.28) * v9.w) * mix(clamp((max(v1085, 0.0) / max(dot(v1076, vec3f(-0.9800037, 0.1960007, -0.03430013)), 0.12)), 0.0, 2.0), 1.0, v1080)) * v1093;
  v1071 = smoothstep(-0.15, 0.8, v1075);
  v1063 = v1063 * @tint(vec3f(0.48, 0.56, 0.78), (v1093 * @fall(-0.35, 0.25, v1075)));
  let v1102 = @fall(80.0, 150.0, wp.y);
  v1074 = @tint(vec3f(0.22, 0.62, 1.6), ((v1093 * @fall(-0.2, 0.45, v1075)) * v1102));
  v1063 = v1063 * v1074;
  let v1109 = normalize(mix(v1060, v1076, (v1080 * 0.6)));
  let v1106 = max(dot(v1109, vec3f(0.9, 0.12, 0.42)), (dot(v1109, vec3f(0.42, -0.1, 0.9)) * @fall(40.0, 60.0, length((wp.xz - vec2f(256.0, 186.0)))))) + (v94 * 0.3);
  v1061 = v1061 + ((mix((vec3f(1.7, 1.25, 1.15) * smoothstep(0.44, 0.72, v1106)), vec3f(3.3, 2.3, 1.35), smoothstep(0.72, 0.98, v1106)) * (v145 + 1.0)) * ((v1093 * v1102) * smoothstep(0.0, 0.12, p.extra.z)));
  v1063 = v1063 * (((dot(v1082, vec3f(-0.2, 0.25, -0.95)) * v1093) * 0.6) + 1.0);
  let v1138 = (dot(v1060, vec3f(-0.8197172, 0.3397925, 0.4610909)) * 0.5) + 0.5;
  var v1135 = mix(vec3f(0.34, 0.2, 0.36), vec3f(1.5, 0.76, 0.52), (v1138 * v1138));
  v1135 = mix(vec3f(0.24, 0.17, 0.38), vec3f(2.4, 1.36, 0.74), v1071);
  let v1142 = smoothstep(0.0, 0.1, p.extra.z);
  let v1143 = 1.0 - p.extra.z;
  let v1147 = (((v1142 * v1143) * v1143) * 5.5) * v1074;
  v1135 = v1135 * v1147;
  let v1152 = (dot(v1060, vec3f(0.62, -0.45, 0.64)) * 0.5) + 0.5;
  let v1160 = v1063 * (p.extra.z + ((v1142 * 0.5) * v1143));
  v1061 = v1061 + (((v1160 + vec3f(0.01, 0.009, 0.016)) + (mix(vec3f(0.05, 0.03, 0.13), vec3f(0.12, 0.095, 0.21), (v1152 * v1152)) * (1.0 - v1142))) * 1.8);
  v1061 = v1061 + v1135;
  let v1166 = vec3f(0.03637973, 0.01774621, 0.012866) * v1074;
  v1061 = v1061 + v1166;
  var v1168 = vec3f(0.0);
  let v1169 = max(dot(v1060, vec3f(-0.8443419, 0.2480254, 0.4749423)), 0.0) * smoothstep(0.0, 0.03, p.extra.z);
  let v1174 = v1169 > 0.0;
  if (v1174) {
    let v1193 = (wp.xz + (vec2f(-3.404255, 1.914894) * (700.0 - wp.y))) * 0.003846154;
    v1168 = (((((((vec3f(0.6, 0.7, 1.1) * mix(1.0, 0.45, smoothstep(0.5, 0.85, p.extra.z))) * (1.0 - p.sun)) * p.extra.w) + p.sun) * @tint(vec3f(0.22, 0.6, 1.5), ((@fall(0.15, 0.65, v1085) * @fall(0.35, 0.7, v1060.y)) * v1102))) * vec3f(4.6895, 3.1295, 1.992)) * v1169) * (1.0 - (mix(0.22, smoothstep(0.52, 0.68, ws_tex(m, $cloud, ((vec2f(dot(v1193, vec2f(-0.8715755, 0.4902612)), dot(v1193, vec2f(-0.4902612, -0.8715755))) * vec2f(0.42, 0.6)) + vec2f((p.time * 0.006), 0.31)), vec2f(0.0), vec2f(0.0)).x), @fall(150.0, 240.0, v1078)) * 0.5));
  }
  let v1208 = v852.xyz;
  let v1209 = v1061 * v85.x;
  let v1211 = (v1209 + p.col.rgb) + v1168;
  return v1208 * v1211;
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
    v69 = mix(v69, mix(vec3f(0.2348953, 0.08241421, 0.09151835), vec3f(0.5234432, 0.183549, 0.04455263), (smoothstep(0.36, 0.366, v161) * @fall(0.43, 0.436, v161))), (((smoothstep(0.3, 0.306, v161) * @fall(0.5, 0.506, v161)) * 0.62) * (((smoothstep(0.45, 0.75, (v9.x * -1.0)) * @fall(60.0, 110.0, wp.y)) * -0.9) + 1.0)));
    v69 = v69 * @tint(mix(vec3f(1.14, 1.12, 0.84), vec3f(0.84, 0.74, 1.12), smoothstep(0.2, 0.8, v98.w)), 0.75);
    v69 = v69 * ((v107 * 0.405) + 1.0);
    v69 = v69 * (1.0 - (smoothstep(0.56, 0.78, ws_tex(m, $noise, (vec2f(v83, wp.y) * vec2f(0.04347826, 0.01111111)), (vec2f(v88, p.ddx_pos.y) * vec2f(0.04347826, 0.01111111)), (vec2f(v92, p.ddy_pos.y) * vec2f(0.04347826, 0.01111111))).y) * 0.22));
    v69 = v69 * ((v18 * 0.28) + 0.86);
    var v199 = vec2f(0.0);
    let v200 = p.dist < 26.0;
    let v201 = v39 < 0.97;
    let v202 = v200 && v201;
    if (v202) {
      let v203 = @fall(9.0, 26.0, p.dist);
      let v214 = fract(((floor(((v98.z * 255.0) + 0.5)) + (floor((v98.w * 4.99)) * 0.1666667)) + 0.01));
      let v205 = (v214 - 0.33) * 1.7;
      let v217 = (fract((v214 * 3.7)) * 0.9) + 0.6;
      let v223 = cos(v205);
      let v225 = sin(v205);
      let v222 = vec2f(((v14.x * v223) + (v14.y * v225)), ((v14.y * v223) - (v14.x * v225)));
      let v233 = select(vec2f(1.0, 2.2), vec2f(1.0), v16);
      let v232 = ((v222 * v233) / v217) + ((@noise(m, v14, 0.5263158, 0.0, v21, v24).xy - 0.5) * 0.3);
      let v243 = (v21.x * v223) + (v21.y * v225);
      let v246 = (v21.y * v223) - (v21.x * v225);
      let v249 = (vec2f(v243, v246) * v233) / v217;
      let v252 = (v24.x * v223) + (v24.y * v225);
      let v255 = (v24.y * v223) - (v24.x * v225);
      let v258 = (vec2f(v252, v255) * v233) / v217;
      let v240 = @detail(m, v232, 0.1639344, 0.37, v249, v258);
      let v260 = @detail(m, v232, 0.5882353, 0.11, v249, v258);
      let v262 = smoothstep(0.42, 0.6, @noise(m, v14, 0.1587302, 0.2, v21, v24).y);
      let v265 = ((v262 * 0.5) + 0.5) * v203;
      let v269 = v240.y - 0.5;
      v69 = v69 * (((v269 * 0.34) * v265) + 1.0);
      v69 = v69 * clamp(((((v240.y - @detail(m, (v232 + vec2f(0.02, 0.055)), 0.1639344, 0.37, v249, v258).y) * 0.95) * v265) + 1.0), 0.5, 1.45);
      v199 = (vec2f(v269, (sin((v240.y * 23.0)) * 0.5)) * 0.62) * v265;
      v69 = v69 * @tint(vec3f(0.55, 0.45, 0.52), ((((v240.x * v262) * v203) * 0.7) * (((smoothstep(0.0, 0.18, v28) * @fall(0.6, 0.76, v28)) * -0.8) + 1.0)));
      v69 = v69 * (((((v260.y - 0.5) * 0.16) + ((v260.w - 0.5) * 0.22)) * v203) + 1.0);
      let v308 = p.dist < 9.0;
      if (v308) {
        let v309 = @fall(3.5, 9.0, p.dist);
        let v319 = (v217 * 1.3) + 0.15;
        let v311 = (vec2f((v222.x + (v222.y * 0.35)), ((v222.y * 1.6) - (v222.x * 0.3))) / v319) + ((v240.z - 0.5) * 0.1);
        let v331 = vec2f((v243 + (v246 * 0.35)), ((v246 * 1.6) - (v243 * 0.3))) / v319;
        let v338 = vec2f((v252 + (v255 * 0.35)), ((v255 * 1.6) - (v252 * 0.3))) / v319;
        let v324 = @detail(m, v311, 0.5882353, 0.0, v331, v338);
        let v340 = ((v262 * 0.65) + 0.35) * v309;
        let v348 = v324.y - 0.5;
        v69 = v69 * clamp(((((((v324.y - @detail(m, (v311 + vec2f(0.011, 0.02)), 0.5882353, 0.0, v331, v338).y) * 0.8) + (v348 * 0.24)) * v340) + (((@noise(m, v14, 3.225806, 0.0, v21, v24).z - @noise(m, (v14 + vec2f(0.004, 0.006)), 3.225806, 0.0, v21, v24).z) * ((smoothstep(0.4, 0.62, v240.z) * 0.5) + 0.12)) * v309)) + 1.0), 0.55, 1.5);
        v69 = v69 * @tint(vec3f(0.58, 0.48, 0.54), ((v324.x * v340) * 0.55));
        v199 = v199 + ((vec2f((sin((v324.y * 17.0)) * 0.5), v348) * 0.5) * v340);
      }
    }
    let v389 = p.dist < 420.0;
    let v390 = v9.y < 0.6;
    let v391 = v389 && v390;
    if (v391) {
      let v392 = (((((v73.w - 0.5) * 4.0) - v67) - 0.4) - (v107 * 0.4)) + ((ws_tex(m, $noise, vec2f((v8 * 0.09090909), (v53 * 0.0212766)), vec2f((v19 * 0.09090909), (p.ddx_pos.y * 0.0212766)), vec2f((v22 * 0.09090909), (p.ddy_pos.y * 0.0212766))).y - 0.5) * 0.5);
      let v417 = (smoothstep(0.47, 0.53, ws_tex(m, $noise, vec2f((v8 * 0.03030303), (v53 * 0.05263158)), vec2f((v19 * 0.03030303), (p.ddx_pos.y * 0.05263158)), vec2f((v22 * 0.03030303), (p.ddy_pos.y * 0.05263158))).y) * @fall(0.35, 0.6, v9.y)) * @fall(170.0, 420.0, p.dist);
      v69 = v69 * @tint(vec3f(1.9, 2.2, 1.25), ((smoothstep(-0.02, 0.03, v392) * @fall(0.13, 0.22, v392)) * v417));
      v69 = v69 * @tint(vec3f(0.52, 0.42, 0.62), (((smoothstep(-0.5, -0.06, v392) * @fall(-0.03, 0.01, v392)) * v417) * ((smoothstep(0.3, 0.7, ws_tex(m, $noise, vec2f((v8 * 0.05263158), ((v53 * 0.04347826) + 0.37)), vec2f((v19 * 0.05263158), (p.ddx_pos.y * 0.04347826)), vec2f((v22 * 0.05263158), (p.ddy_pos.y * 0.04347826))).x) * 0.85) + 0.15)));
    }
    let v455 = smoothstep(0.05, 0.3, p.extra.z);
    v69 = v69 * (1.0 - ((smoothstep(0.58, 0.72, ws_tex(m, $noise, vec2f((v8 * 0.1111111), (wp.y * 0.004761905)), vec2f((v19 * 0.1111111), (p.ddx_pos.y * 0.004761905)), vec2f((v22 * 0.1111111), (p.ddy_pos.y * 0.004761905))).y) * 0.14) * (v455 * @fall(0.3, 0.6, v9.y))));
    let v474 = @fall(0.8, 0.97, v39);
    let v467 = (((smoothstep(0.0, 0.18, v28) * @fall(0.6, 0.76, v28)) * v455) * @fall(60.0, 150.0, p.dist)) * v474;
    let v476 = v467 > 0.004;
    if (v476) {
      let v477 = (p.dist * 0.0014) + 0.012;
      let v480 = ws_tex(m, $detail, (vec2f((v8 * 0.1639344), (wp.y * 0.212766)) + 0.61), vec2f((v19 * 0.1639344), (p.ddx_pos.y * 0.212766)), vec2f((v22 * 0.1639344), (p.ddy_pos.y * 0.212766)));
      let v492 = wp.y + ((ws_tex(m, $noise, vec2f((v8 * 0.01030928), (wp.y * 0.007633588)), vec2f((v19 * 0.01030928), (p.ddx_pos.y * 0.007633588)), vec2f((v22 * 0.01030928), (p.ddy_pos.y * 0.007633588))).y - 0.5) * 0.9);
      let v511 = floor((v492 * 0.2604167)) * 12.9898;
      let v517 = v480.y - 0.5;
      let v509 = floor((((v8 * 0.08695652) + (@die(((v511 + 391.165) + 1169.289)) * 6.0)) + (v517 * 0.06)));
      let v522 = v509 * 78.233;
      let v521 = @die(((v511 + v522) + 1207.008));
      let v527 = v521 < 0.68;
      let v529 = v521 < 0.3;
      let v526 = select(select(1.28, 0.96, v527), 0.48, v529);
      let v531 = ((v492 / v526) + (sin(((v492 * 2.7) + v509)) * 0.13)) + (v517 * 0.07);
      let v540 = floor(v531);
      let v542 = fract(v531);
      let v548 = v540 * 12.9898;
      let v544 = (((v8 / ((v526 * 1.5) + 0.9)) + (@die(((v548 + v522) + 792.099)) * 9.0)) + (((v542 - 0.5) * (@die(((v548 + 234.699) + 829.818)) - 0.5)) * 0.5)) + (v517 * 0.03);
      let v564 = floor(v544);
      let v566 = fract(v544);
      let v570 = v540 * 78.233;
      let v571 = (v564 * 12.9898) + v570;
      let v574 = (@die((v571 + 905.256)) * 0.4) + 0.3;
      let v579 = step(0.4, @die((v571 + 867.537)));
      let v581 = @die((((((v564 * 2.0) + (step(v574, v566) * v579)) * 12.9898) + v570) + 942.975));
      let v590 = 0.5 + (v581 * 0.36);
      let v593 = smoothstep((v590 - v477), (v590 + v477), v542);
      let v601 = ((smoothstep(0.3, 0.52, ws_tex(m, $noise, (vec2f((v8 * 0.03703704), (wp.y * 0.03225806)) + 0.4), vec2f((v19 * 0.03703704), (p.ddx_pos.y * 0.03225806)), vec2f((v22 * 0.03703704), (p.ddy_pos.y * 0.03225806))).y) * 0.45) + 0.55) * v467;
      let v618 = v581 - 0.5;
      var v617 = vec3f(((v618 * 0.42) + 1.0));
      v617 = v617 * ((v517 * 0.24) + 1.0);
      v617 = v617 * mix(vec3f(0.9, 0.87, 0.92), vec3f(1.24, 1.26, 1.2), v593);
      v617 = v617 * @tint(vec3f(0.42, 0.32, 0.42), (@fall(0.0, ((v581 * 0.16) + 0.09), v542) * 0.85));
      v617 = v617 * @tint(vec3f(0.48, 0.36, 0.44), ((@fall((v477 * 0.6), ((v477 * 1.6) + 0.02), (min(min(v566, (1.0 - v566)), mix(1.0, abs((v566 - v574)), v579)) * 1.7)) * ((v593 * -0.5) + 1.0)) * 0.85));
      v617 = v617 * (((((fract((((v542 * (v526 * 3.2)) + (v581 * 0.8)) + (v480.y * 0.3))) - 0.5) * 0.3) * step(0.9, v526)) * @fall(20.0, 45.0, p.dist)) + 1.0);
      v617 = v617 * @tint(vec3f(0.72, 0.62, 0.68), ((v480.x * @fall(9.0, 26.0, p.dist)) * 0.6));
      let v668 = @tint(v617, v601);
      v69 = v69 * v668;
      v2 = vec2f(((v618 * 0.7) + (v517 * 0.3)), (mix(-0.34, 0.42, v593) + ((v480.z - 0.5) * 0.3))) * v601;
    }
    let v679 = 1.0 - v39;
    let v680 = v199 * v679;
    v2 = v2 + v680;
  }
  var v682 = v69;
  var v685 = 0.0;
  let v686 = select(0.0, 1.0, v51) > 0.5;
  if (v686) {
    var v687 = mix(vec3f(0.2673581, 0.1390225, 0.1165758), vec3f(0.4995053, 0.183549, 0.07382777), smoothstep(40.0, 105.0, wp.y));
    v687 = mix(v687, vec3f(0.4995053, 0.1701384, 0.07805659), smoothstep(170.0, 235.0, wp.y));
    v687 = mix(v687, vec3f(0.4205079, 0.2309981, 0.1332085), smoothstep(290.0, 350.0, wp.y));
    let v775 = v687 * vec3f(0.84, 0.62, 0.5);
    v687 = mix(v687, v775, ((smoothstep(0.42, 0.66, @noise(m, wp.xz, 0.008333333, 0.37, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.45) * @fall(2500.0, 8000.0, p.dist)));
    let v782 = v687 * vec3f(1.14, 1.1, 1.02);
    v687 = mix(v687, v782, (@fall(0.3, 0.55, @noise(m, wp.xz, 0.003225806, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.55));
    v687 = v687 * vec3f(0.776, 0.752, 0.776);
    v687 = v687 * (((mix(0.5, v6, @fall(900.0, 3000.0, p.dist)) * 0.16) + (mix(0.5, v26, @fall(90.0, 360.0, p.dist)) * 0.14)) + 0.86);
    v687 = v687 * @tint(vec3f(0.72, 0.62, 0.58), (((smoothstep(0.42, 0.68, @noise(m, wp.xz, 0.02702703, 0.71, p.ddx_pos.xz, p.ddy_pos.xz).y) * 0.6) * @fall(800.0, 2600.0, p.dist)) + ((smoothstep(0.46, 0.64, @noise(m, wp.xz, 0.08, 0.23, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.4) * @fall(280.0, 900.0, p.dist))));
    v687 = v687 * ((mix(0.5, @detail(m, wp.xz, 0.02631579, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y, @fall(700.0, 2400.0, p.dist)) * 0.12) + 0.94);
    let v816 = mix(v687, v69, 0.85);
    v687 = mix(v687, v816, @fall(0.78, 0.97, v28));
    v682 = mix(v69, v687, v39);
    let v824 = (1.0 - abs(((vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x).z * 255.0) - 1.0))) + ((v26 - 0.5) * 0.5);
    let v834 = v824 > 0.07;
    if (v834) {
      let v846 = v39 * ((smoothstep(0.7, 0.95, v28) * 0.7) + 0.3);
      v682 = mix(v682, (vec3f(0.4423229, 0.2195197, 0.1061561) * ((v26 * 0.26) + 0.86)), (smoothstep(0.32, 0.68, (v824 + ((@noise(m, wp.xz, 0.1111111, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.5))) * v846));
    }
    let v849 = wp.y < 10.8;
    if (v849) {
      let v857 = @fall(8.5, 10.8, wp.y) * v39;
      v682 = mix(v682, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v26 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), v857);
    }
    let v859 = mix(v28, ng.y, 0.65);
    let v872 = smoothstep(0.02, 0.2, v39);
    v685 = (max((smoothstep(0.36, 0.5, v859) * @fall(0.84, 0.93, v859)), (((smoothstep(0.36, 0.5, v28) * @fall(0.85, 0.94, v28)) * smoothstep(0.55, 0.7, ng.y)) * 0.9)) * v872) * smoothstep(0.05, 0.3, p.extra.z);
  }
  if (v686) {
    let v877 = ng.y > 0.55;
    if (v877) {
      let v887 = p.dist < 170.0;
      if (v887) {
        let v888 = @detail(m, wp.xz, 0.1428571, 0.13, p.ddx_pos.xz, p.ddy_pos.xz);
        let v900 = ((((((v888.y - 0.5) * 0.1) + ((@detail(m, wp.xz, 0.04347826, 0.57, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.1)) - (v888.x * 0.035)) * 2.4) * @fall(50.0, 170.0, p.dist)) * v39;
        v682 = v682 * ((v900 * smoothstep(0.55, 0.8, ng.y)) + 1.0);
      }
      let v928 = p.dist < 11.0;
      let v929 = v28 > 0.6;
      let v930 = v928 && v929;
      if (v930) {
        let v933 = @fall(6.0, 11.0, p.dist) * v39;
        let v931 = v933 * smoothstep(0.55, 0.8, ng.y);
        let v939 = 1.0 - v685;
        let v936 = (smoothstep(0.35, 0.6, @noise(m, wp.xz, 0.05882353, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).x) * smoothstep(0.8, 0.93, v28)) * v939;
        v682 = v682 * ((((dot(@noise(m, wp.xz, 1.052632, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).yz, vec2f(0.4, 0.6)) - dot(@noise(m, (wp.xz + vec2f(-0.01394521, 0.00784418)), 1.052632, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).yz, vec2f(0.4, 0.6))) * ((v936 * 1.1) + 0.45)) * v931) + 1.0);
        let v953 = v936 > 0.02;
        if (v953) {
          let v954 = @stone(m, wp.xz, vec2f(-0.8715755, 0.4902612), 0.12, 0.8775826, 0.4794255, 71.0, (v936 * 0.6));
          v682 = v682 * (((v954.d * v931) * -0.42) + 1.0);
          let v963 = v682 * mix(vec3f(0.72, 0.68, 0.74), vec3f(1.26, 1.24, 1.2), v954.b);
          v682 = mix(v682, (v963 * ((dot(v954.c, vec2f(-0.8715755, 0.4902612)) * 0.9) + 1.0)), (v954.a * v931));
        }
      }
    }
  }
  let v980 = wp.y < 10.8;
  if (v980) {
    let v988 = 1.0 - v39;
    v682 = mix(v682, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v26 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), (@fall(8.5, 10.8, wp.y) * v988));
  }
  let v993 = v39 * 0.85;
  var v992 = normalize(mix(ng, v9.xyz, v993));
  let v996 = abs(v2.x);
  let v997 = abs(v2.y);
  let v999 = (v996 + v997) > 0.002;
  if (v999) {
    let v1000 = v992.x * -1.0;
    let v1001 = vec3f(v992.z, 0.0, v1000);
    let v1003 = normalize((v1001 + vec3f(0.0001, 0.0, 0.0)));
    let v1004 = v1003 * v2.x;
    let v1005 = v992 + v1004;
    let v1006 = cross(v992, v1003);
    let v1007 = v1006 * v2.y;
    v992 = normalize((v1005 + v1007));
  }
  let v1011 = v992;
  var v1012 = vec3f(0.0);
  let v1016 = (v1011.y * 0.5) + 0.5;
  var v1014 = mix(vec3f(0.7, 0.31, 0.23), vec3f(0.62, 0.41, 0.54), ((v1016 * v1016) * ((v1016 * -2.0) + 3.0)));
  var v1022 = 0.0;
  var v1025 = vec3f(1.0);
  let v1027 = normalize(v9.xyz);
  let v1029 = length((wp - eye));
  let v1031 = smoothstep(45.0, 170.0, v1029) * 0.4;
  let v1033 = normalize(mix(v1011, v1027, v1031));
  let v1026 = dot(v1033, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v1036 = dot(v1011, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v1044 = @fall(0.5, 0.85, v1011.y);
  v1012 = ((vec3f(5.3, 3.1, 1.28) * v9.w) * mix(clamp((max(v1036, 0.0) / max(dot(v1027, vec3f(-0.9800037, 0.1960007, -0.03430013)), 0.12)), 0.0, 2.0), 1.0, v1031)) * v1044;
  v1022 = smoothstep(-0.15, 0.8, v1026);
  v1014 = v1014 * @tint(vec3f(0.48, 0.56, 0.78), (v1044 * @fall(-0.35, 0.25, v1026)));
  let v1053 = @fall(80.0, 150.0, wp.y);
  v1025 = @tint(vec3f(0.22, 0.62, 1.6), ((v1044 * @fall(-0.2, 0.45, v1026)) * v1053));
  v1014 = v1014 * v1025;
  let v1060 = normalize(mix(v1011, v1027, (v1031 * 0.6)));
  let v1069 = vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x);
  let v1070 = v1069.w - 0.5;
  let v1057 = max(dot(v1060, vec3f(0.9, 0.12, 0.42)), (dot(v1060, vec3f(0.42, -0.1, 0.9)) * @fall(40.0, 60.0, length((wp.xz - vec2f(256.0, 186.0)))))) + (v1070 * 0.3);
  v1012 = v1012 + ((mix((vec3f(1.7, 1.25, 1.15) * smoothstep(0.44, 0.72, v1057)), vec3f(3.3, 2.3, 1.35), smoothstep(0.72, 0.98, v1057)) * ((v1070 * 1.1) + 1.0)) * ((v1044 * v1053) * smoothstep(0.0, 0.12, p.extra.z)));
  v1014 = v1014 * (((dot(v1033, vec3f(-0.2, 0.25, -0.95)) * v1044) * 0.6) + 1.0);
  let v1093 = (dot(v1011, vec3f(-0.8197172, 0.3397925, 0.4610909)) * 0.5) + 0.5;
  var v1090 = mix(vec3f(0.34, 0.2, 0.36), vec3f(1.5, 0.76, 0.52), (v1093 * v1093));
  v1090 = mix(vec3f(0.24, 0.17, 0.38), vec3f(2.4, 1.36, 0.74), v1022);
  let v1097 = smoothstep(0.0, 0.1, p.extra.z);
  let v1098 = 1.0 - p.extra.z;
  let v1102 = (((v1097 * v1098) * v1098) * 5.5) * v1025;
  v1090 = v1090 * v1102;
  let v1107 = (dot(v1011, vec3f(0.62, -0.45, 0.64)) * 0.5) + 0.5;
  let v1115 = v1014 * (p.extra.z + ((v1097 * 0.5) * v1098));
  v1012 = v1012 + (((v1115 + vec3f(0.01, 0.009, 0.016)) + (mix(vec3f(0.05, 0.03, 0.13), vec3f(0.12, 0.095, 0.21), (v1107 * v1107)) * (1.0 - v1097))) * 1.8);
  v1012 = v1012 + v1090;
  let v1121 = vec3f(0.03637973, 0.01774621, 0.012866) * v1025;
  v1012 = v1012 + v1121;
  var v1123 = vec3f(0.0);
  let v1124 = max(dot(v1011, vec3f(-0.8443419, 0.2480254, 0.4749423)), 0.0) * smoothstep(0.0, 0.03, p.extra.z);
  let v1129 = v1124 > 0.0;
  if (v1129) {
    let v1148 = (wp.xz + (vec2f(-3.404255, 1.914894) * (700.0 - wp.y))) * 0.003846154;
    v1123 = (((((((vec3f(0.6, 0.7, 1.1) * mix(1.0, 0.45, smoothstep(0.5, 0.85, p.extra.z))) * (1.0 - p.sun)) * p.extra.w) + p.sun) * @tint(vec3f(0.22, 0.6, 1.5), ((@fall(0.15, 0.65, v1036) * @fall(0.35, 0.7, v1011.y)) * v1053))) * vec3f(4.6895, 3.1295, 1.992)) * v1124) * (1.0 - (mix(0.22, smoothstep(0.52, 0.68, ws_tex(m, $cloud, ((vec2f(dot(v1148, vec2f(-0.8715755, 0.4902612)), dot(v1148, vec2f(-0.4902612, -0.8715755))) * vec2f(0.42, 0.6)) + vec2f((p.time * 0.006), 0.31)), vec2f(0.0), vec2f(0.0)).x), @fall(150.0, 240.0, v1029)) * 0.5));
  }
  let v1163 = v682.xyz;
  let v1164 = v1012 * v1069.x;
  let v1166 = (v1164 + p.col.rgb) + v1123;
  return v1163 * v1166;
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
    v69 = mix(v69, mix(vec3f(0.2348953, 0.08241421, 0.09151835), vec3f(0.5234432, 0.183549, 0.04455263), (smoothstep(0.36, 0.366, v161) * @fall(0.43, 0.436, v161))), (((smoothstep(0.3, 0.306, v161) * @fall(0.5, 0.506, v161)) * 0.62) * (((smoothstep(0.45, 0.75, (v9.x * -1.0)) * @fall(60.0, 110.0, wp.y)) * -0.9) + 1.0)));
    v69 = v69 * @tint(mix(vec3f(1.14, 1.12, 0.84), vec3f(0.84, 0.74, 1.12), smoothstep(0.2, 0.8, v98.w)), 0.75);
    v69 = v69 * ((v107 * 0.405) + 1.0);
    v69 = v69 * (1.0 - (smoothstep(0.56, 0.78, ws_tex(m, $noise, (vec2f(v83, wp.y) * vec2f(0.04347826, 0.01111111)), (vec2f(v88, p.ddx_pos.y) * vec2f(0.04347826, 0.01111111)), (vec2f(v92, p.ddy_pos.y) * vec2f(0.04347826, 0.01111111))).y) * 0.22));
    v69 = v69 * ((v18 * 0.28) + 0.86);
    let v200 = p.dist > 12.0;
    let v201 = p.dist < 240.0;
    let v202 = v200 && v201;
    if (v202) {
      v69 = v69 * (1.0 + ((((sin(((v53 * 5.5) + (ws_tex(m, $noise, vec2f(0.71, (v53 * 0.29)), vec2f(0.0, (p.ddx_pos.y * 0.29)), vec2f(0.0, (p.ddy_pos.y * 0.29))).z * 9.0))) * 0.132) * smoothstep(0.42, 0.66, ws_tex(m, $noise, vec2f(0.37, (v53 * 0.071)), vec2f(0.0, (p.ddx_pos.y * 0.071)), vec2f(0.0, (p.ddy_pos.y * 0.071))).y)) * @fall(70.0, 240.0, p.dist)) * smoothstep(12.0, 45.0, p.dist)));
    }
  }
  var v268 = v69;
  var v269 = 0.0;
  var v271 = 0.0;
  let v272 = select(0.0, 1.0, v51) > 0.5;
  if (v272) {
    var v273 = mix(vec3f(0.2673581, 0.1390225, 0.1165758), vec3f(0.4995053, 0.183549, 0.07382777), smoothstep(40.0, 105.0, wp.y));
    v273 = mix(v273, vec3f(0.4995053, 0.1701384, 0.07805659), smoothstep(170.0, 235.0, wp.y));
    v273 = mix(v273, vec3f(0.4205079, 0.2309981, 0.1332085), smoothstep(290.0, 350.0, wp.y));
    let v361 = v273 * vec3f(0.84, 0.62, 0.5);
    v273 = mix(v273, v361, ((smoothstep(0.42, 0.66, @noise(m, wp.xz, 0.008333333, 0.37, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.45) * @fall(2500.0, 8000.0, p.dist)));
    let v368 = v273 * vec3f(1.14, 1.1, 1.02);
    v273 = mix(v273, v368, (@fall(0.3, 0.55, @noise(m, wp.xz, 0.003225806, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.55));
    v273 = v273 * vec3f(0.776, 0.752, 0.776);
    v273 = v273 * (((mix(0.5, v6, @fall(900.0, 3000.0, p.dist)) * 0.16) + (mix(0.5, v26, @fall(90.0, 360.0, p.dist)) * 0.14)) + 0.86);
    v273 = v273 * @tint(vec3f(0.72, 0.62, 0.58), (((smoothstep(0.42, 0.68, @noise(m, wp.xz, 0.02702703, 0.71, p.ddx_pos.xz, p.ddy_pos.xz).y) * 0.6) * @fall(800.0, 2600.0, p.dist)) + ((smoothstep(0.46, 0.64, @noise(m, wp.xz, 0.08, 0.23, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.4) * @fall(280.0, 900.0, p.dist))));
    v273 = v273 * ((mix(0.5, @detail(m, wp.xz, 0.02631579, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y, @fall(700.0, 2400.0, p.dist)) * 0.12) + 0.94);
    let v402 = mix(v273, v69, 0.85);
    v273 = mix(v273, v402, @fall(0.78, 0.97, v28));
    v268 = mix(v69, v273, v39);
    let v406 = wp.xz * 0.002;
    let v407 = p.ddx_pos.xz * 0.002;
    let v408 = p.ddy_pos.xz * 0.002;
    let v409 = vec4f(ws_tex(m, $roads, v406, v407, v408).r, ws_tex(m, $roadHeight, v406, v407, v408).r, ws_tex(m, $roadMiddle, v406, v407, v408).r, 1.0);
    let v415 = (v409.x * step(abs((wp.y - (v409.y * 512.0))), 8.0)) * v39;
    let v423 = v415 * (((step(0.0, wp.x) * step(wp.x, 500.0)) * step(0.0, wp.z)) * step(wp.z, 500.0));
    let v426 = v26 - 0.5;
    v269 = smoothstep(0.08, 0.8, ((v423 + (v46 * 0.5)) + (v426 * 0.2))) * step(0.01, v423);
    var v432 = 0.0;
    var v433 = 0.0;
    var v434 = vec2f(0.0);
    let v435 = v269 > 0.001;
    if (v435) {
      let v436 = @noise(m, wp.xz, 0.5263158, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y;
      let v441 = v269 * 0.72;
      v268 = mix(v268, (vec3f(0.5234432, 0.2758328, 0.1572807) * ((v436 * 0.34) + 0.8)), v441);
      let v449 = wp.xz - vec2f(228.0, 88.0);
      let v455 = exp(((v449.y * v449.y) * -0.01111111)) * step(abs(v449.x), 14.0);
      v433 = (((v409.z - 0.5) * 12.0) + ((@noise(m, wp.xz, 0.03448276, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x - 0.5) * 0.5)) + (v455 * 2.5);
      let v459 = (wp.xz + vec2f(0.8, 0.0)) * 0.002;
      let v460 = vec4f(ws_tex(m, $roads, v459, v407, v408).r, ws_tex(m, $roadHeight, v459, v407, v408).r, ws_tex(m, $roadMiddle, v459, v407, v408).r, 1.0);
      let v462 = (wp.xz + vec2f(-0.8, 0.0)) * 0.002;
      let v463 = vec4f(ws_tex(m, $roads, v462, v407, v408).r, ws_tex(m, $roadHeight, v462, v407, v408).r, ws_tex(m, $roadMiddle, v462, v407, v408).r, 1.0);
      let v466 = (wp.xz + vec2f(0.0, 0.8)) * 0.002;
      let v467 = vec4f(ws_tex(m, $roads, v466, v407, v408).r, ws_tex(m, $roadHeight, v466, v407, v408).r, ws_tex(m, $roadMiddle, v466, v407, v408).r, 1.0);
      let v469 = (wp.xz + vec2f(0.0, -0.8)) * 0.002;
      let v470 = vec4f(ws_tex(m, $roads, v469, v407, v408).r, ws_tex(m, $roadHeight, v469, v407, v408).r, ws_tex(m, $roadMiddle, v469, v407, v408).r, 1.0);
      v434 = vec2f((v460.z - v463.z), (v467.z - v470.z));
      let v474 = v269 * step(0.03, v409.z);
      let v480 = length(v434);
      v432 = (v474 * step(0.03, min(min(v460.z, v463.z), min(v467.z, v470.z)))) * @fall(1.5, 2.4, (v480 * 7.5));
      let v484 = v432;
      let v485 = v484 > 0.001;
      if (v485) {
        let v486 = abs(v433);
        let v488 = abs((v486 - 0.74));
        let v492 = @noise(m, wp.xz, 0.5882353, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z * 0.3;
        let v502 = smoothstep(0.3, 0.62, (@noise(m, wp.xz, 0.1639344, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y + v492)) * (1.0 - (smoothstep(0.42, 0.6, ((@noise(m, wp.xz, 0.4347826, 0.71, p.ddx_pos.xz, p.ddy_pos.xz).x * 0.7) + (v436 * 0.3))) * 0.85));
        let v507 = v433 + ((@noise(m, wp.xz, 0.05882353, 0.4, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.9);
        v268 = v268 * ((1.0 - (v484 * ((max((@fall(0.04, 0.2, v488) * v502), (((@fall(0.04, 0.17, abs((abs((abs(v507) - 2.7)) - 0.74))) * smoothstep(0.36, 0.66, (@noise(m, wp.xz, 0.1369863, 0.31, p.ddx_pos.xz, p.ddy_pos.xz).y + v492))) * 0.8) * (1.0 - v455))) * 0.36) + ((@fall(0.15, 0.5, v486) * v436) * 0.1)))) + ((v484 * (@fall(0.06, 0.2, abs((v488 - 0.36))) * v502)) * 0.12));
      }
      let v537 = p.dist < 70.0;
      if (v537) {
        let v540 = @fall(0.37, 0.43, @detail(m, wp.xz, 0.2439024, 0.53, p.ddx_pos.xz, p.ddy_pos.xz).z) * v269;
        v268 = v268 * (1.0 - ((v540 * @fall(25.0, 70.0, p.dist)) * 0.3));
      }
    }
    let v549 = (1.0 - abs(((vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x).z * 255.0) - 1.0))) + (v426 * 0.5);
    let v558 = v549 > 0.07;
    if (v558) {
      let v570 = v39 * ((smoothstep(0.7, 0.95, v28) * 0.7) + 0.3);
      v268 = mix(v268, (vec3f(0.4423229, 0.2195197, 0.1061561) * ((v26 * 0.26) + 0.86)), (smoothstep(0.32, 0.68, (v549 + ((@noise(m, wp.xz, 0.1111111, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.5))) * v570));
    }
    let v573 = wp.y < 10.8;
    if (v573) {
      let v581 = @fall(8.5, 10.8, wp.y) * v39;
      v268 = mix(v268, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v26 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), v581);
    }
    let v590 = 1.0 - v269;
    let v594 = smoothstep(0.02, 0.2, v39);
    v271 = (max(@fall(0.84, 0.93, mix(v28, ng.y, 0.65)), (((@fall(0.85, 0.94, v28) * smoothstep(0.55, 0.7, ng.y)) * v590) * 0.9)) * v594) * smoothstep(0.05, 0.3, p.extra.z);
  }
  if (v272) {
    let v599 = ng.y > 0.55;
    if (v599) {
      let v600 = @fall(14.0, 60.0, p.dist);
      let v603 = v269 * 0.62;
      let v605 = smoothstep(0.35, 0.6, @noise(m, wp.xz, 0.05882353, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).x);
      var v610 = vec4f(0.0);
      let v611 = p.dist < 170.0;
      if (v611) {
        let v608 = @fall(50.0, 170.0, p.dist);
        let v612 = @detail(m, wp.xz, 0.1428571, 0.13, p.ddx_pos.xz, p.ddy_pos.xz);
        let v624 = ((((((v612.y - 0.5) * 0.1) + ((@detail(m, wp.xz, 0.04347826, 0.57, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.1)) - (v612.x * 0.035)) * 2.4) * v608) * v39;
        v268 = v268 * ((v624 * smoothstep(0.55, 0.8, ng.y)) + 1.0);
        let v630 = @detail(m, wp.xz, 0.04761905, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v634 = abs(v630);
        let v642 = abs((ws_tex(m, $detail, (((wp.xz * 0.04761905) + 0.63) + vec2f(-0.003486302, 0.001961045)), (p.ddx_pos.xz * 0.04761905), (p.ddy_pos.xz * 0.04761905)).z - 0.5));
        v610 = (vec4f(smoothstep(0.06, 0.12, v630), smoothstep(0.06, 0.12, (v630 * -1.0)), max((v634 - v642), 0.0), max((v642 - v634), 0.0)) * ((v605 * 0.85) + 0.15)) * v608;
      }
      let v652 = v28 > 0.8;
      let v653 = p.dist < 420.0;
      let v654 = v652 && v653;
      if (v654) {
        let v657 = @detail(m, wp.xz, 0.125, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v661 = abs(v657);
        let v668 = abs((ws_tex(m, $detail, ((wp.xz * 0.125) + vec2f(-0.004357878, 0.002451306)), (p.ddx_pos.xz * 0.125), (p.ddy_pos.xz * 0.125)).z - 0.5));
        let v677 = (vec4f(smoothstep(0.06, 0.12, v657), smoothstep(0.06, 0.12, (v657 * -1.0)), max((v661 - v668), 0.0), max((v668 - v661), 0.0)) * ((v605 * 0.75) + 0.25)) + v610;
        let v679 = @detail(m, wp.xz, 0.1960784, 0.27, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v683 = abs(v679);
        let v691 = abs((ws_tex(m, $detail, (((wp.xz * 0.1960784) + 0.27) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.1960784), (p.ddy_pos.xz * 0.1960784)).z - 0.5));
        var v655 = v677 + (vec4f(smoothstep(0.06, 0.12, v679), smoothstep(0.06, 0.12, (v679 * -1.0)), max((v683 - v691), 0.0), max((v691 - v683), 0.0)) * v605);
        let v699 = v600 * smoothstep(6.0, 11.0, p.dist);
        let v702 = v699 > 0.001;
        if (v702) {
          let v704 = @detail(m, wp.xz, 0.3703704, 0.41, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
          let v708 = abs(v704);
          let v716 = abs((ws_tex(m, $detail, (((wp.xz * 0.3703704) + 0.41) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.3703704), (p.ddy_pos.xz * 0.3703704)).z - 0.5));
          v655 = v655 + (vec4f(smoothstep(0.06, 0.12, v704), smoothstep(0.06, 0.12, (v704 * -1.0)), max((v708 - v716), 0.0), max((v716 - v708), 0.0)) * v699);
        }
        let v724 = v271 * 0.85;
        let v727 = ((1.0 - v603) * (1.0 - v724)) * v39;
        v655 = v655 * ((((v727 * smoothstep(0.8, 0.93, v28)) * smoothstep(0.55, 0.8, ng.y)) * 1.6) * @fall(252.0, 420.0, p.dist));
        let v736 = dot(v268, vec3f(0.3, 0.5, 0.2));
        let v740 = v268 * 1.22;
        let v741 = v269 * 0.75;
        let v743 = clamp(v655.x, 0.0, 1.0);
        v268 = mix(v268, mix(((vec3f(v736) * vec3f(1.12, 1.04, 0.96)) + 0.03), v740, v741), (v743 * 0.7));
        let v746 = clamp(v655.y, 0.0, 1.0);
        v268 = v268 * (1.0 - (v746 * 0.25));
        let v750 = clamp(v655.z, 0.0, 0.5);
        let v753 = clamp(v655.w, 0.0, 0.5);
        v268 = v268 * ((1.0 + (v750 * 0.9)) - (v753 * 0.9));
      }
      let v757 = p.dist < 11.0;
      if (v757) {
        let v760 = @fall(6.0, 11.0, p.dist) * v39;
        let v758 = v760 * smoothstep(0.55, 0.8, ng.y);
        let v764 = v269 * -0.45;
        let v769 = 1.0 - v271;
        let v763 = ((v605 * (v764 + 1.0)) * smoothstep(0.8, 0.93, v28)) * v769;
        v268 = v268 * ((((dot(@noise(m, wp.xz, 1.052632, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).yz, vec2f(0.4, 0.6)) - dot(@noise(m, (wp.xz + vec2f(-0.01394521, 0.00784418)), 1.052632, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).yz, vec2f(0.4, 0.6))) * ((v763 * 1.1) + 0.45)) * v758) + 1.0);
        let v783 = v763 > 0.02;
        if (v783) {
          let v784 = @stone(m, wp.xz, vec2f(-0.8715755, 0.4902612), 0.12, 0.8775826, 0.4794255, 71.0, (v763 * 0.6));
          v268 = v268 * (((v784.d * v758) * -0.42) + 1.0);
          let v793 = v268 * mix(vec3f(0.72, 0.68, 0.74), vec3f(1.26, 1.24, 1.2), v784.b);
          v268 = mix(v268, (v793 * ((dot(v784.c, vec2f(-0.8715755, 0.4902612)) * 0.9) + 1.0)), (v784.a * v758));
        }
      }
      let v799 = v600 > 0.001;
      let v800 = v28 > 0.82;
      let v801 = v799 && v800;
      if (v801) {
        let v817 = 1.0 - v269;
        let v824 = v39 * smoothstep(0.82, 0.96, v28);
        let v827 = mix(1.0, (((((@detail(m, wp.xz, 0.1666667, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).w - 0.5) * 0.2) * v600) + (((((sin(((dot(wp.xz, vec2f(0.83, 0.56)) * 16.0) + (@noise(m, wp.xz, 0.1111111, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x * 22.0))) * 0.07) * v600) * smoothstep(0.52, 0.7, @noise(m, wp.xz, 0.02439024, 0.19, p.ddx_pos.xz, p.ddy_pos.xz).y)) * v817) * smoothstep(0.1, 0.4, p.extra.z))) + 1.0), (v824 * smoothstep(0.55, 0.8, ng.y)));
        v268 = v268 * v827;
      }
    }
  }
  let v838 = p.dist < 13.0;
  let v841 = abs((wp.y - 250.4)) < 0.6;
  let v842 = v838 && v841;
  let v845 = abs((wp.x - 214.0)) < 23.0;
  let v846 = v842 && v845;
  let v849 = abs((wp.z - 90.0)) < 38.0;
  let v850 = v846 && v849;
  if (v850) {
    let v894 = min(min(length(vec2f((wp.x - 221.7), min(max((abs((wp.z - 56.0)) - 1.6), 0.0), min(max((abs((wp.z - 81.5)) - 4.1), 0.0), max((abs((wp.z - 107.0)) - 1.6), 0.0))))), length(vec2f((wp.x - 234.3), min(max((abs((wp.z - 70.5)) - 3.2), 0.0), min(max((abs((wp.z - 78.5)) - 1.6), 0.0), max((abs((wp.z - 97.0)) - 1.6), 0.0)))))), min(length(((wp.xz - vec2f(205.8, 112.0)) * 0.42)), length(((wp.xz - vec2f(193.0, 124.0)) * 0.56))));
    let v851 = @fall(0.5, 1.13, v894) * @fall(6.0, 13.0, p.dist);
    let v898 = v851 > 0.004;
    if (v898) {
      let v899 = wp.xz * 1.162791;
      let v903 = floor(v899) - vec2f(220.0, 60.0);
      let v905 = (fract(v899) - ((vec2f(@dice(m, v903, 2.0).a, @dice(m, v903, 3.0).a) * 0.54) + 0.23)) * 0.86;
      let v914 = length(v905) < 0.18;
      let v915 = @dice(m, v903, 1.0).a > 0.36;
      let v916 = v914 && v915;
      if (v916) {
        let v918 = @dice(m, v903, 4.0).a * 6.283;
        let v920 = (p.dist * 0.00038) + 0.003;
        var v923 = 0.0;
        v923 = max(0.0, @stalk(m, v903, v905, v918, v920, 0.0).a);
        v923 = max(v923, @stalk(m, v903, v905, v918, v920, 1.0).a);
        v923 = max(v923, @stalk(m, v903, v905, v918, v920, 2.0).a);
        v923 = max(v923, @stalk(m, v903, v905, v918, v920, 3.0).a);
        v923 = max(v923, @stalk(m, v903, v905, v918, v920, 4.0).a);
        v923 = max(v923, @stalk(m, v903, v905, v918, v920, 5.0).a);
        v268 = v268 * (1.0 - ((@fall(0.01, 0.12, length((v905 + vec2f(-0.01435381, 0.008074019)))) * v851) * 0.31));
        let v943 = v923 * v851;
        v268 = mix(v268, vec3f(0.5989418, 0.325037, 0.1036341), (v943 * 0.92));
      }
    }
  }
  let v946 = wp.y < 10.8;
  if (v946) {
    let v954 = 1.0 - v39;
    v268 = mix(v268, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v26 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), (@fall(8.5, 10.8, wp.y) * v954));
  }
  let v959 = v39 * 0.85;
  let v963 = normalize(mix(ng, v9.xyz, v959));
  var v964 = vec3f(0.0);
  let v968 = (v963.y * 0.5) + 0.5;
  var v966 = mix(vec3f(0.7, 0.31, 0.23), vec3f(0.62, 0.41, 0.54), ((v968 * v968) * ((v968 * -2.0) + 3.0)));
  var v974 = 0.0;
  var v977 = vec3f(1.0);
  let v979 = normalize(v9.xyz);
  let v981 = length((wp - eye));
  let v983 = smoothstep(45.0, 170.0, v981) * 0.4;
  let v985 = normalize(mix(v963, v979, v983));
  let v978 = dot(v985, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v988 = dot(v963, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v996 = @fall(0.5, 0.85, v963.y);
  v964 = ((vec3f(5.3, 3.1, 1.28) * v9.w) * mix(clamp((max(v988, 0.0) / max(dot(v979, vec3f(-0.9800037, 0.1960007, -0.03430013)), 0.12)), 0.0, 2.0), 1.0, v983)) * v996;
  v974 = smoothstep(-0.15, 0.8, v978);
  v966 = v966 * @tint(vec3f(0.48, 0.56, 0.78), (v996 * @fall(-0.35, 0.25, v978)));
  let v1005 = @fall(80.0, 150.0, wp.y);
  v977 = @tint(vec3f(0.22, 0.62, 1.6), ((v996 * @fall(-0.2, 0.45, v978)) * v1005));
  v966 = v966 * v977;
  let v1012 = normalize(mix(v963, v979, (v983 * 0.6)));
  let v1021 = vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x);
  let v1022 = v1021.w - 0.5;
  let v1009 = max(dot(v1012, vec3f(0.9, 0.12, 0.42)), (dot(v1012, vec3f(0.42, -0.1, 0.9)) * @fall(40.0, 60.0, length((wp.xz - vec2f(256.0, 186.0)))))) + (v1022 * 0.3);
  v964 = v964 + ((mix((vec3f(1.7, 1.25, 1.15) * smoothstep(0.44, 0.72, v1009)), vec3f(3.3, 2.3, 1.35), smoothstep(0.72, 0.98, v1009)) * ((v1022 * 1.1) + 1.0)) * ((v996 * v1005) * smoothstep(0.0, 0.12, p.extra.z)));
  v966 = v966 * (((dot(v985, vec3f(-0.2, 0.25, -0.95)) * v996) * 0.6) + 1.0);
  let v1045 = (dot(v963, vec3f(-0.8197172, 0.3397925, 0.4610909)) * 0.5) + 0.5;
  var v1042 = mix(vec3f(0.34, 0.2, 0.36), vec3f(1.5, 0.76, 0.52), (v1045 * v1045));
  v1042 = mix(vec3f(0.24, 0.17, 0.38), vec3f(2.4, 1.36, 0.74), v974);
  let v1049 = smoothstep(0.0, 0.1, p.extra.z);
  let v1050 = 1.0 - p.extra.z;
  let v1054 = (((v1049 * v1050) * v1050) * 5.5) * v977;
  v1042 = v1042 * v1054;
  let v1059 = (dot(v963, vec3f(0.62, -0.45, 0.64)) * 0.5) + 0.5;
  let v1067 = v966 * (p.extra.z + ((v1049 * 0.5) * v1050));
  v964 = v964 + (((v1067 + vec3f(0.01, 0.009, 0.016)) + (mix(vec3f(0.05, 0.03, 0.13), vec3f(0.12, 0.095, 0.21), (v1059 * v1059)) * (1.0 - v1049))) * 1.8);
  v964 = v964 + v1042;
  let v1073 = vec3f(0.03637973, 0.01774621, 0.012866) * v977;
  v964 = v964 + v1073;
  var v1075 = vec3f(0.0);
  let v1076 = max(dot(v963, vec3f(-0.8443419, 0.2480254, 0.4749423)), 0.0) * smoothstep(0.0, 0.03, p.extra.z);
  let v1081 = v1076 > 0.0;
  if (v1081) {
    let v1100 = (wp.xz + (vec2f(-3.404255, 1.914894) * (700.0 - wp.y))) * 0.003846154;
    v1075 = (((((((vec3f(0.6, 0.7, 1.1) * mix(1.0, 0.45, smoothstep(0.5, 0.85, p.extra.z))) * (1.0 - p.sun)) * p.extra.w) + p.sun) * @tint(vec3f(0.22, 0.6, 1.5), ((@fall(0.15, 0.65, v988) * @fall(0.35, 0.7, v963.y)) * v1005))) * vec3f(4.6895, 3.1295, 1.992)) * v1076) * (1.0 - (mix(0.22, smoothstep(0.52, 0.68, ws_tex(m, $cloud, ((vec2f(dot(v1100, vec2f(-0.8715755, 0.4902612)), dot(v1100, vec2f(-0.4902612, -0.8715755))) * vec2f(0.42, 0.6)) + vec2f((p.time * 0.006), 0.31)), vec2f(0.0), vec2f(0.0)).x), @fall(150.0, 240.0, v981)) * 0.5));
  }
  let v1115 = v268.xyz;
  let v1116 = v964 * v1021.x;
  let v1118 = (v1116 + p.col.rgb) + v1075;
  return v1115 * v1118;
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
  var v258 = 0.0;
  var v309 = 0.0;
  var v269 = 0.0;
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
    v69 = mix(v69, mix(vec3f(0.2348953, 0.08241421, 0.09151835), vec3f(0.5234432, 0.183549, 0.04455263), (smoothstep(0.36, 0.366, v161) * @fall(0.43, 0.436, v161))), (((smoothstep(0.3, 0.306, v161) * @fall(0.5, 0.506, v161)) * 0.62) * (((smoothstep(0.45, 0.75, (v9.x * -1.0)) * @fall(60.0, 110.0, wp.y)) * -0.9) + 1.0)));
    v69 = v69 * @tint(mix(vec3f(1.14, 1.12, 0.84), vec3f(0.84, 0.74, 1.12), smoothstep(0.2, 0.8, v98.w)), 0.75);
    v69 = v69 * ((v107 * 0.405) + 1.0);
    v69 = v69 * (1.0 - (smoothstep(0.56, 0.78, ws_tex(m, $noise, (vec2f(v83, wp.y) * vec2f(0.04347826, 0.01111111)), (vec2f(v88, p.ddx_pos.y) * vec2f(0.04347826, 0.01111111)), (vec2f(v92, p.ddy_pos.y) * vec2f(0.04347826, 0.01111111))).y) * 0.22));
    v69 = v69 * ((v18 * 0.28) + 0.86);
  }
  var v238 = v69;
  var v239 = 0.0;
  var v241 = 0.0;
  let v242 = select(0.0, 1.0, v51) > 0.5;
  if (v242) {
    var v243 = mix(vec3f(0.2673581, 0.1390225, 0.1165758), vec3f(0.4995053, 0.183549, 0.07382777), smoothstep(40.0, 105.0, wp.y));
    v243 = mix(v243, vec3f(0.4995053, 0.1701384, 0.07805659), smoothstep(170.0, 235.0, wp.y));
    v243 = mix(v243, vec3f(0.4205079, 0.2309981, 0.1332085), smoothstep(290.0, 350.0, wp.y));
    let v250 = ((@noise(m, wp.xz, 0.01886792, 0.29, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.36) + ((@noise(m, wp.xz, 0.09090909, 0.61, p.ddx_pos.xz, p.ddy_pos.xz).x - 0.5) * 0.1);
    let v267 = step(200.0, wp.y);
    v258 = @fall(0.82, 1.0, (length(vec2f(((wp.x - 268.0) * 0.009615385), ((wp.z - 6.0) * 0.02380952))) + v250)) * v267;
    v269 = max((@fall(0.82, 1.0, (length(vec2f(((wp.x - 148.0) * 0.02), ((wp.z - 228.0) * 0.02173913))) + v250)) * v267), (@fall(0.82, 1.0, (length(vec2f(((wp.x - 92.0) * 0.0125), ((wp.z - 236.0) * 0.01315789))) + v250)) * v267));
    v309 = (@fall(0.82, 1.0, (length(vec2f(((wp.x - 338.0) * 0.01219512), ((wp.z - 104.0) * 0.01315789))) + v250)) * v267) * @fall(290.0, 300.0, wp.y);
    let v331 = v258 * 0.9;
    let v332 = mix(v243, vec3f(0.5604992, 0.3586539, 0.1636407), v331);
    let v333 = v269 * 0.9;
    let v335 = v309 * 0.9;
    v243 = mix(mix(v332, vec3f(0.1219857, 0.07805659, 0.07382777), v333), vec3f(0.4995053, 0.1219857, 0.05112205), v335);
    let v337 = v243 * vec3f(0.84, 0.62, 0.5);
    v243 = mix(v243, v337, ((smoothstep(0.42, 0.66, @noise(m, wp.xz, 0.008333333, 0.37, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.45) * @fall(2500.0, 8000.0, p.dist)));
    let v344 = v243 * vec3f(1.14, 1.1, 1.02);
    v243 = mix(v243, v344, (@fall(0.3, 0.55, @noise(m, wp.xz, 0.003225806, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.55));
    v243 = v243 * vec3f(0.776, 0.752, 0.776);
    v243 = v243 * (((mix(0.5, v6, @fall(900.0, 3000.0, p.dist)) * 0.16) + (mix(0.5, v26, @fall(90.0, 360.0, p.dist)) * 0.14)) + 0.86);
    v243 = v243 * @tint(vec3f(0.72, 0.62, 0.58), (((smoothstep(0.42, 0.68, @noise(m, wp.xz, 0.02702703, 0.71, p.ddx_pos.xz, p.ddy_pos.xz).y) * 0.6) * @fall(800.0, 2600.0, p.dist)) + ((smoothstep(0.46, 0.64, @noise(m, wp.xz, 0.08, 0.23, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.4) * @fall(280.0, 900.0, p.dist))));
    v243 = v243 * ((mix(0.5, @detail(m, wp.xz, 0.02631579, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y, @fall(700.0, 2400.0, p.dist)) * 0.12) + 0.94);
    let v378 = mix(v243, v69, 0.85);
    v243 = mix(v243, v378, @fall(0.78, 0.97, v28));
    v238 = mix(v69, v243, v39);
    let v382 = wp.xz * 0.002;
    let v383 = p.ddx_pos.xz * 0.002;
    let v384 = p.ddy_pos.xz * 0.002;
    let v385 = vec4f(ws_tex(m, $roads, v382, v383, v384).r, ws_tex(m, $roadHeight, v382, v383, v384).r, ws_tex(m, $roadMiddle, v382, v383, v384).r, 1.0);
    let v391 = (v385.x * step(abs((wp.y - (v385.y * 512.0))), 8.0)) * v39;
    let v399 = v391 * (((step(0.0, wp.x) * step(wp.x, 500.0)) * step(0.0, wp.z)) * step(wp.z, 500.0));
    let v402 = v26 - 0.5;
    v239 = smoothstep(0.08, 0.8, ((v399 + (v46 * 0.5)) + (v402 * 0.2))) * step(0.01, v399);
    var v408 = 0.0;
    var v409 = 0.0;
    var v410 = vec2f(0.0);
    let v411 = v239 > 0.001;
    if (v411) {
      let v412 = @noise(m, wp.xz, 0.5263158, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y;
      let v414 = v258 * 0.7;
      let v416 = v269 * 0.7;
      let v418 = v309 * 0.7;
      let v423 = v239 * 0.72;
      v238 = mix(v238, (mix(mix(mix(vec3f(0.5234432, 0.2758328, 0.1572807), vec3f(0.5604992, 0.3586539, 0.1636407), v414), vec3f(0.1219857, 0.07805659, 0.07382777), v416), vec3f(0.4995053, 0.1219857, 0.05112205), v418) * ((v412 * 0.34) + 0.8)), v423);
      let v431 = wp.xz - vec2f(228.0, 88.0);
      let v437 = exp(((v431.y * v431.y) * -0.01111111)) * step(abs(v431.x), 14.0);
      v409 = (((v385.z - 0.5) * 12.0) + ((@noise(m, wp.xz, 0.03448276, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x - 0.5) * 0.5)) + (v437 * 2.5);
      let v441 = (wp.xz + vec2f(0.8, 0.0)) * 0.002;
      let v442 = vec4f(ws_tex(m, $roads, v441, v383, v384).r, ws_tex(m, $roadHeight, v441, v383, v384).r, ws_tex(m, $roadMiddle, v441, v383, v384).r, 1.0);
      let v444 = (wp.xz + vec2f(-0.8, 0.0)) * 0.002;
      let v445 = vec4f(ws_tex(m, $roads, v444, v383, v384).r, ws_tex(m, $roadHeight, v444, v383, v384).r, ws_tex(m, $roadMiddle, v444, v383, v384).r, 1.0);
      let v448 = (wp.xz + vec2f(0.0, 0.8)) * 0.002;
      let v449 = vec4f(ws_tex(m, $roads, v448, v383, v384).r, ws_tex(m, $roadHeight, v448, v383, v384).r, ws_tex(m, $roadMiddle, v448, v383, v384).r, 1.0);
      let v451 = (wp.xz + vec2f(0.0, -0.8)) * 0.002;
      let v452 = vec4f(ws_tex(m, $roads, v451, v383, v384).r, ws_tex(m, $roadHeight, v451, v383, v384).r, ws_tex(m, $roadMiddle, v451, v383, v384).r, 1.0);
      v410 = vec2f((v442.z - v445.z), (v449.z - v452.z));
      let v456 = v239 * step(0.03, v385.z);
      let v462 = length(v410);
      v408 = (v456 * step(0.03, min(min(v442.z, v445.z), min(v449.z, v452.z)))) * @fall(1.5, 2.4, (v462 * 7.5));
      let v466 = v408;
      let v467 = v466 > 0.001;
      if (v467) {
        let v468 = abs(v409);
        let v470 = abs((v468 - 0.74));
        let v474 = @noise(m, wp.xz, 0.5882353, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z * 0.3;
        let v484 = smoothstep(0.3, 0.62, (@noise(m, wp.xz, 0.1639344, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y + v474)) * (1.0 - (smoothstep(0.42, 0.6, ((@noise(m, wp.xz, 0.4347826, 0.71, p.ddx_pos.xz, p.ddy_pos.xz).x * 0.7) + (v412 * 0.3))) * 0.85));
        let v489 = v409 + ((@noise(m, wp.xz, 0.05882353, 0.4, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.9);
        v238 = v238 * ((1.0 - (v466 * ((max((@fall(0.04, 0.2, v470) * v484), (((@fall(0.04, 0.17, abs((abs((abs(v489) - 2.7)) - 0.74))) * smoothstep(0.36, 0.66, (@noise(m, wp.xz, 0.1369863, 0.31, p.ddx_pos.xz, p.ddy_pos.xz).y + v474))) * 0.8) * (1.0 - v437))) * 0.36) + ((@fall(0.15, 0.5, v468) * v412) * 0.1)))) + ((v466 * (@fall(0.06, 0.2, abs((v470 - 0.36))) * v484)) * 0.12));
      }
      let v519 = p.dist < 70.0;
      if (v519) {
        let v522 = @fall(0.37, 0.43, @detail(m, wp.xz, 0.2439024, 0.53, p.ddx_pos.xz, p.ddy_pos.xz).z) * v239;
        v238 = v238 * (1.0 - ((v522 * @fall(25.0, 70.0, p.dist)) * 0.3));
      }
    }
    let v531 = (1.0 - abs(((vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x).z * 255.0) - 1.0))) + (v402 * 0.5);
    let v540 = v531 > 0.07;
    if (v540) {
      let v541 = v258 * 0.75;
      let v543 = v269 * 0.75;
      let v545 = v309 * 0.75;
      let v558 = v39 * ((smoothstep(0.7, 0.95, v28) * 0.7) + 0.3);
      v238 = mix(v238, (mix(mix(mix(vec3f(0.4423229, 0.2195197, 0.1061561), vec3f(0.5604992, 0.3586539, 0.1636407), v541), vec3f(0.1219857, 0.07805659, 0.07382777), v543), vec3f(0.4995053, 0.1219857, 0.05112205), v545) * ((v26 * 0.26) + 0.86)), (smoothstep(0.32, 0.68, (v531 + ((@noise(m, wp.xz, 0.1111111, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.5))) * v558));
    }
    let v561 = wp.y < 10.8;
    if (v561) {
      let v569 = @fall(8.5, 10.8, wp.y) * v39;
      v238 = mix(v238, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v26 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), v569);
    }
    let v578 = 1.0 - v239;
    let v582 = smoothstep(0.02, 0.2, v39);
    v241 = (max(@fall(0.84, 0.93, mix(v28, ng.y, 0.65)), (((@fall(0.85, 0.94, v28) * smoothstep(0.55, 0.7, ng.y)) * v578) * 0.9)) * v582) * smoothstep(0.05, 0.3, p.extra.z);
  }
  if (v242) {
    let v587 = ng.y > 0.55;
    if (v587) {
      let v591 = v239 * 0.62;
      let v593 = smoothstep(0.35, 0.6, @noise(m, wp.xz, 0.05882353, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).x);
      var v598 = vec4f(0.0);
      let v599 = p.dist < 170.0;
      if (v599) {
        let v596 = @fall(50.0, 170.0, p.dist);
        let v600 = @detail(m, wp.xz, 0.1428571, 0.13, p.ddx_pos.xz, p.ddy_pos.xz);
        let v612 = ((((((v600.y - 0.5) * 0.1) + ((@detail(m, wp.xz, 0.04347826, 0.57, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.1)) - (v600.x * 0.035)) * 2.4) * v596) * v39;
        v238 = v238 * ((v612 * smoothstep(0.55, 0.8, ng.y)) + 1.0);
        let v618 = @detail(m, wp.xz, 0.04761905, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v622 = abs(v618);
        let v630 = abs((ws_tex(m, $detail, (((wp.xz * 0.04761905) + 0.63) + vec2f(-0.003486302, 0.001961045)), (p.ddx_pos.xz * 0.04761905), (p.ddy_pos.xz * 0.04761905)).z - 0.5));
        v598 = (vec4f(smoothstep(0.06, 0.12, v618), smoothstep(0.06, 0.12, (v618 * -1.0)), max((v622 - v630), 0.0), max((v630 - v622), 0.0)) * ((v593 * 0.85) + 0.15)) * v596;
      }
      let v640 = v28 > 0.8;
      let v641 = p.dist < 420.0;
      let v642 = v640 && v641;
      if (v642) {
        let v645 = @detail(m, wp.xz, 0.125, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v649 = abs(v645);
        let v656 = abs((ws_tex(m, $detail, ((wp.xz * 0.125) + vec2f(-0.004357878, 0.002451306)), (p.ddx_pos.xz * 0.125), (p.ddy_pos.xz * 0.125)).z - 0.5));
        let v665 = (vec4f(smoothstep(0.06, 0.12, v645), smoothstep(0.06, 0.12, (v645 * -1.0)), max((v649 - v656), 0.0), max((v656 - v649), 0.0)) * ((v593 * 0.75) + 0.25)) + v598;
        let v667 = @detail(m, wp.xz, 0.1960784, 0.27, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v671 = abs(v667);
        let v679 = abs((ws_tex(m, $detail, (((wp.xz * 0.1960784) + 0.27) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.1960784), (p.ddy_pos.xz * 0.1960784)).z - 0.5));
        var v643 = v665 + (vec4f(smoothstep(0.06, 0.12, v667), smoothstep(0.06, 0.12, (v667 * -1.0)), max((v671 - v679), 0.0), max((v679 - v671), 0.0)) * v593);
        let v687 = @fall(14.0, 60.0, p.dist) * smoothstep(6.0, 11.0, p.dist);
        let v690 = v687 > 0.001;
        if (v690) {
          let v692 = @detail(m, wp.xz, 0.3703704, 0.41, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
          let v696 = abs(v692);
          let v704 = abs((ws_tex(m, $detail, (((wp.xz * 0.3703704) + 0.41) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.3703704), (p.ddy_pos.xz * 0.3703704)).z - 0.5));
          v643 = v643 + (vec4f(smoothstep(0.06, 0.12, v692), smoothstep(0.06, 0.12, (v692 * -1.0)), max((v696 - v704), 0.0), max((v704 - v696), 0.0)) * v687);
        }
        let v712 = v241 * 0.85;
        let v715 = ((1.0 - v591) * (1.0 - v712)) * v39;
        let v720 = v269 * 0.7;
        let v722 = v309 * 0.75;
        v643 = v643 * (((((v715 * smoothstep(0.8, 0.93, v28)) * smoothstep(0.55, 0.8, ng.y)) * max(((1.0 - v720) - v722), 0.0)) * 1.6) * @fall(252.0, 420.0, p.dist));
        let v730 = dot(v238, vec3f(0.3, 0.5, 0.2));
        let v734 = v238 * 1.22;
        let v735 = v239 * 0.75;
        let v737 = clamp(v643.x, 0.0, 1.0);
        v238 = mix(v238, mix(((vec3f(v730) * vec3f(1.12, 1.04, 0.96)) + 0.03), v734, v735), (v737 * 0.7));
        let v740 = clamp(v643.y, 0.0, 1.0);
        v238 = v238 * (1.0 - (v740 * 0.25));
        let v744 = clamp(v643.z, 0.0, 0.5);
        let v747 = clamp(v643.w, 0.0, 0.5);
        v238 = v238 * ((1.0 + (v744 * 0.9)) - (v747 * 0.9));
      }
      let v751 = p.dist < 11.0;
      if (v751) {
        let v754 = @fall(6.0, 11.0, p.dist) * v39;
        let v752 = v754 * smoothstep(0.55, 0.8, ng.y);
        let v758 = v239 * -0.45;
        let v763 = 1.0 - v241;
        let v757 = ((v593 * (v758 + 1.0)) * smoothstep(0.8, 0.93, v28)) * v763;
        v238 = v238 * ((((dot(@noise(m, wp.xz, 1.052632, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).yz, vec2f(0.4, 0.6)) - dot(@noise(m, (wp.xz + vec2f(-0.01394521, 0.00784418)), 1.052632, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).yz, vec2f(0.4, 0.6))) * ((v757 * 1.1) + 0.45)) * v752) + 1.0);
        let v777 = v757 > 0.02;
        if (v777) {
          let v778 = @stone(m, wp.xz, vec2f(-0.8715755, 0.4902612), 0.12, 0.8775826, 0.4794255, 71.0, (v757 * 0.6));
          v238 = v238 * (((v778.d * v752) * -0.42) + 1.0);
          let v787 = v238 * mix(vec3f(0.72, 0.68, 0.74), vec3f(1.26, 1.24, 1.2), v778.b);
          v238 = mix(v238, (v787 * ((dot(v778.c, vec2f(-0.8715755, 0.4902612)) * 0.9) + 1.0)), (v778.a * v752));
        }
      }
    }
    let v795 = v39 * smoothstep(0.62, 0.86, v9.y);
    let v796 = 1.0 - v241;
    let v793 = v795 * v796;
    let v798 = @fall(12.0, 48.0, p.dist);
    let v800 = @fall(60.0, 190.0, p.dist);
    let v802 = v258 * v793;
    let v803 = v802 > 0.01;
    if (v803) {
      let v804 = v802;
      let v815 = (((wp.z + (sin((wp.x * 0.047)) * 2.4)) + (sin(((wp.x * 0.019) + 1.1)) * 4.0)) * 0.2173913) + (sin(((wp.x * 0.033) + (wp.z * 0.06))) * 0.3);
      let v823 = p.dist * 0.0016;
      let v827 = fract(v815) - 0.5;
      let v831 = abs((abs((v827 * 4.6)) - 0.74));
      let v842 = smoothstep(0.3, 0.48, ws_tex(m, $noise, vec2f((wp.x * 0.0212766), (floor(v815) * 0.37)), vec2f((p.ddx_pos.x * 0.0212766), 0.0), vec2f((p.ddy_pos.x * 0.0212766), 0.0)).y);
      v238 = v238 * @tint(vec3f(0.5, 0.42, 0.44), (((((@fall((v823 + 0.02), (v823 + 0.12), v831) * v842) * smoothstep(0.24, 0.5, @noise(m, wp.xz, 0.1886792, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y)) * v800) * v804) * 0.9));
      v238 = v238 * (((((@fall(0.03, 0.12, abs((v831 - 0.21))) * v842) * v798) * v804) * 0.34) + 1.0);
      let v861 = @detail(m, wp.xz, 0.2941176, 0.19, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
      let v866 = abs(v861);
      let v874 = ((smoothstep(0.32, 0.5, abs(v827)) * 0.8) + 0.2) * smoothstep(0.36, 0.6, @noise(m, wp.xz, 0.05263158, 0.4, p.ddx_pos.xz, p.ddy_pos.xz).x);
      v238 = mix(v238, mix(vec3f(0.183549, 0.1636407, 0.1975164), vec3f(0.6253447, 0.5356416, 0.4205079), step(0.0, v861)), ((((smoothstep(0.06, 0.12, v866) * v874) * v804) * v798) * 0.85));
      v238 = v238 * (1.0 - ((((max((abs((@detail(m, (wp.xz + vec2f(-0.01917466, 0.01078575)), 0.2941176, 0.19, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5)) - v866), 0.0) * v874) * v804) * v798) * 1.5));
    }
    let v892 = v269 * v793;
    let v893 = v892 > 0.01;
    if (v893) {
      let v894 = v892;
      v238 = v238 * (((((@detail(m, wp.xz, 0.02439024, 0.33, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.5) * v894) * v800) + 1.0);
      let v903 = smoothstep(0.5, 0.62, ((@noise(m, wp.xz, 0.9090909, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z * 0.6) + (@noise(m, wp.xz, 0.3703704, 0.4, p.ddx_pos.xz, p.ddy_pos.xz).y * 0.4)));
      v238 = v238 * @tint(vec3f(0.6, 0.55, 0.6), ((v903 * v894) * v798));
      let v914 = wp.xz - vec2f(-0.04357878, 0.02451306);
      v238 = v238 * ((((max((smoothstep(0.5, 0.62, ((@noise(m, v914, 0.9090909, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z * 0.6) + (@noise(m, v914, 0.3703704, 0.4, p.ddx_pos.xz, p.ddy_pos.xz).y * 0.4))) - v903), 0.0) * v894) * v798) * 0.5) + 1.0);
      let v928 = (smoothstep(0.4, 0.62, @noise(m, wp.xz, 0.07142857, 0.83, p.ddx_pos.xz, p.ddy_pos.xz).y) * 0.8) + 0.2;
      v238 = mix(v238, vec3f(0.666117, 0.5731589, 0.4534565), ((((smoothstep(0.05, 0.1, abs((@detail(m, wp.xz, 0.4761905, 0.27, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5))) * v928) * v894) * v798) * 0.8));
      v238 = mix(v238, vec3f(0.3992933, 0.3203815, 0.2758328), (((v928 * v894) * (1.0 - v798)) * 0.22));
    }
    let v947 = v309 * v793;
    let v948 = v947 > 0.01;
    if (v948) {
      let v950 = v239 * 0.8;
      let v949 = v947 * (1.0 - v950);
      let v953 = (dot(wp.xz, vec2f(0.83, 0.56)) + (@noise(m, wp.xz, 0.03225806, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y * 0.45)) + (@noise(m, wp.xz, 0.1754386, 0.3, p.ddx_pos.xz, p.ddy_pos.xz).x * 0.07);
      let v961 = fract((v953 * 5.2));
      let v964 = smoothstep(0.34, 0.52, @noise(m, wp.xz, 0.03448276, 0.66, p.ddx_pos.xz, p.ddy_pos.xz).y);
      let v973 = @fall(9.0, 30.0, p.dist);
      v238 = v238 * ((((((@fall(0.08, 0.45, v961) * smoothstep(0.0, 0.08, v961)) * 0.12) * v964) * v949) * v973) + 1.0);
      v238 = v238 * @tint(vec3f(0.84, 0.76, 0.8), ((((smoothstep(0.5, 0.88, v961) * @fall(0.9, 1.0, v961)) * v964) * v949) * v973));
      v238 = mix(v238, vec3f(0.6800203, 0.2427964, 0.09151835), ((smoothstep(0.45, 0.95, ((sin(((v953 * 0.55) + (@noise(m, wp.xz, 0.01408451, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x * 5.0))) * 0.5) + 0.5)) * v949) * 0.4));
      v238 = v238 * @tint(vec3f(0.82, 0.74, 0.76), ((((1.0 - v964) * smoothstep(0.42, 0.6, @noise(m, wp.xz, 0.4761905, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z)) * v949) * v800));
    }
  }
  let v1005 = wp.y < 10.8;
  if (v1005) {
    let v1013 = 1.0 - v39;
    v238 = mix(v238, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v26 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), (@fall(8.5, 10.8, wp.y) * v1013));
  }
  let v1018 = v39 * 0.85;
  let v1022 = normalize(mix(ng, v9.xyz, v1018));
  var v1023 = vec3f(0.0);
  let v1027 = (v1022.y * 0.5) + 0.5;
  var v1025 = mix(vec3f(0.7, 0.31, 0.23), vec3f(0.62, 0.41, 0.54), ((v1027 * v1027) * ((v1027 * -2.0) + 3.0)));
  var v1033 = 0.0;
  var v1036 = vec3f(1.0);
  let v1038 = normalize(v9.xyz);
  let v1040 = length((wp - eye));
  let v1042 = smoothstep(45.0, 170.0, v1040) * 0.4;
  let v1044 = normalize(mix(v1022, v1038, v1042));
  let v1037 = dot(v1044, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v1047 = dot(v1022, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v1055 = @fall(0.5, 0.85, v1022.y);
  v1023 = ((vec3f(5.3, 3.1, 1.28) * v9.w) * mix(clamp((max(v1047, 0.0) / max(dot(v1038, vec3f(-0.9800037, 0.1960007, -0.03430013)), 0.12)), 0.0, 2.0), 1.0, v1042)) * v1055;
  v1033 = smoothstep(-0.15, 0.8, v1037);
  v1025 = v1025 * @tint(vec3f(0.48, 0.56, 0.78), (v1055 * @fall(-0.35, 0.25, v1037)));
  let v1064 = @fall(80.0, 150.0, wp.y);
  v1036 = @tint(vec3f(0.22, 0.62, 1.6), ((v1055 * @fall(-0.2, 0.45, v1037)) * v1064));
  v1025 = v1025 * v1036;
  let v1071 = normalize(mix(v1022, v1038, (v1042 * 0.6)));
  let v1080 = vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x);
  let v1081 = v1080.w - 0.5;
  let v1068 = max(dot(v1071, vec3f(0.9, 0.12, 0.42)), (dot(v1071, vec3f(0.42, -0.1, 0.9)) * @fall(40.0, 60.0, length((wp.xz - vec2f(256.0, 186.0)))))) + (v1081 * 0.3);
  v1023 = v1023 + ((mix((vec3f(1.7, 1.25, 1.15) * smoothstep(0.44, 0.72, v1068)), vec3f(3.3, 2.3, 1.35), smoothstep(0.72, 0.98, v1068)) * ((v1081 * 1.1) + 1.0)) * ((v1055 * v1064) * smoothstep(0.0, 0.12, p.extra.z)));
  v1025 = v1025 * (((dot(v1044, vec3f(-0.2, 0.25, -0.95)) * v1055) * 0.6) + 1.0);
  let v1104 = (dot(v1022, vec3f(-0.8197172, 0.3397925, 0.4610909)) * 0.5) + 0.5;
  var v1101 = mix(vec3f(0.34, 0.2, 0.36), vec3f(1.5, 0.76, 0.52), (v1104 * v1104));
  v1101 = mix(vec3f(0.24, 0.17, 0.38), vec3f(2.4, 1.36, 0.74), v1033);
  let v1108 = smoothstep(0.0, 0.1, p.extra.z);
  let v1109 = 1.0 - p.extra.z;
  let v1113 = (((v1108 * v1109) * v1109) * 5.5) * v1036;
  v1101 = v1101 * v1113;
  let v1118 = (dot(v1022, vec3f(0.62, -0.45, 0.64)) * 0.5) + 0.5;
  let v1126 = v1025 * (p.extra.z + ((v1108 * 0.5) * v1109));
  v1023 = v1023 + (((v1126 + vec3f(0.01, 0.009, 0.016)) + (mix(vec3f(0.05, 0.03, 0.13), vec3f(0.12, 0.095, 0.21), (v1118 * v1118)) * (1.0 - v1108))) * 1.8);
  v1023 = v1023 + v1101;
  let v1132 = vec3f(0.03637973, 0.01774621, 0.012866) * v1036;
  v1023 = v1023 + v1132;
  var v1134 = vec3f(0.0);
  let v1135 = max(dot(v1022, vec3f(-0.8443419, 0.2480254, 0.4749423)), 0.0) * smoothstep(0.0, 0.03, p.extra.z);
  let v1140 = v1135 > 0.0;
  if (v1140) {
    let v1159 = (wp.xz + (vec2f(-3.404255, 1.914894) * (700.0 - wp.y))) * 0.003846154;
    v1134 = (((((((vec3f(0.6, 0.7, 1.1) * mix(1.0, 0.45, smoothstep(0.5, 0.85, p.extra.z))) * (1.0 - p.sun)) * p.extra.w) + p.sun) * @tint(vec3f(0.22, 0.6, 1.5), ((@fall(0.15, 0.65, v1047) * @fall(0.35, 0.7, v1022.y)) * v1064))) * vec3f(4.6895, 3.1295, 1.992)) * v1135) * (1.0 - (mix(0.22, smoothstep(0.52, 0.68, ws_tex(m, $cloud, ((vec2f(dot(v1159, vec2f(-0.8715755, 0.4902612)), dot(v1159, vec2f(-0.4902612, -0.8715755))) * vec2f(0.42, 0.6)) + vec2f((p.time * 0.006), 0.31)), vec2f(0.0), vec2f(0.0)).x), @fall(150.0, 240.0, v1040)) * 0.5));
  }
  let v1174 = v238.xyz;
  let v1175 = v1023 * v1080.x;
  let v1177 = (v1175 + p.col.rgb) + v1134;
  return v1174 * v1177;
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
  var v299 = 0.0;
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
    v69 = mix(v69, mix(vec3f(0.2348953, 0.08241421, 0.09151835), vec3f(0.5234432, 0.183549, 0.04455263), (smoothstep(0.36, 0.366, v161) * @fall(0.43, 0.436, v161))), (((smoothstep(0.3, 0.306, v161) * @fall(0.5, 0.506, v161)) * 0.62) * (((smoothstep(0.45, 0.75, (v9.x * -1.0)) * @fall(60.0, 110.0, wp.y)) * -0.9) + 1.0)));
    v69 = v69 * @tint(mix(vec3f(1.14, 1.12, 0.84), vec3f(0.84, 0.74, 1.12), smoothstep(0.2, 0.8, v98.w)), 0.75);
    v69 = v69 * ((v107 * 0.405) + 1.0);
    v69 = v69 * (1.0 - (smoothstep(0.56, 0.78, ws_tex(m, $noise, (vec2f(v83, wp.y) * vec2f(0.04347826, 0.01111111)), (vec2f(v88, p.ddx_pos.y) * vec2f(0.04347826, 0.01111111)), (vec2f(v92, p.ddy_pos.y) * vec2f(0.04347826, 0.01111111))).y) * 0.22));
    v69 = v69 * ((v18 * 0.28) + 0.86);
  }
  var v238 = v69;
  var v239 = 0.0;
  var v241 = 0.0;
  let v242 = select(0.0, 1.0, v51) > 0.5;
  if (v242) {
    var v243 = mix(vec3f(0.2673581, 0.1390225, 0.1165758), vec3f(0.4995053, 0.183549, 0.07382777), smoothstep(40.0, 105.0, wp.y));
    v243 = mix(v243, vec3f(0.4995053, 0.1701384, 0.07805659), smoothstep(170.0, 235.0, wp.y));
    v243 = mix(v243, vec3f(0.4205079, 0.2309981, 0.1332085), smoothstep(290.0, 350.0, wp.y));
    v299 = @fall(0.82, 1.0, (length(vec2f(((wp.x - 428.0) * 0.01351351), ((wp.z - 250.0) * 0.01923077))) + (((@noise(m, wp.xz, 0.01886792, 0.29, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.36) + ((@noise(m, wp.xz, 0.09090909, 0.61, p.ddx_pos.xz, p.ddy_pos.xz).x - 0.5) * 0.1)))) * step(200.0, wp.y);
    let v331 = v299 * 0.9;
    v243 = mix(v243, vec3f(0.1767743, 0.06972708, 0.02775528), v331);
    let v333 = v243 * vec3f(0.84, 0.62, 0.5);
    v243 = mix(v243, v333, ((smoothstep(0.42, 0.66, @noise(m, wp.xz, 0.008333333, 0.37, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.45) * @fall(2500.0, 8000.0, p.dist)));
    let v340 = v243 * vec3f(1.14, 1.1, 1.02);
    v243 = mix(v243, v340, (@fall(0.3, 0.55, @noise(m, wp.xz, 0.003225806, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.55));
    v243 = v243 * vec3f(0.776, 0.752, 0.776);
    v243 = v243 * (((mix(0.5, v6, @fall(900.0, 3000.0, p.dist)) * 0.16) + (mix(0.5, v26, @fall(90.0, 360.0, p.dist)) * 0.14)) + 0.86);
    v243 = v243 * @tint(vec3f(0.72, 0.62, 0.58), (((smoothstep(0.42, 0.68, @noise(m, wp.xz, 0.02702703, 0.71, p.ddx_pos.xz, p.ddy_pos.xz).y) * 0.6) * @fall(800.0, 2600.0, p.dist)) + ((smoothstep(0.46, 0.64, @noise(m, wp.xz, 0.08, 0.23, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.4) * @fall(280.0, 900.0, p.dist))));
    v243 = v243 * ((mix(0.5, @detail(m, wp.xz, 0.02631579, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y, @fall(700.0, 2400.0, p.dist)) * 0.12) + 0.94);
    let v374 = mix(v243, v69, 0.85);
    v243 = mix(v243, v374, @fall(0.78, 0.97, v28));
    v238 = mix(v69, v243, v39);
    let v378 = wp.xz * 0.002;
    let v379 = p.ddx_pos.xz * 0.002;
    let v380 = p.ddy_pos.xz * 0.002;
    let v381 = vec4f(ws_tex(m, $roads, v378, v379, v380).r, ws_tex(m, $roadHeight, v378, v379, v380).r, ws_tex(m, $roadMiddle, v378, v379, v380).r, 1.0);
    let v387 = (v381.x * step(abs((wp.y - (v381.y * 512.0))), 8.0)) * v39;
    let v395 = v387 * (((step(0.0, wp.x) * step(wp.x, 500.0)) * step(0.0, wp.z)) * step(wp.z, 500.0));
    let v398 = v26 - 0.5;
    v239 = smoothstep(0.08, 0.8, ((v395 + (v46 * 0.5)) + (v398 * 0.2))) * step(0.01, v395);
    var v404 = 0.0;
    var v405 = 0.0;
    var v406 = vec2f(0.0);
    let v407 = v239 > 0.001;
    if (v407) {
      let v408 = @noise(m, wp.xz, 0.5263158, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y;
      let v410 = v299 * 0.7;
      let v415 = v239 * 0.72;
      v238 = mix(v238, (mix(vec3f(0.5234432, 0.2758328, 0.1572807), vec3f(0.1767743, 0.06972708, 0.02775528), v410) * ((v408 * 0.34) + 0.8)), v415);
      let v423 = wp.xz - vec2f(228.0, 88.0);
      let v429 = exp(((v423.y * v423.y) * -0.01111111)) * step(abs(v423.x), 14.0);
      v405 = (((v381.z - 0.5) * 12.0) + ((@noise(m, wp.xz, 0.03448276, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x - 0.5) * 0.5)) + (v429 * 2.5);
      let v433 = (wp.xz + vec2f(0.8, 0.0)) * 0.002;
      let v434 = vec4f(ws_tex(m, $roads, v433, v379, v380).r, ws_tex(m, $roadHeight, v433, v379, v380).r, ws_tex(m, $roadMiddle, v433, v379, v380).r, 1.0);
      let v436 = (wp.xz + vec2f(-0.8, 0.0)) * 0.002;
      let v437 = vec4f(ws_tex(m, $roads, v436, v379, v380).r, ws_tex(m, $roadHeight, v436, v379, v380).r, ws_tex(m, $roadMiddle, v436, v379, v380).r, 1.0);
      let v440 = (wp.xz + vec2f(0.0, 0.8)) * 0.002;
      let v441 = vec4f(ws_tex(m, $roads, v440, v379, v380).r, ws_tex(m, $roadHeight, v440, v379, v380).r, ws_tex(m, $roadMiddle, v440, v379, v380).r, 1.0);
      let v443 = (wp.xz + vec2f(0.0, -0.8)) * 0.002;
      let v444 = vec4f(ws_tex(m, $roads, v443, v379, v380).r, ws_tex(m, $roadHeight, v443, v379, v380).r, ws_tex(m, $roadMiddle, v443, v379, v380).r, 1.0);
      v406 = vec2f((v434.z - v437.z), (v441.z - v444.z));
      let v448 = v239 * step(0.03, v381.z);
      let v454 = length(v406);
      v404 = (v448 * step(0.03, min(min(v434.z, v437.z), min(v441.z, v444.z)))) * @fall(1.5, 2.4, (v454 * 7.5));
      let v458 = v404;
      let v459 = v458 > 0.001;
      if (v459) {
        let v460 = abs(v405);
        let v462 = abs((v460 - 0.74));
        let v466 = @noise(m, wp.xz, 0.5882353, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z * 0.3;
        let v476 = smoothstep(0.3, 0.62, (@noise(m, wp.xz, 0.1639344, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y + v466)) * (1.0 - (smoothstep(0.42, 0.6, ((@noise(m, wp.xz, 0.4347826, 0.71, p.ddx_pos.xz, p.ddy_pos.xz).x * 0.7) + (v408 * 0.3))) * 0.85));
        let v481 = v405 + ((@noise(m, wp.xz, 0.05882353, 0.4, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.9);
        v238 = v238 * ((1.0 - (v458 * ((max((@fall(0.04, 0.2, v462) * v476), (((@fall(0.04, 0.17, abs((abs((abs(v481) - 2.7)) - 0.74))) * smoothstep(0.36, 0.66, (@noise(m, wp.xz, 0.1369863, 0.31, p.ddx_pos.xz, p.ddy_pos.xz).y + v466))) * 0.8) * (1.0 - v429))) * 0.36) + ((@fall(0.15, 0.5, v460) * v408) * 0.1)))) + ((v458 * (@fall(0.06, 0.2, abs((v462 - 0.36))) * v476)) * 0.12));
      }
      let v511 = p.dist < 70.0;
      if (v511) {
        let v514 = @fall(0.37, 0.43, @detail(m, wp.xz, 0.2439024, 0.53, p.ddx_pos.xz, p.ddy_pos.xz).z) * v239;
        v238 = v238 * (1.0 - ((v514 * @fall(25.0, 70.0, p.dist)) * 0.3));
      }
    }
    let v523 = (1.0 - abs(((vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x).z * 255.0) - 1.0))) + (v398 * 0.5);
    let v532 = v523 > 0.07;
    if (v532) {
      let v533 = v299 * 0.75;
      let v546 = v39 * ((smoothstep(0.7, 0.95, v28) * 0.7) + 0.3);
      v238 = mix(v238, (mix(vec3f(0.4423229, 0.2195197, 0.1061561), vec3f(0.1767743, 0.06972708, 0.02775528), v533) * ((v26 * 0.26) + 0.86)), (smoothstep(0.32, 0.68, (v523 + ((@noise(m, wp.xz, 0.1111111, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.5))) * v546));
    }
    let v549 = wp.y < 10.8;
    if (v549) {
      let v557 = @fall(8.5, 10.8, wp.y) * v39;
      v238 = mix(v238, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v26 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), v557);
    }
    let v566 = 1.0 - v239;
    let v570 = smoothstep(0.02, 0.2, v39);
    v241 = (max(@fall(0.84, 0.93, mix(v28, ng.y, 0.65)), (((@fall(0.85, 0.94, v28) * smoothstep(0.55, 0.7, ng.y)) * v566) * 0.9)) * v570) * smoothstep(0.05, 0.3, p.extra.z);
  }
  if (v242) {
    let v575 = ng.y > 0.55;
    if (v575) {
      let v579 = v239 * 0.62;
      let v581 = smoothstep(0.35, 0.6, @noise(m, wp.xz, 0.05882353, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).x);
      var v586 = vec4f(0.0);
      let v587 = p.dist < 170.0;
      if (v587) {
        let v584 = @fall(50.0, 170.0, p.dist);
        let v588 = @detail(m, wp.xz, 0.1428571, 0.13, p.ddx_pos.xz, p.ddy_pos.xz);
        let v600 = ((((((v588.y - 0.5) * 0.1) + ((@detail(m, wp.xz, 0.04347826, 0.57, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.1)) - (v588.x * 0.035)) * 2.4) * v584) * v39;
        v238 = v238 * ((v600 * smoothstep(0.55, 0.8, ng.y)) + 1.0);
        let v606 = @detail(m, wp.xz, 0.04761905, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v610 = abs(v606);
        let v618 = abs((ws_tex(m, $detail, (((wp.xz * 0.04761905) + 0.63) + vec2f(-0.003486302, 0.001961045)), (p.ddx_pos.xz * 0.04761905), (p.ddy_pos.xz * 0.04761905)).z - 0.5));
        v586 = (vec4f(smoothstep(0.06, 0.12, v606), smoothstep(0.06, 0.12, (v606 * -1.0)), max((v610 - v618), 0.0), max((v618 - v610), 0.0)) * ((v581 * 0.85) + 0.15)) * v584;
      }
      let v628 = v28 > 0.8;
      let v629 = p.dist < 420.0;
      let v630 = v628 && v629;
      if (v630) {
        let v633 = @detail(m, wp.xz, 0.125, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v637 = abs(v633);
        let v644 = abs((ws_tex(m, $detail, ((wp.xz * 0.125) + vec2f(-0.004357878, 0.002451306)), (p.ddx_pos.xz * 0.125), (p.ddy_pos.xz * 0.125)).z - 0.5));
        let v653 = (vec4f(smoothstep(0.06, 0.12, v633), smoothstep(0.06, 0.12, (v633 * -1.0)), max((v637 - v644), 0.0), max((v644 - v637), 0.0)) * ((v581 * 0.75) + 0.25)) + v586;
        let v655 = @detail(m, wp.xz, 0.1960784, 0.27, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v659 = abs(v655);
        let v667 = abs((ws_tex(m, $detail, (((wp.xz * 0.1960784) + 0.27) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.1960784), (p.ddy_pos.xz * 0.1960784)).z - 0.5));
        var v631 = v653 + (vec4f(smoothstep(0.06, 0.12, v655), smoothstep(0.06, 0.12, (v655 * -1.0)), max((v659 - v667), 0.0), max((v667 - v659), 0.0)) * v581);
        let v675 = @fall(14.0, 60.0, p.dist) * smoothstep(6.0, 11.0, p.dist);
        let v678 = v675 > 0.001;
        if (v678) {
          let v680 = @detail(m, wp.xz, 0.3703704, 0.41, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
          let v684 = abs(v680);
          let v692 = abs((ws_tex(m, $detail, (((wp.xz * 0.3703704) + 0.41) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.3703704), (p.ddy_pos.xz * 0.3703704)).z - 0.5));
          v631 = v631 + (vec4f(smoothstep(0.06, 0.12, v680), smoothstep(0.06, 0.12, (v680 * -1.0)), max((v684 - v692), 0.0), max((v692 - v684), 0.0)) * v675);
        }
        let v700 = v241 * 0.85;
        let v703 = ((1.0 - v579) * (1.0 - v700)) * v39;
        let v708 = v299 * 0.85;
        v631 = v631 * (((((v703 * smoothstep(0.8, 0.93, v28)) * smoothstep(0.55, 0.8, ng.y)) * (1.0 - v708)) * 1.6) * @fall(252.0, 420.0, p.dist));
        let v715 = dot(v238, vec3f(0.3, 0.5, 0.2));
        let v719 = v238 * 1.22;
        let v720 = v239 * 0.75;
        let v722 = clamp(v631.x, 0.0, 1.0);
        v238 = mix(v238, mix(((vec3f(v715) * vec3f(1.12, 1.04, 0.96)) + 0.03), v719, v720), (v722 * 0.7));
        let v725 = clamp(v631.y, 0.0, 1.0);
        v238 = v238 * (1.0 - (v725 * 0.25));
        let v729 = clamp(v631.z, 0.0, 0.5);
        let v732 = clamp(v631.w, 0.0, 0.5);
        v238 = v238 * ((1.0 + (v729 * 0.9)) - (v732 * 0.9));
      }
    }
    let v738 = v39 * smoothstep(0.62, 0.86, v9.y);
    let v739 = 1.0 - v241;
    let v745 = v299 * (v738 * v739);
    let v746 = v745 > 0.01;
    if (v746) {
      let v741 = @fall(12.0, 48.0, p.dist);
      let v747 = v745;
      v238 = v238 * @tint(vec3f(0.6, 0.55, 0.56), (smoothstep(0.5, 0.64, @noise(m, wp.xz, 0.04761905, 0.77, p.ddx_pos.xz, p.ddy_pos.xz).y) * v747));
      let v756 = @pock(m, wp.xz).a;
      v238 = v238 * @tint(vec3f(0.55, 0.48, 0.52), ((v756 * v747) * v741));
      v238 = v238 * ((((max((@pock(m, (wp.xz + vec2f(-0.01743151, 0.009805225))).a - v756), 0.0) * v747) * v741) * 0.4) + 1.0);
      let v770 = smoothstep(0.42, 0.62, @noise(m, wp.xz, 0.07692308, 0.05, p.ddx_pos.xz, p.ddy_pos.xz).x);
      var v773 = 0.0;
      let v774 = wp.xz * 5.882353;
      let v776 = fract((sin(dot(floor(v774), vec2f(39.346, 11.135))) * 24634.63));
      let v782 = (fract(v774) - ((fract((v776 * 3.7)) * 0.3) + 0.35)) * 0.17;
      let v791 = (p.dist * 0.0006) + 0.0024;
      let v792 = v791 * 2.0;
      let v794 = (v776 * 1.5) + 0.4;
      let v795 = cos(v794);
      let v797 = sin(v794);
      v773 = (@fall(v791, v792, abs((((v782.y * v795) - (v782.x * v797)) + ((v776 - 0.5) * 0.08)))) * @fall(0.0442, 0.0578, abs(((v782.x * v795) + (v782.y * v797))))) * step(0.4, fract((v776 * 9.1)));
      let v815 = (wp.xz * 4.347826) + 6.85;
      let v818 = fract((sin(dot(floor(v815), vec2f(39.346, 11.135))) * 24634.63));
      let v824 = (fract(v815) - ((fract((v818 * 3.7)) * 0.3) + 0.35)) * 0.23;
      let v833 = (v818 * 1.5) + 1.7;
      let v834 = cos(v833);
      let v836 = sin(v833);
      v773 = max(v773, ((@fall(v791, v792, abs((((v824.y * v834) - (v824.x * v836)) + ((v818 - 0.5) * 0.08)))) * @fall(0.0598, 0.0782, abs(((v824.x * v834) + (v824.y * v836))))) * step(0.4, fract((v818 * 9.1)))));
      let v855 = (wp.xz * 3.448276) + 12.33;
      let v858 = fract((sin(dot(floor(v855), vec2f(39.346, 11.135))) * 24634.63));
      let v864 = (fract(v855) - ((fract((v858 * 3.7)) * 0.3) + 0.35)) * 0.29;
      let v873 = (v858 * 1.5) + 2.6;
      let v874 = cos(v873);
      let v876 = sin(v873);
      v773 = max(v773, ((@fall(v791, v792, abs((((v864.y * v874) - (v864.x * v876)) + ((v858 - 0.5) * 0.08)))) * @fall(0.0754, 0.0986, abs(((v864.x * v874) + (v864.y * v876))))) * step(0.4, fract((v858 * 9.1)))));
      let v895 = (wp.xz * 4.761905) + 17.81;
      let v898 = fract((sin(dot(floor(v895), vec2f(39.346, 11.135))) * 24634.63));
      let v904 = (fract(v895) - ((fract((v898 * 3.7)) * 0.3) + 0.35)) * 0.21;
      let v913 = (v898 * 1.5) + 3.4;
      let v914 = cos(v913);
      let v916 = sin(v913);
      v773 = max(v773, ((@fall(v791, v792, abs((((v904.y * v914) - (v904.x * v916)) + ((v898 - 0.5) * 0.08)))) * @fall(0.0546, 0.0714, abs(((v904.x * v914) + (v904.y * v916))))) * step(0.4, fract((v898 * 9.1)))));
      let v935 = v773 * v770;
      let v937 = @fall(7.0, 24.0, p.dist);
      v238 = mix(v238, vec3f(0.7667436, 0.4647411, 0.1165758), (((v935 * v747) * v937) * 0.9));
      v238 = mix(v238, vec3f(0.5234432, 0.2758328, 0.07382777), (((v770 * v747) * (1.0 - (v937 * 0.65))) * 0.4));
    }
  }
  let v947 = wp.y < 10.8;
  if (v947) {
    let v955 = 1.0 - v39;
    v238 = mix(v238, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v26 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), (@fall(8.5, 10.8, wp.y) * v955));
  }
  let v961 = v39 * 0.85;
  let v965 = normalize(mix(ng, v9.xyz, v961));
  var v966 = vec3f(0.0);
  let v970 = (v965.y * 0.5) + 0.5;
  var v968 = mix(vec3f(0.7, 0.31, 0.23), vec3f(0.62, 0.41, 0.54), ((v970 * v970) * ((v970 * -2.0) + 3.0)));
  var v976 = 0.0;
  var v979 = vec3f(1.0);
  let v981 = normalize(v9.xyz);
  let v983 = length((wp - eye));
  let v985 = smoothstep(45.0, 170.0, v983) * 0.4;
  let v987 = normalize(mix(v965, v981, v985));
  let v980 = dot(v987, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v990 = dot(v965, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v998 = @fall(0.5, 0.85, v965.y);
  v966 = ((vec3f(5.3, 3.1, 1.28) * v9.w) * mix(clamp((max(v990, 0.0) / max(dot(v981, vec3f(-0.9800037, 0.1960007, -0.03430013)), 0.12)), 0.0, 2.0), 1.0, v985)) * v998;
  v976 = smoothstep(-0.15, 0.8, v980);
  v968 = v968 * @tint(vec3f(0.48, 0.56, 0.78), (v998 * @fall(-0.35, 0.25, v980)));
  let v1007 = @fall(80.0, 150.0, wp.y);
  v979 = @tint(vec3f(0.22, 0.62, 1.6), ((v998 * @fall(-0.2, 0.45, v980)) * v1007));
  v968 = v968 * v979;
  let v1014 = normalize(mix(v965, v981, (v985 * 0.6)));
  let v1023 = vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x);
  let v1024 = v1023.w - 0.5;
  let v1011 = max(dot(v1014, vec3f(0.9, 0.12, 0.42)), (dot(v1014, vec3f(0.42, -0.1, 0.9)) * @fall(40.0, 60.0, length((wp.xz - vec2f(256.0, 186.0)))))) + (v1024 * 0.3);
  v966 = v966 + ((mix((vec3f(1.7, 1.25, 1.15) * smoothstep(0.44, 0.72, v1011)), vec3f(3.3, 2.3, 1.35), smoothstep(0.72, 0.98, v1011)) * ((v1024 * 1.1) + 1.0)) * ((v998 * v1007) * smoothstep(0.0, 0.12, p.extra.z)));
  v968 = v968 * (((dot(v987, vec3f(-0.2, 0.25, -0.95)) * v998) * 0.6) + 1.0);
  let v1047 = (dot(v965, vec3f(-0.8197172, 0.3397925, 0.4610909)) * 0.5) + 0.5;
  var v1044 = mix(vec3f(0.34, 0.2, 0.36), vec3f(1.5, 0.76, 0.52), (v1047 * v1047));
  v1044 = mix(vec3f(0.24, 0.17, 0.38), vec3f(2.4, 1.36, 0.74), v976);
  let v1051 = smoothstep(0.0, 0.1, p.extra.z);
  let v1052 = 1.0 - p.extra.z;
  let v1056 = (((v1051 * v1052) * v1052) * 5.5) * v979;
  v1044 = v1044 * v1056;
  let v1061 = (dot(v965, vec3f(0.62, -0.45, 0.64)) * 0.5) + 0.5;
  let v1069 = v968 * (p.extra.z + ((v1051 * 0.5) * v1052));
  v966 = v966 + (((v1069 + vec3f(0.01, 0.009, 0.016)) + (mix(vec3f(0.05, 0.03, 0.13), vec3f(0.12, 0.095, 0.21), (v1061 * v1061)) * (1.0 - v1051))) * 1.8);
  v966 = v966 + v1044;
  let v1075 = vec3f(0.03637973, 0.01774621, 0.012866) * v979;
  v966 = v966 + v1075;
  var v1077 = vec3f(0.0);
  let v1078 = max(dot(v965, vec3f(-0.8443419, 0.2480254, 0.4749423)), 0.0) * smoothstep(0.0, 0.03, p.extra.z);
  let v1083 = v1078 > 0.0;
  if (v1083) {
    let v1102 = (wp.xz + (vec2f(-3.404255, 1.914894) * (700.0 - wp.y))) * 0.003846154;
    v1077 = (((((((vec3f(0.6, 0.7, 1.1) * mix(1.0, 0.45, smoothstep(0.5, 0.85, p.extra.z))) * (1.0 - p.sun)) * p.extra.w) + p.sun) * @tint(vec3f(0.22, 0.6, 1.5), ((@fall(0.15, 0.65, v990) * @fall(0.35, 0.7, v965.y)) * v1007))) * vec3f(4.6895, 3.1295, 1.992)) * v1078) * (1.0 - (mix(0.22, smoothstep(0.52, 0.68, ws_tex(m, $cloud, ((vec2f(dot(v1102, vec2f(-0.8715755, 0.4902612)), dot(v1102, vec2f(-0.4902612, -0.8715755))) * vec2f(0.42, 0.6)) + vec2f((p.time * 0.006), 0.31)), vec2f(0.0), vec2f(0.0)).x), @fall(150.0, 240.0, v983)) * 0.5));
  }
  let v1117 = v238.xyz;
  let v1118 = v966 * v1023.x;
  let v1120 = (v1118 + p.col.rgb) + v1077;
  return v1117 * v1120;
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
  var v327 = 0.0;
  var v321 = 0.0;
  var v289 = 0.0;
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
    v69 = mix(v69, mix(vec3f(0.2348953, 0.08241421, 0.09151835), vec3f(0.5234432, 0.183549, 0.04455263), (smoothstep(0.36, 0.366, v161) * @fall(0.43, 0.436, v161))), (((smoothstep(0.3, 0.306, v161) * @fall(0.5, 0.506, v161)) * 0.62) * (((smoothstep(0.45, 0.75, (v9.x * -1.0)) * @fall(60.0, 110.0, wp.y)) * -0.9) + 1.0)));
    v69 = v69 * @tint(mix(vec3f(1.14, 1.12, 0.84), vec3f(0.84, 0.74, 1.12), smoothstep(0.2, 0.8, v98.w)), 0.75);
    v69 = v69 * ((v107 * 0.405) + 1.0);
    v69 = v69 * (1.0 - (smoothstep(0.56, 0.78, ws_tex(m, $noise, (vec2f(v83, wp.y) * vec2f(0.04347826, 0.01111111)), (vec2f(v88, p.ddx_pos.y) * vec2f(0.04347826, 0.01111111)), (vec2f(v92, p.ddy_pos.y) * vec2f(0.04347826, 0.01111111))).y) * 0.22));
    v69 = v69 * ((v18 * 0.28) + 0.86);
  }
  var v238 = v69;
  var v241 = 0.0;
  let v242 = select(0.0, 1.0, v51) > 0.5;
  if (v242) {
    var v243 = mix(vec3f(0.2673581, 0.1390225, 0.1165758), vec3f(0.4995053, 0.183549, 0.07382777), smoothstep(40.0, 105.0, wp.y));
    v243 = mix(v243, vec3f(0.4995053, 0.1701384, 0.07805659), smoothstep(170.0, 235.0, wp.y));
    v243 = mix(v243, vec3f(0.4205079, 0.2309981, 0.1332085), smoothstep(290.0, 350.0, wp.y));
    let v250 = ((@noise(m, wp.xz, 0.01886792, 0.29, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.36) + ((@noise(m, wp.xz, 0.09090909, 0.61, p.ddx_pos.xz, p.ddy_pos.xz).x - 0.5) * 0.1);
    v289 = @fall(0.82, 1.0, (length(vec2f(((wp.x - 442.0) * 0.01190476), ((wp.z - 48.0) * 0.01351351))) + v250)) * step(200.0, wp.y);
    v321 = smoothstep(296.0, 312.0, wp.y) * smoothstep(330.0, 372.0, (wp.z + (v250 * 90.0)));
    v327 = @fall(30.0, 38.0, wp.y) * smoothstep(0.12, 0.3, p.extra.z);
    let v331 = v289 * 0.9;
    let v332 = mix(v243, vec3f(0.5604992, 0.2195197, 0.1275298), v331);
    let v333 = v327 * 0.9;
    let v335 = v321 * 0.9;
    v243 = mix(mix(v332, vec3f(0.2427964, 0.1975164, 0.1636407), v333), vec3f(0.4761773, 0.3203815, 0.2047101), v335);
    let v337 = v243 * vec3f(0.84, 0.62, 0.5);
    v243 = mix(v243, v337, ((smoothstep(0.42, 0.66, @noise(m, wp.xz, 0.008333333, 0.37, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.45) * @fall(2500.0, 8000.0, p.dist)));
    let v344 = v243 * vec3f(1.14, 1.1, 1.02);
    v243 = mix(v243, v344, (@fall(0.3, 0.55, @noise(m, wp.xz, 0.003225806, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.55));
    v243 = v243 * vec3f(0.776, 0.752, 0.776);
    v243 = v243 * (((mix(0.5, v6, @fall(900.0, 3000.0, p.dist)) * 0.16) + (mix(0.5, v26, @fall(90.0, 360.0, p.dist)) * 0.14)) + 0.86);
    v243 = v243 * @tint(vec3f(0.72, 0.62, 0.58), (((smoothstep(0.42, 0.68, @noise(m, wp.xz, 0.02702703, 0.71, p.ddx_pos.xz, p.ddy_pos.xz).y) * 0.6) * @fall(800.0, 2600.0, p.dist)) + ((smoothstep(0.46, 0.64, @noise(m, wp.xz, 0.08, 0.23, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.4) * @fall(280.0, 900.0, p.dist))));
    v243 = v243 * ((mix(0.5, @detail(m, wp.xz, 0.02631579, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y, @fall(700.0, 2400.0, p.dist)) * 0.12) + 0.94);
    let v378 = mix(v243, v69, 0.85);
    v243 = mix(v243, v378, @fall(0.78, 0.97, v28));
    v238 = mix(v69, v243, v39);
    let v386 = (1.0 - abs(((vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x).z * 255.0) - 1.0))) + ((v26 - 0.5) * 0.5);
    let v396 = v386 > 0.07;
    if (v396) {
      let v397 = v289 * 0.75;
      let v399 = v327 * 0.75;
      let v401 = v321 * 0.75;
      let v414 = v39 * ((smoothstep(0.7, 0.95, v28) * 0.7) + 0.3);
      v238 = mix(v238, (mix(mix(mix(vec3f(0.4423229, 0.2195197, 0.1061561), vec3f(0.5604992, 0.2195197, 0.1275298), v397), vec3f(0.2427964, 0.1975164, 0.1636407), v399), vec3f(0.4761773, 0.3203815, 0.2047101), v401) * ((v26 * 0.26) + 0.86)), (smoothstep(0.32, 0.68, (v386 + ((@noise(m, wp.xz, 0.1111111, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.5))) * v414));
    }
    let v417 = wp.y < 10.8;
    if (v417) {
      let v425 = @fall(8.5, 10.8, wp.y) * v39;
      v238 = mix(v238, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v26 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), v425);
    }
    let v436 = smoothstep(0.02, 0.2, v39);
    v241 = (max(@fall(0.84, 0.93, mix(v28, ng.y, 0.65)), ((@fall(0.85, 0.94, v28) * smoothstep(0.55, 0.7, ng.y)) * 0.9)) * v436) * smoothstep(0.05, 0.3, p.extra.z);
  }
  if (v242) {
    let v441 = ng.y > 0.55;
    if (v441) {
      let v445 = smoothstep(0.35, 0.6, @noise(m, wp.xz, 0.05882353, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).x);
      var v450 = vec4f(0.0);
      let v451 = p.dist < 170.0;
      if (v451) {
        let v448 = @fall(50.0, 170.0, p.dist);
        let v452 = @detail(m, wp.xz, 0.1428571, 0.13, p.ddx_pos.xz, p.ddy_pos.xz);
        let v464 = ((((((v452.y - 0.5) * 0.1) + ((@detail(m, wp.xz, 0.04347826, 0.57, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.1)) - (v452.x * 0.035)) * 2.4) * v448) * v39;
        v238 = v238 * ((v464 * smoothstep(0.55, 0.8, ng.y)) + 1.0);
        let v470 = @detail(m, wp.xz, 0.04761905, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v474 = abs(v470);
        let v482 = abs((ws_tex(m, $detail, (((wp.xz * 0.04761905) + 0.63) + vec2f(-0.003486302, 0.001961045)), (p.ddx_pos.xz * 0.04761905), (p.ddy_pos.xz * 0.04761905)).z - 0.5));
        v450 = (vec4f(smoothstep(0.06, 0.12, v470), smoothstep(0.06, 0.12, (v470 * -1.0)), max((v474 - v482), 0.0), max((v482 - v474), 0.0)) * ((v445 * 0.85) + 0.15)) * v448;
      }
      let v492 = v28 > 0.8;
      let v493 = p.dist < 420.0;
      let v494 = v492 && v493;
      if (v494) {
        let v497 = @detail(m, wp.xz, 0.125, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v501 = abs(v497);
        let v508 = abs((ws_tex(m, $detail, ((wp.xz * 0.125) + vec2f(-0.004357878, 0.002451306)), (p.ddx_pos.xz * 0.125), (p.ddy_pos.xz * 0.125)).z - 0.5));
        let v517 = (vec4f(smoothstep(0.06, 0.12, v497), smoothstep(0.06, 0.12, (v497 * -1.0)), max((v501 - v508), 0.0), max((v508 - v501), 0.0)) * ((v445 * 0.75) + 0.25)) + v450;
        let v519 = @detail(m, wp.xz, 0.1960784, 0.27, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v523 = abs(v519);
        let v531 = abs((ws_tex(m, $detail, (((wp.xz * 0.1960784) + 0.27) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.1960784), (p.ddy_pos.xz * 0.1960784)).z - 0.5));
        var v495 = v517 + (vec4f(smoothstep(0.06, 0.12, v519), smoothstep(0.06, 0.12, (v519 * -1.0)), max((v523 - v531), 0.0), max((v531 - v523), 0.0)) * v445);
        let v539 = @fall(14.0, 60.0, p.dist) * smoothstep(6.0, 11.0, p.dist);
        let v542 = v539 > 0.001;
        if (v542) {
          let v544 = @detail(m, wp.xz, 0.3703704, 0.41, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
          let v548 = abs(v544);
          let v556 = abs((ws_tex(m, $detail, (((wp.xz * 0.3703704) + 0.41) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.3703704), (p.ddy_pos.xz * 0.3703704)).z - 0.5));
          v495 = v495 + (vec4f(smoothstep(0.06, 0.12, v544), smoothstep(0.06, 0.12, (v544 * -1.0)), max((v548 - v556), 0.0), max((v556 - v548), 0.0)) * v539);
        }
        let v564 = v241 * 0.85;
        let v566 = (1.0 - v564) * v39;
        let v571 = v289 * 0.95;
        let v573 = v321 * 0.6;
        v495 = v495 * (((((v566 * smoothstep(0.8, 0.93, v28)) * smoothstep(0.55, 0.8, ng.y)) * max(((1.0 - v571) - v573), 0.0)) * 1.6) * @fall(252.0, 420.0, p.dist));
        let v581 = dot(v238, vec3f(0.3, 0.5, 0.2));
        let v585 = clamp(v495.x, 0.0, 1.0);
        v238 = mix(v238, ((vec3f(v581) * vec3f(1.12, 1.04, 0.96)) + 0.03), (v585 * 0.7));
        let v588 = clamp(v495.y, 0.0, 1.0);
        v238 = v238 * (1.0 - (v588 * 0.25));
        let v592 = clamp(v495.z, 0.0, 0.5);
        let v595 = clamp(v495.w, 0.0, 0.5);
        v238 = v238 * ((1.0 + (v592 * 0.9)) - (v595 * 0.9));
      }
      let v599 = p.dist < 11.0;
      if (v599) {
        let v602 = @fall(6.0, 11.0, p.dist) * v39;
        let v600 = v602 * smoothstep(0.55, 0.8, ng.y);
        let v608 = 1.0 - v241;
        let v605 = (v445 * smoothstep(0.8, 0.93, v28)) * v608;
        v238 = v238 * ((((dot(@noise(m, wp.xz, 1.052632, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).yz, vec2f(0.4, 0.6)) - dot(@noise(m, (wp.xz + vec2f(-0.01394521, 0.00784418)), 1.052632, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).yz, vec2f(0.4, 0.6))) * ((v605 * 1.1) + 0.45)) * v600) + 1.0);
        let v622 = v605 > 0.02;
        if (v622) {
          let v623 = @stone(m, wp.xz, vec2f(-0.8715755, 0.4902612), 0.12, 0.8775826, 0.4794255, 71.0, (v605 * 0.6));
          v238 = v238 * (((v623.d * v600) * -0.42) + 1.0);
          let v632 = v238 * mix(vec3f(0.72, 0.68, 0.74), vec3f(1.26, 1.24, 1.2), v623.b);
          v238 = mix(v238, (v632 * ((dot(v623.c, vec2f(-0.8715755, 0.4902612)) * 0.9) + 1.0)), (v623.a * v600));
        }
      }
    }
    let v640 = v39 * smoothstep(0.62, 0.86, v9.y);
    let v641 = 1.0 - v241;
    let v638 = v640 * v641;
    let v643 = @fall(12.0, 48.0, p.dist);
    let v645 = @fall(60.0, 190.0, p.dist);
    let v647 = v289 * v638;
    let v648 = v647 > 0.01;
    if (v648) {
      let v649 = v647;
      let v650 = step(0.5, @noise(m, wp.xz, 0.02564103, 0.47, p.ddx_pos.xz, p.ddy_pos.xz).y);
      let v653 = wp.xz - vec2f(442.0, 48.0);
      let v656 = mix(0.5, 1.25, v650);
      let v655 = dot(v653, vec2f(cos(v656), sin(v656))) + ((sin(((v653.x * 0.071) + (sin((v653.y * 0.043)) * 1.3))) * 2.6) + (sin((((v653.y * 0.093) + (v653.x * 0.031)) + (v650 * 2.0))) * 1.5));
      v238 = mix(v238, mix(vec3f(0.4534565, 0.1390225, 0.08690125), vec3f(0.6800203, 0.3586539, 0.2047101), smoothstep(0.15, 0.85, ((((sin((v655 * 0.62)) * 0.6) + (sin(((v655 * 0.23) + 1.3)) * 0.4)) * 0.5) + 0.5))), (v649 * ((v645 * 0.3) + 0.3)));
      let v693 = fract(((v655 * 1.55) + (@noise(m, wp.xz, 0.09090909, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y * 0.9)));
      let v699 = ((smoothstep(0.34, 0.6, @noise(m, wp.xz, 0.05882353, 0.23, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.85) + 0.15) * v643;
      v238 = v238 * (1.0 + (((@fall(0.0, 0.16, v693) * v699) * 0.24) * v649));
      v238 = v238 * @tint(vec3f(0.72, 0.62, 0.68), ((smoothstep(0.7, 0.95, v693) * v699) * v649));
      v238 = mix(v238, vec3f(0.6253447, 0.2844521, 0.1275298), ((smoothstep(0.62, 0.7, @noise(m, wp.xz, 0.04347826, 0.55, p.ddx_pos.xz, p.ddy_pos.xz).y) * v649) * 0.85));
    }
    let v721 = v321 * v638;
    let v722 = v721 > 0.01;
    if (v722) {
      let v723 = v721;
      let v724 = (wp.xz + ((@noise(m, wp.xz, 0.1111111, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).xy - 0.5) * 0.8)) * 0.04;
      let v731 = p.ddx_pos.xz * 0.04;
      let v732 = p.ddy_pos.xz * 0.04;
      let v730 = ws_tex(m, $detail, v724, v731, v732);
      let v734 = smoothstep(0.4, 0.58, @noise(m, wp.xz, 0.03030303, 0.07, p.ddx_pos.xz, p.ddy_pos.xz).y);
      v238 = v238 * ((((((v730.y - 0.5) * 0.3) * v734) * v723) * v645) + 1.0);
      v238 = v238 * @tint(vec3f(0.62, 0.55, 0.6), (((smoothstep(0.55, 0.95, v730.x) * v734) * v723) * v645));
      v238 = v238 * (((((max((ws_tex(m, $detail, (v724 + vec2f(-0.001394521, 0.000784418)), v731, v732).x - v730.x), 0.0) * v734) * v723) * v643) * 0.3) + 1.0);
      v238 = mix(v238, vec3f(0.2508402, 0.2758328, 0.1636407), (((((smoothstep(0.62, 0.72, @noise(m, wp.xz, 0.5882353, 0.4, p.ddx_pos.xz, p.ddy_pos.xz).y) * smoothstep(0.5, 0.62, @noise(m, wp.xz, 0.08333333, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x)) * v734) * v723) * v645) * 0.6));
      let v770 = 1.0 - v734;
      v238 = mix(v238, vec3f(0.3992933, 0.1636407, 0.05112205), ((v770 * v723) * 0.6));
      let v807 = (((smoothstep(0.52, 0.7, ws_tex(m, $noise, vec2f((((wp.x * 0.8) + (wp.z * 0.6)) * 2.0), (((wp.z * 0.8) - (wp.x * 0.6)) * 0.3225806)), vec2f((((p.ddx_pos.x * 0.8) + (p.ddx_pos.z * 0.6)) * 2.0), (((p.ddx_pos.z * 0.8) - (p.ddx_pos.x * 0.6)) * 0.3225806)), vec2f((((p.ddy_pos.x * 0.8) + (p.ddy_pos.z * 0.6)) * 2.0), (((p.ddy_pos.z * 0.8) - (p.ddy_pos.x * 0.6)) * 0.3225806))).z) * v770) * v723) * v643) * 0.7;
      v238 = v238 * @tint(vec3f(0.72, 0.58, 0.54), v807);
    }
    let v810 = v327 * v638;
    let v811 = v810 > 0.01;
    if (v811) {
      let v812 = v810;
      let v819 = (wp.xz + ((@noise(m, wp.xz, 0.1428571, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).xy - 0.5) * 0.5)) * 0.07407407;
      let v826 = p.ddx_pos.xz * 0.07407407;
      let v827 = p.ddy_pos.xz * 0.07407407;
      let v825 = ws_tex(m, $detail, v819, v826, v827);
      let v829 = smoothstep(0.36, 0.52, @noise(m, wp.xz, 0.03225806, 0.21, p.ddx_pos.xz, p.ddy_pos.xz).y);
      v238 = v238 * (((((v825.y - 0.5) * 0.3) * v812) * v645) + 1.0);
      v238 = v238 * @tint(vec3f(0.34, 0.3, 0.36), (((smoothstep(0.25, 0.75, v825.x) * v829) * v812) * v643));
      v238 = v238 * (((((max((ws_tex(m, $detail, (v819 + vec2f(-0.003486302, 0.001961045)), v826, v827).x - v825.x), 0.0) * v829) * v812) * v643) * 0.35) + 1.0);
      v238 = v238 * @tint(vec3f(0.5, 0.5, 0.58), (@fall(9.4, 13.7, (wp.y + ((@noise(m, wp.xz, 0.05882353, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x - 0.5) * 3.0))) * v812));
      let v861 = @detail(m, wp.xz, 0.1612903, 0.44, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
      v238 = mix(v238, mix(vec3f(0.08690125, 0.1061561, 0.1636407), vec3f(0.3992933, 0.4205079, 0.4647411), step(0.0, v861)), ((((smoothstep(0.05, 0.11, abs(v861)) * smoothstep(0.5, 0.62, @noise(m, wp.xz, 0.06666667, 0.9, p.ddx_pos.xz, p.ddy_pos.xz).x)) * v812) * v645) * 0.85));
    }
  }
  let v873 = wp.y < 10.8;
  if (v873) {
    let v881 = 1.0 - v39;
    v238 = mix(v238, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v26 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), (@fall(8.5, 10.8, wp.y) * v881));
  }
  let v887 = v39 * 0.85;
  let v891 = normalize(mix(ng, v9.xyz, v887));
  var v892 = vec3f(0.0);
  let v896 = (v891.y * 0.5) + 0.5;
  var v894 = mix(vec3f(0.7, 0.31, 0.23), vec3f(0.62, 0.41, 0.54), ((v896 * v896) * ((v896 * -2.0) + 3.0)));
  var v902 = 0.0;
  var v905 = vec3f(1.0);
  let v907 = normalize(v9.xyz);
  let v909 = length((wp - eye));
  let v911 = smoothstep(45.0, 170.0, v909) * 0.4;
  let v913 = normalize(mix(v891, v907, v911));
  let v906 = dot(v913, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v916 = dot(v891, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v924 = @fall(0.5, 0.85, v891.y);
  v892 = ((vec3f(5.3, 3.1, 1.28) * v9.w) * mix(clamp((max(v916, 0.0) / max(dot(v907, vec3f(-0.9800037, 0.1960007, -0.03430013)), 0.12)), 0.0, 2.0), 1.0, v911)) * v924;
  v902 = smoothstep(-0.15, 0.8, v906);
  v894 = v894 * @tint(vec3f(0.48, 0.56, 0.78), (v924 * @fall(-0.35, 0.25, v906)));
  let v933 = @fall(80.0, 150.0, wp.y);
  v905 = @tint(vec3f(0.22, 0.62, 1.6), ((v924 * @fall(-0.2, 0.45, v906)) * v933));
  v894 = v894 * v905;
  let v940 = normalize(mix(v891, v907, (v911 * 0.6)));
  let v949 = vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x);
  let v950 = v949.w - 0.5;
  let v937 = max(dot(v940, vec3f(0.9, 0.12, 0.42)), (dot(v940, vec3f(0.42, -0.1, 0.9)) * @fall(40.0, 60.0, length((wp.xz - vec2f(256.0, 186.0)))))) + (v950 * 0.3);
  v892 = v892 + ((mix((vec3f(1.7, 1.25, 1.15) * smoothstep(0.44, 0.72, v937)), vec3f(3.3, 2.3, 1.35), smoothstep(0.72, 0.98, v937)) * ((v950 * 1.1) + 1.0)) * ((v924 * v933) * smoothstep(0.0, 0.12, p.extra.z)));
  v894 = v894 * (((dot(v913, vec3f(-0.2, 0.25, -0.95)) * v924) * 0.6) + 1.0);
  let v973 = (dot(v891, vec3f(-0.8197172, 0.3397925, 0.4610909)) * 0.5) + 0.5;
  var v970 = mix(vec3f(0.34, 0.2, 0.36), vec3f(1.5, 0.76, 0.52), (v973 * v973));
  v970 = mix(vec3f(0.24, 0.17, 0.38), vec3f(2.4, 1.36, 0.74), v902);
  let v977 = smoothstep(0.0, 0.1, p.extra.z);
  let v978 = 1.0 - p.extra.z;
  let v982 = (((v977 * v978) * v978) * 5.5) * v905;
  v970 = v970 * v982;
  let v987 = (dot(v891, vec3f(0.62, -0.45, 0.64)) * 0.5) + 0.5;
  let v995 = v894 * (p.extra.z + ((v977 * 0.5) * v978));
  v892 = v892 + (((v995 + vec3f(0.01, 0.009, 0.016)) + (mix(vec3f(0.05, 0.03, 0.13), vec3f(0.12, 0.095, 0.21), (v987 * v987)) * (1.0 - v977))) * 1.8);
  v892 = v892 + v970;
  let v1001 = vec3f(0.03637973, 0.01774621, 0.012866) * v905;
  v892 = v892 + v1001;
  var v1003 = vec3f(0.0);
  let v1004 = max(dot(v891, vec3f(-0.8443419, 0.2480254, 0.4749423)), 0.0) * smoothstep(0.0, 0.03, p.extra.z);
  let v1009 = v1004 > 0.0;
  if (v1009) {
    let v1028 = (wp.xz + (vec2f(-3.404255, 1.914894) * (700.0 - wp.y))) * 0.003846154;
    v1003 = (((((((vec3f(0.6, 0.7, 1.1) * mix(1.0, 0.45, smoothstep(0.5, 0.85, p.extra.z))) * (1.0 - p.sun)) * p.extra.w) + p.sun) * @tint(vec3f(0.22, 0.6, 1.5), ((@fall(0.15, 0.65, v916) * @fall(0.35, 0.7, v891.y)) * v933))) * vec3f(4.6895, 3.1295, 1.992)) * v1004) * (1.0 - (mix(0.22, smoothstep(0.52, 0.68, ws_tex(m, $cloud, ((vec2f(dot(v1028, vec2f(-0.8715755, 0.4902612)), dot(v1028, vec2f(-0.4902612, -0.8715755))) * vec2f(0.42, 0.6)) + vec2f((p.time * 0.006), 0.31)), vec2f(0.0), vec2f(0.0)).x), @fall(150.0, 240.0, v909)) * 0.5));
  }
  let v1043 = v238.xyz;
  let v1044 = v892 * v949.x;
  let v1046 = (v1044 + p.col.rgb) + v1003;
  return v1043 * v1046;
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
  var v738 = vec3f(0.0);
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
  v69 = v69 * @tint(mix(vec3f(1.14, 1.12, 0.84), vec3f(0.84, 0.74, 1.12), smoothstep(0.2, 0.8, v95.w)), 0.75);
  v69 = v69 * ((v104 * 0.405) + 1.0);
  v69 = v69 * (1.0 - (smoothstep(0.56, 0.78, ws_tex(m, $noise, (vec2f(v80, wp.y) * vec2f(0.04347826, 0.01111111)), (vec2f(v85, p.ddx_pos.y) * vec2f(0.04347826, 0.01111111)), (vec2f(v89, p.ddy_pos.y) * vec2f(0.04347826, 0.01111111))).y) * 0.22));
  v69 = v69 * ((v18 * 0.28) + 0.86);
  var v189 = v69;
  let v193 = select(0.0, 1.0, v51) > 0.5;
  if (v193) {
    var v194 = mix(vec3f(0.2673581, 0.1390225, 0.1165758), vec3f(0.4995053, 0.183549, 0.07382777), smoothstep(40.0, 105.0, wp.y));
    v194 = mix(v194, vec3f(0.4995053, 0.1701384, 0.07805659), smoothstep(170.0, 235.0, wp.y));
    v194 = mix(v194, vec3f(0.4205079, 0.2309981, 0.1332085), smoothstep(290.0, 350.0, wp.y));
    let v282 = v194 * vec3f(0.84, 0.62, 0.5);
    v194 = mix(v194, v282, ((smoothstep(0.42, 0.66, @noise(m, wp.xz, 0.008333333, 0.37, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.45) * @fall(2500.0, 8000.0, p.dist)));
    let v289 = v194 * vec3f(1.14, 1.1, 1.02);
    v194 = mix(v194, v289, (@fall(0.3, 0.55, @noise(m, wp.xz, 0.003225806, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.55));
    v194 = v194 * vec3f(0.776, 0.752, 0.776);
    v194 = v194 * (((mix(0.5, v6, @fall(900.0, 3000.0, p.dist)) * 0.16) + (mix(0.5, v26, @fall(90.0, 360.0, p.dist)) * 0.14)) + 0.86);
    v194 = v194 * @tint(vec3f(0.72, 0.62, 0.58), (((smoothstep(0.42, 0.68, @noise(m, wp.xz, 0.02702703, 0.71, p.ddx_pos.xz, p.ddy_pos.xz).y) * 0.6) * @fall(800.0, 2600.0, p.dist)) + ((smoothstep(0.46, 0.64, @noise(m, wp.xz, 0.08, 0.23, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.4) * @fall(280.0, 900.0, p.dist))));
    v194 = v194 * ((mix(0.5, @detail(m, wp.xz, 0.02631579, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y, @fall(700.0, 2400.0, p.dist)) * 0.12) + 0.94);
    let v323 = mix(v194, v69, 0.85);
    v194 = mix(v194, v323, @fall(0.78, 0.97, v28));
    v189 = mix(v69, v194, v39);
    let v331 = (v26 - 0.5) * 0.5;
    let v334 = v331 > 0.07;
    if (v334) {
      let v346 = v39 * ((smoothstep(0.7, 0.95, v28) * 0.7) + 0.3);
      v189 = mix(v189, (vec3f(0.4423229, 0.2195197, 0.1061561) * ((v26 * 0.26) + 0.86)), (smoothstep(0.32, 0.68, (v331 + ((@noise(m, wp.xz, 0.1111111, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.5))) * v346));
    }
  }
  var v352 = 0.0;
  let v353 = v95.z * 255.0;
  let v361 = floor(((floor((v353 + 0.5)) + (floor((v95.w * 4.99)) * 0.1666667)) + 0.01));
  let v362 = v361 < 2.5;
  if (v362) {
    let v363 = v69 * vec3f(0.8, 0.7, 0.7);
    let v364 = dot(v69, vec3f(0.3, 0.5, 0.2));
    let v380 = max(((@fall(0.2, 0.6, (v361 - 2.0)) * smoothstep(7.0, 24.0, v129)) * @fall(55.0, 70.0, wp.y)), (@fall(0.2, 0.6, abs((v361 - 3.0))) * @fall(97.0, 113.0, wp.y)));
    v189 = mix(mix(v363, ((vec3f(0.4, 0.46, 0.92) * v364) * ((v95.w * 0.7) + 0.65)), v380), (mix(vec3f(0.07382777, 0.04614884, 0.04455263), vec3f(0.02775528, 0.03561437, 0.08690125), v380) * ((v26 * 0.3) + 0.8)), v39);
    v352 = v380;
  } else {
    let v387 = v361 > 2.5;
    let v388 = v361 < 3.5;
    let v389 = v387 && v388;
    if (v389) {
      v352 = 1.0;
    } else {
      let v390 = v361 > 3.5;
      if (v390) {
        let v399 = step(0.6, abs(ng.y));
        let v400 = mix(((vec2f((v80 * 0.7), wp.y) * 0.01333333) + (wp.zx * 0.006060606)), ((wp.xz * 0.01538462) + 0.3), v399);
        let v407 = mix(((vec2f((v85 * 0.7), p.ddx_pos.y) * 0.01333333) + (p.ddx_pos.zx * 0.006060606)), (p.ddx_pos.xz * 0.01538462), v399);
        let v414 = mix(((vec2f((v89 * 0.7), p.ddy_pos.y) * 0.01333333) + (p.ddy_pos.zx * 0.006060606)), (p.ddy_pos.xz * 0.01538462), v399);
        let v417 = (@noise(m, v400, 5.5, 0.0, v407, v414).z * 0.09) + 0.02;
        let v444 = abs((fract(((ws_tex(m, $noise, v400, v407, v414).x + ((@noise(m, v400, 5.3, 0.0, v407, v414).y - 0.5) * 0.028)) * 5.0)) - 0.5)) / max(((length(vec2f((ws_tex(m, $noise, (v400 + vec2f(0.005859375, 0.0)), v407, v414).x - ws_tex(m, $noise, (v400 - vec2f(0.005859375, 0.0)), v407, v414).x), (ws_tex(m, $noise, (v400 + vec2f(0.0, 0.005859375)), v407, v414).x - ws_tex(m, $noise, (v400 - vec2f(0.0, 0.005859375)), v407, v414).x))) * 426.6667) / mix(75.0, 65.0, v399)), 0.05);
        let v460 = smoothstep(0.24, 0.46, @noise(m, v400, 2.1, 0.71, v407, v414).y) * smoothstep(0.26, 0.48, ws_tex(m, $noise, (((wp.xz * 0.01886792) + (wp.y * 0.03225806)) + 0.4), ((p.ddx_pos.xz * 0.01886792) + (p.ddx_pos.y * 0.03225806)), ((p.ddy_pos.xz * 0.01886792) + (p.ddy_pos.y * 0.03225806))).x);
        let v462 = @noise(m, wp.xz, 0.1428571, 0.2, p.ddx_pos.xz, p.ddy_pos.xz);
        let v463 = smoothstep(0.3, 0.7, v462.y);
        let v464 = mix(0.7, 0.5, v463);
        let v469 = wp.xz + ((@noise(m, wp.xz, 0.01639344, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).xy - 0.5) * vec2f(5.0, 2.4));
        let v470 = @detail(m, v469, 0.008264463, 0.29, p.ddx_pos.xz, p.ddy_pos.xz);
        let v474 = step(0.6, ng.y);
        let v475 = smoothstep(0.12, 0.4, @noise(m, wp.xz, 0.01754386, 0.43, p.ddx_pos.xz, p.ddy_pos.xz).y) * v474;
        let v477 = @detail(m, v469, 0.0212766, 0.61, p.ddx_pos.xz, p.ddy_pos.xz);
        let v481 = smoothstep(0.18, 0.5, @noise(m, wp.xz, 0.02631579, 0.9, p.ddx_pos.xz, p.ddy_pos.xz).y) * v474;
        let v486 = @detail(m, v469, 0.05882353, 0.33, p.ddx_pos.xz, p.ddy_pos.xz);
        let v493 = max((@fall((v417 * 0.35), v417, v444) * v460), max((max((smoothstep((v464 - 0.15), 0.97, v470.x) * v475), (smoothstep(v464, 0.97, v477.x) * v481)) * mix(0.3, 1.0, v463)), (((smoothstep(0.6, 0.98, v486.x) * v481) * smoothstep(0.55, 0.75, v462.y)) * 0.45)));
        let v494 = wp.xz - vec2f(394.0, 422.0);
        let v496 = atan2(v494.x, v494.y) * 21.0;
        let v497 = vec2f(v496, wp.y);
        let v498 = mix(v497, wp.xz, v474);
        let v504 = (v494.y * v494.y) + (v494.x * v494.x);
        let v507 = vec2f(((((v494.y * p.ddx_pos.x) - (v494.x * p.ddx_pos.z)) / v504) * 21.0), p.ddx_pos.y);
        let v508 = mix(v507, p.ddx_pos.xz, v474);
        let v514 = vec2f(((((v494.y * p.ddy_pos.x) - (v494.x * p.ddy_pos.z)) / v504) * 21.0), p.ddy_pos.y);
        let v515 = mix(v514, p.ddy_pos.xz, v474);
        let v516 = @noise(m, v498, 0.2, 0.31, v508, v515);
        let v518 = (v516.z * 0.5) + 0.75;
        v0 = v493 * v518;
        let v521 = v497 + vec2f(7.1, 3.3);
        let v524 = v507 / vec2f(97.0, 61.0);
        let v525 = v514 / vec2f(97.0, 61.0);
        let v527 = ws_tex(m, $noise, ((v521 / vec2f(97.0, 61.0)) + 0.169), v524, v525).xy - 0.5;
        let v534 = ((v521.y + (v527.x * 10.0)) + (v521.x * 0.06)) * 0.1333333;
        let v535 = floor(v534);
        let v541 = ((@die(dot(vec2f(v535, 7.7), vec2f(127.1, 311.7))) * 0.9) + 0.55) * 13.0;
        let v547 = ((v521.x + (v527.y * 6.0)) / v541) + (@die(dot(vec2f(v535, 3.1), vec2f(127.1, 311.7))) * 9.7);
        let v549 = vec2f(floor(v547), v535);
        let v553 = fract(v547);
        let v560 = fract(v534);
        let v569 = ws_tex(m, $noise, ((v497 / vec2f(97.0, 61.0)) + 0.0598), v524, v525).xy - 0.5;
        let v576 = ((wp.y + (v569.x * 5.0)) + (v496 * 0.06)) * 0.4;
        let v577 = floor(v576);
        let v583 = ((@die(dot(vec2f(v577, 7.7), vec2f(127.1, 311.7))) * 0.9) + 0.55) * 4.6;
        let v589 = ((v496 + (v569.y * 3.0)) / v583) + (@die(dot(vec2f(v577, 3.1), vec2f(127.1, 311.7))) * 9.7);
        let v591 = vec2f(floor(v589), v577);
        let v596 = fract(v589);
        let v603 = fract(v576);
        let v609 = v497 + vec2f(31.7, 11.3);
        let v613 = ws_tex(m, $noise, ((v609 / vec2f(97.0, 61.0)) + 0.0286), v524, v525).xy - 0.5;
        let v620 = ((v609.y + (v613.x * 4.0)) + (v609.x * 0.06)) * 1.25;
        let v621 = floor(v620);
        let v627 = ((@die(dot(vec2f(v621, 7.7), vec2f(127.1, 311.7))) * 0.9) + 0.55) * 2.2;
        let v633 = ((v609.x + (v613.y * 2.4)) / v627) + (@die(dot(vec2f(v621, 3.1), vec2f(127.1, 311.7))) * 9.7);
        let v639 = ((((@die(dot(v549, vec2f(127.1, 311.7))) * 0.22) + (step((v553 + ((@die(dot((v549 + vec2f(13.7, 5.3)), vec2f(127.1, 311.7))) - 0.5) * 0.5)), ((v560 * 0.6) + 0.2)) * 0.13)) + (@die(dot(v591, vec2f(127.1, 311.7))) * 0.35)) + (step((v596 + ((@die(dot((v591 + vec2f(13.7, 5.3)), vec2f(127.1, 311.7))) - 0.5) * 0.7)), ((v603 * 0.7) + 0.15)) * 0.2)) + (@die(dot(vec2f(floor(v633), v621), vec2f(127.1, 311.7))) * 0.1);
        let v647 = mix(v639, (((((v470.y * 0.45) + (v477.y * 0.35)) + (v486.y * 0.2)) * 0.5) + 0.32), v474);
        let v660 = fract(v620);
        let v686 = fract(v633);
        let v699 = mix(((((@fall(0.0, 0.22, v603) * 0.6) + (@fall(0.0, 0.1, v560) * 0.5)) + (@fall(0.0, 0.2, v660) * 0.12)) + (((@fall(0.0, 0.09, (min(v596, (1.0 - v596)) * v583)) * 0.6) + (@fall(0.0, 0.14, (min(v553, (1.0 - v553)) * v541)) * 0.6)) + (@fall(0.0, 0.05, (min(v686, (1.0 - v686)) * v627)) * 0.12))), (max(max(v470.x, (v477.x * 0.85)), (v486.x * 0.7)) * 0.6), v474);
        let v712 = ((mix(vec3f(0.001963416, 0.001433135, 0.009021492), mix(vec3f(0.3488648, 0.3021255, 0.6253447), vec3f(0.2120444, 0.1869885, 0.3992933), v474), (v647 * mix(((v647 * 0.95) + 0.2), ((v647 * 0.6) + 0.4), v474))) * (mix((((smoothstep(0.8, 0.97, v603) * 0.7) + (smoothstep(0.88, 0.98, v560) * 0.5)) + (smoothstep(0.75, 0.95, v660) * 0.12)), 0.0, v474) + 1.0)) * (1.0 - min(v699, 0.85))) * mix(((smoothstep(0.3, 0.7, ws_tex(m, $noise, ((v497 / vec2f(64.0, 41.0)) + 0.37), (v507 / vec2f(64.0, 41.0)), (v514 / vec2f(64.0, 41.0))).y) * 0.8) + 0.36), 1.3, v474);
        let v713 = @noise(m, v498, 0.3030303, 0.17, v508, v515);
        let v731 = v493 * v518;
        v189 = mix((((v712 * ((v713.z * 0.34) + 0.8)) * ((v516.z * 0.2) + 0.9)) * mix(1.0, ((clamp(((@detail(m, wp.xz, 0.1587302, 0.47, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5) * 1.5), -0.35, 0.6) + ((@detail(m, wp.xz, 0.3448276, 0.11, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5) * 0.5)) + 1.0), v474)), vec3f(0.4877652, 0.5479935, 0.7226725), v731);
        let v740 = @fall(v417, 0.6, v444);
        let v761 = max((ws_tex(m, $detail, ((v469 * 0.008264463) + 0.29), ((p.ddx_pos.xz * 0.008264463) * 6.062866), ((p.ddy_pos.xz * 0.008264463) * 6.062866)).x * v475), ((ws_tex(m, $detail, ((v469 * 0.0212766) + 0.61), ((p.ddx_pos.xz * 0.0212766) * 6.062866), ((p.ddy_pos.xz * 0.0212766) * 6.062866)).x * v481) * 0.8));
        v738 = vec3f(0.34, 0.62, 1.5) * ((v731 * 1.4) + (((((v740 * v740) * v460) * 0.6) + ((v761 * v761) * 0.55)) * ((((v647 * 0.9) + 0.35) * ((v713.z * 0.5) + 0.6)) * (1.0 - (min(v699, 0.8) * 0.6)))));
      }
    }
  }
  let v777 = v352 > 0.0;
  if (v777) {
    let v778 = dot(v69, vec3f(0.3, 0.5, 0.2));
    let v780 = mix(v69, vec3f(v778), 0.5);
    let v796 = max(((@fall(0.2, 0.6, (v361 - 2.0)) * smoothstep(7.0, 24.0, v129)) * @fall(55.0, 70.0, wp.y)), (@fall(0.2, 0.6, abs((v361 - 3.0))) * @fall(97.0, 113.0, wp.y)));
    let v802 = mix(mix((v780 * vec3f(0.6, 0.54, 0.52)), ((vec3f(0.38, 0.34, 0.94) * v778) * (v95.w + 0.52)), v796), (mix(vec3f(0.08690125, 0.05459228, 0.05112205), vec3f(0.05112205, 0.04145189, 0.08241421), v796) * ((v26 * 0.35) + 0.75)), v39);
    let v810 = v15 + ((ws_tex(m, $noise, ((v15 / vec2f(53.0, 37.0)) + 0.23), (v20 / vec2f(53.0, 37.0)), (v23 / vec2f(53.0, 37.0))).xy - 0.5) * vec2f(1.6, 0.9));
    let v811 = v810 / vec2f(54.0, 25.0);
    let v813 = v20 / vec2f(54.0, 25.0);
    let v814 = v23 / vec2f(54.0, 25.0);
    let v815 = ws_tex(m, $detail, (v811 + 0.13), v813, v814);
    let v822 = ws_tex(m, $detail, ((v810 / vec2f(17.0, 9.0)) + 0.57), (v20 / vec2f(17.0, 9.0)), (v23 / vec2f(17.0, 9.0)));
    let v841 = 1.0 - v39;
    v189 = mix(v189, (v802 * mix(1.0, ((((((v815.y - 0.5) * 0.55) + ((v822.y - 0.5) * 0.3)) + 1.04) * (1.0 - max((smoothstep(0.6, 0.95, v815.x) * 0.6), (smoothstep(0.72, 0.97, v822.x) * 0.34)))) + (max((ws_tex(m, $detail, (v811 + vec2f(0.13, 0.126)), v813, v814).x - v815.x), 0.0) * 0.5)), ((mix(1.0, 0.42, v796) * v841) * @fall(0.0, 0.3, p.extra.z)))), v352);
  }
  if (v193) {
    let v848 = ng.y > 0.55;
    if (v848) {
      let v852 = smoothstep(0.35, 0.6, @noise(m, wp.xz, 0.05882353, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).x);
      var v857 = vec4f(0.0);
      let v858 = p.dist < 170.0;
      if (v858) {
        let v862 = @detail(m, wp.xz, 0.04761905, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v866 = abs(v862);
        let v874 = abs((ws_tex(m, $detail, (((wp.xz * 0.04761905) + 0.63) + vec2f(-0.003486302, 0.001961045)), (p.ddx_pos.xz * 0.04761905), (p.ddy_pos.xz * 0.04761905)).z - 0.5));
        v857 = (vec4f(smoothstep(0.06, 0.12, v862), smoothstep(0.06, 0.12, (v862 * -1.0)), max((v866 - v874), 0.0), max((v874 - v866), 0.0)) * ((v852 * 0.85) + 0.15)) * @fall(50.0, 170.0, p.dist);
      }
      let v884 = v28 > 0.8;
      let v885 = p.dist < 420.0;
      let v886 = v884 && v885;
      let v887 = v361 < 3.5;
      let v888 = v886 && v887;
      if (v888) {
        let v891 = @detail(m, wp.xz, 0.125, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v895 = abs(v891);
        let v902 = abs((ws_tex(m, $detail, ((wp.xz * 0.125) + vec2f(-0.004357878, 0.002451306)), (p.ddx_pos.xz * 0.125), (p.ddy_pos.xz * 0.125)).z - 0.5));
        let v911 = (vec4f(smoothstep(0.06, 0.12, v891), smoothstep(0.06, 0.12, (v891 * -1.0)), max((v895 - v902), 0.0), max((v902 - v895), 0.0)) * ((v852 * 0.75) + 0.25)) + v857;
        let v913 = @detail(m, wp.xz, 0.1960784, 0.27, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v917 = abs(v913);
        let v925 = abs((ws_tex(m, $detail, (((wp.xz * 0.1960784) + 0.27) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.1960784), (p.ddy_pos.xz * 0.1960784)).z - 0.5));
        var v889 = v911 + (vec4f(smoothstep(0.06, 0.12, v913), smoothstep(0.06, 0.12, (v913 * -1.0)), max((v917 - v925), 0.0), max((v925 - v917), 0.0)) * v852);
        let v933 = @fall(14.0, 60.0, p.dist) * smoothstep(6.0, 11.0, p.dist);
        let v936 = v933 > 0.001;
        if (v936) {
          let v938 = @detail(m, wp.xz, 0.3703704, 0.41, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
          let v942 = abs(v938);
          let v950 = abs((ws_tex(m, $detail, (((wp.xz * 0.3703704) + 0.41) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.3703704), (p.ddy_pos.xz * 0.3703704)).z - 0.5));
          v889 = v889 + (vec4f(smoothstep(0.06, 0.12, v938), smoothstep(0.06, 0.12, (v938 * -1.0)), max((v942 - v950), 0.0), max((v950 - v942), 0.0)) * v933);
        }
        let v959 = v39 * smoothstep(0.8, 0.93, v28);
        v889 = v889 * (((v959 * smoothstep(0.55, 0.8, ng.y)) * 1.6) * @fall(252.0, 420.0, p.dist));
        let v966 = dot(v189, vec3f(0.3, 0.5, 0.2));
        let v970 = clamp(v889.x, 0.0, 1.0);
        v189 = mix(v189, ((vec3f(v966) * vec3f(1.12, 1.04, 0.96)) + 0.03), (v970 * 0.7));
        let v973 = clamp(v889.y, 0.0, 1.0);
        v189 = v189 * (1.0 - (v973 * 0.25));
        let v977 = clamp(v889.z, 0.0, 0.5);
        let v980 = clamp(v889.w, 0.0, 0.5);
        v189 = v189 * ((1.0 + (v977 * 0.9)) - (v980 * 0.9));
      }
      let v984 = p.dist < 11.0;
      let v985 = v28 > 0.6;
      let v986 = v984 && v985;
      let v987 = v986 && v887;
      if (v987) {
        let v990 = @fall(6.0, 11.0, p.dist) * v39;
        let v988 = v990 * smoothstep(0.55, 0.8, ng.y);
        let v993 = v852 * smoothstep(0.8, 0.93, v28);
        v189 = v189 * ((((dot(@noise(m, wp.xz, 1.052632, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).yz, vec2f(0.4, 0.6)) - dot(@noise(m, (wp.xz + vec2f(-0.01394521, 0.00784418)), 1.052632, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).yz, vec2f(0.4, 0.6))) * ((v993 * 1.1) + 0.45)) * v988) + 1.0);
        let v1008 = v993 > 0.02;
        if (v1008) {
          let v1009 = @stone(m, wp.xz, vec2f(-0.8715755, 0.4902612), 0.12, 0.8775826, 0.4794255, 71.0, (v993 * 0.6));
          v189 = v189 * (((v1009.d * v988) * -0.42) + 1.0);
          let v1018 = v189 * mix(vec3f(0.72, 0.68, 0.74), vec3f(1.26, 1.24, 1.2), v1009.b);
          v189 = mix(v189, (v1018 * ((dot(v1009.c, vec2f(-0.8715755, 0.4902612)) * 0.9) + 1.0)), (v1009.a * v988));
        }
      }
    }
  }
  let v1034 = v39 * 0.85;
  let v1038 = normalize(mix(ng, v9.xyz, v1034));
  var v1039 = vec3f(0.0);
  let v1043 = (v1038.y * 0.5) + 0.5;
  var v1041 = mix(vec3f(0.7, 0.31, 0.23), vec3f(0.62, 0.41, 0.54), ((v1043 * v1043) * ((v1043 * -2.0) + 3.0)));
  var v1049 = 0.0;
  var v1052 = vec3f(1.0);
  let v1054 = normalize(v9.xyz);
  let v1058 = smoothstep(45.0, 170.0, length((wp - eye))) * 0.4;
  let v1060 = normalize(mix(v1038, v1054, v1058));
  let v1053 = dot(v1060, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v1071 = @fall(0.5, 0.85, v1038.y);
  v1039 = ((vec3f(5.3, 3.1, 1.28) * v9.w) * mix(clamp((max(dot(v1038, vec3f(-0.9800037, 0.1960007, -0.03430013)), 0.0) / max(dot(v1054, vec3f(-0.9800037, 0.1960007, -0.03430013)), 0.12)), 0.0, 2.0), 1.0, v1058)) * v1071;
  v1049 = smoothstep(-0.15, 0.8, v1053);
  v1041 = v1041 * @tint(vec3f(0.48, 0.56, 0.78), (v1071 * @fall(-0.35, 0.25, v1053)));
  let v1080 = @fall(80.0, 150.0, wp.y);
  v1052 = @tint(vec3f(0.22, 0.62, 1.6), ((v1071 * @fall(-0.2, 0.45, v1053)) * v1080));
  v1041 = v1041 * v1052;
  let v1087 = normalize(mix(v1038, v1054, (v1058 * 0.6)));
  let v1084 = max(dot(v1087, vec3f(0.9, 0.12, 0.42)), (dot(v1087, vec3f(0.42, -0.1, 0.9)) * @fall(40.0, 60.0, length((wp.xz - vec2f(256.0, 186.0)))))) + (v104 * 0.3);
  v1039 = v1039 + ((mix((vec3f(1.7, 1.25, 1.15) * smoothstep(0.44, 0.72, v1084)), vec3f(3.3, 2.3, 1.35), smoothstep(0.72, 0.98, v1084)) * ((v104 * 1.1) + 1.0)) * ((v1071 * v1080) * smoothstep(0.0, 0.12, p.extra.z)));
  v1041 = v1041 * (((dot(v1060, vec3f(-0.2, 0.25, -0.95)) * v1071) * 0.6) + 1.0);
  let v1117 = (dot(v1038, vec3f(-0.8197172, 0.3397925, 0.4610909)) * 0.5) + 0.5;
  var v1114 = mix(vec3f(0.34, 0.2, 0.36), vec3f(1.5, 0.76, 0.52), (v1117 * v1117));
  v1114 = mix(vec3f(0.24, 0.17, 0.38), vec3f(2.4, 1.36, 0.74), v1049);
  let v1121 = smoothstep(0.0, 0.1, p.extra.z);
  let v1122 = 1.0 - p.extra.z;
  let v1126 = (((v1121 * v1122) * v1122) * 5.5) * v1052;
  v1114 = v1114 * v1126;
  let v1131 = (dot(v1038, vec3f(0.62, -0.45, 0.64)) * 0.5) + 0.5;
  let v1132 = v1131 * v1131;
  let v1134 = 1.0 - v1121;
  var v1128 = mix(vec3f(0.05, 0.03, 0.13), vec3f(0.12, 0.095, 0.21), v1132) * v1134;
  let v1138 = abs((wp.x - 323.0));
  let v1139 = v1138 < 34.0;
  let v1140 = wp.z > 465.0;
  let v1141 = v1139 && v1140;
  let v1142 = v353 > 2.0;
  let v1143 = v1141 && v1142;
  let v1144 = v353 < 3.0;
  let v1145 = v1143 && v1144;
  let v1146 = select(v353, 3.0, v1145);
  let v1158 = max(((@fall(0.2, 0.6, (v1146 - 2.0)) * smoothstep(7.0, 24.0, v129)) * @fall(55.0, 70.0, wp.y)), (@fall(0.2, 0.6, abs((v1146 - 3.0))) * @fall(97.0, 113.0, wp.y)));
  v1128 = v1128 + ((mix(vec3f(0.045, 0.06, 0.14), vec3f(0.24, 0.31, 0.6), v1132) * v1158) * v1134);
  v1128 = v1128 + ((mix(vec3f(0.07, 0.075, 0.15), vec3f(0.42, 0.44, 0.78), v1131) * ((v1158 * max(@fall(2.4, 2.6, v353), (smoothstep(460.0, 470.0, wp.z) * @fall(34.0, 37.0, v1138)))) * smoothstep(12.0, 30.0, v1138))) * v1134);
  v1128 = v1128 + ((((mix(vec3f(0.8, 0.44, 0.52), vec3f(1.25, 0.72, 0.8), v1131) * ((v95.w * 0.7) + 0.65)) / max(v95.x, 0.16)) * ((smoothstep(2.6, 2.85, v353) * @fall(3.1, 3.35, v353)) * smoothstep(1.08, 1.25, length(((wp - vec3f(322.0, 28.0, 454.0)) / vec3f(32.0, 13.0, 25.0)))))) * v1134);
  let v1194 = v1041 * (p.extra.z + ((v1121 * 0.5) * v1122));
  let v1196 = (v1194 + vec3f(0.01, 0.009, 0.016)) + v1128;
  v1039 = v1039 + (v1196 * 1.8);
  v1039 = v1039 + v1114;
  let v1200 = vec3f(0.03637973, 0.01774621, 0.012866) * v1052;
  v1039 = v1039 + v1200;
  var v1202 = vec3f(0.0);
  let v1203 = max(dot(v1038, vec3f(-0.8443419, 0.2480254, 0.4749423)), 0.0) * smoothstep(0.0, 0.03, p.extra.z);
  let v1208 = v1203 > 0.0;
  if (v1208) {
    v1202 = ((((vec3f(0.6, 0.7, 1.1) * (1.0 - p.sun)) * p.extra.w) + p.sun) * vec3f(4.6895, 3.1295, 1.992)) * v1203;
  }
  let v1215 = v189.xyz;
  let v1216 = v0 * 0.6;
  let v1219 = v1039 * v95.x;
  let v1221 = (v1219 + p.col.rgb) + v1202;
  let v1223 = vec3f(0.3111805, 0.4368128, 0.7969165) * v0;
  let v1225 = (v1223 * 0.05) + v738;
  return ((v1215 * (1.0 - v1216)) * v1221) + v1225;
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
  v69 = v69 * @tint(mix(vec3f(1.14, 1.12, 0.84), vec3f(0.84, 0.74, 1.12), smoothstep(0.2, 0.8, v94.w)), 0.75);
  v69 = v69 * ((v103 * 0.405) + 1.0);
  v69 = v69 * (1.0 - (smoothstep(0.56, 0.78, ws_tex(m, $noise, (vec2f(v80, wp.y) * vec2f(0.04347826, 0.01111111)), (vec2f(v85, p.ddx_pos.y) * vec2f(0.04347826, 0.01111111)), (vec2f(v89, p.ddy_pos.y) * vec2f(0.04347826, 0.01111111))).y) * 0.22));
  v69 = v69 * ((v18 * 0.28) + 0.86);
  let v191 = smoothstep(0.05, 0.3, p.extra.z);
  let v195 = @fall(0.8, 0.97, v39);
  let v187 = (((smoothstep(0.0, 0.18, v28) * @fall(0.6, 0.76, v28)) * v191) * @fall(60.0, 150.0, p.dist)) * v195;
  let v197 = v187 > 0.004;
  if (v197) {
    let v198 = (p.dist * 0.0014) + 0.012;
    let v201 = ws_tex(m, $detail, (vec2f((v8 * 0.1639344), (wp.y * 0.212766)) + 0.61), vec2f((v19 * 0.1639344), (p.ddx_pos.y * 0.212766)), vec2f((v22 * 0.1639344), (p.ddy_pos.y * 0.212766)));
    let v213 = wp.y + ((ws_tex(m, $noise, vec2f((v8 * 0.01030928), (wp.y * 0.007633588)), vec2f((v19 * 0.01030928), (p.ddx_pos.y * 0.007633588)), vec2f((v22 * 0.01030928), (p.ddy_pos.y * 0.007633588))).y - 0.5) * 0.9);
    let v232 = floor((v213 * 0.2604167)) * 12.9898;
    let v238 = v201.y - 0.5;
    let v230 = floor((((v8 * 0.08695652) + (@die(((v232 + 391.165) + 1169.289)) * 6.0)) + (v238 * 0.06)));
    let v243 = v230 * 78.233;
    let v242 = @die(((v232 + v243) + 1207.008));
    let v248 = v242 < 0.68;
    let v250 = v242 < 0.3;
    let v247 = select(select(1.28, 0.96, v248), 0.48, v250);
    let v252 = ((v213 / v247) + (sin(((v213 * 2.7) + v230)) * 0.13)) + (v238 * 0.07);
    let v261 = floor(v252);
    let v263 = fract(v252);
    let v269 = v261 * 12.9898;
    let v265 = (((v8 / ((v247 * 1.5) + 0.9)) + (@die(((v269 + v243) + 792.099)) * 9.0)) + (((v263 - 0.5) * (@die(((v269 + 234.699) + 829.818)) - 0.5)) * 0.5)) + (v238 * 0.03);
    let v285 = floor(v265);
    let v287 = fract(v265);
    let v291 = v261 * 78.233;
    let v292 = (v285 * 12.9898) + v291;
    let v295 = (@die((v292 + 905.256)) * 0.4) + 0.3;
    let v300 = step(0.4, @die((v292 + 867.537)));
    let v302 = @die((((((v285 * 2.0) + (step(v295, v287) * v300)) * 12.9898) + v291) + 942.975));
    let v311 = 0.5 + (v302 * 0.36);
    let v314 = smoothstep((v311 - v198), (v311 + v198), v263);
    let v322 = ((smoothstep(0.3, 0.52, ws_tex(m, $noise, (vec2f((v8 * 0.03703704), (wp.y * 0.03225806)) + 0.4), vec2f((v19 * 0.03703704), (p.ddx_pos.y * 0.03225806)), vec2f((v22 * 0.03703704), (p.ddy_pos.y * 0.03225806))).y) * 0.45) + 0.55) * v187;
    let v339 = v302 - 0.5;
    var v338 = vec3f(((v339 * 0.42) + 1.0));
    v338 = v338 * ((v238 * 0.24) + 1.0);
    v338 = v338 * mix(vec3f(0.9, 0.87, 0.92), vec3f(1.24, 1.26, 1.2), v314);
    v338 = v338 * @tint(vec3f(0.42, 0.32, 0.42), (@fall(0.0, ((v302 * 0.16) + 0.09), v263) * 0.85));
    v338 = v338 * @tint(vec3f(0.48, 0.36, 0.44), ((@fall((v198 * 0.6), ((v198 * 1.6) + 0.02), (min(min(v287, (1.0 - v287)), mix(1.0, abs((v287 - v295)), v300)) * 1.7)) * ((v314 * -0.5) + 1.0)) * 0.85));
    v338 = v338 * (((((fract((((v263 * (v247 * 3.2)) + (v302 * 0.8)) + (v201.y * 0.3))) - 0.5) * 0.3) * step(0.9, v247)) * @fall(20.0, 45.0, p.dist)) + 1.0);
    v338 = v338 * @tint(vec3f(0.72, 0.62, 0.68), ((v201.x * @fall(9.0, 26.0, p.dist)) * 0.6));
    let v389 = @tint(v338, v322);
    v69 = v69 * v389;
    v2 = vec2f(((v339 * 0.7) + (v238 * 0.3)), (mix(-0.34, 0.42, v314) + ((v201.z - 0.5) * 0.3))) * v322;
  }
  var v400 = v69;
  var v403 = 0.0;
  let v404 = select(0.0, 1.0, v51) > 0.5;
  if (v404) {
    var v405 = mix(vec3f(0.2673581, 0.1390225, 0.1165758), vec3f(0.4995053, 0.183549, 0.07382777), smoothstep(40.0, 105.0, wp.y));
    v405 = mix(v405, vec3f(0.4995053, 0.1701384, 0.07805659), smoothstep(170.0, 235.0, wp.y));
    v405 = mix(v405, vec3f(0.4205079, 0.2309981, 0.1332085), smoothstep(290.0, 350.0, wp.y));
    let v493 = v405 * vec3f(0.84, 0.62, 0.5);
    v405 = mix(v405, v493, ((smoothstep(0.42, 0.66, @noise(m, wp.xz, 0.008333333, 0.37, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.45) * @fall(2500.0, 8000.0, p.dist)));
    let v500 = v405 * vec3f(1.14, 1.1, 1.02);
    v405 = mix(v405, v500, (@fall(0.3, 0.55, @noise(m, wp.xz, 0.003225806, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.55));
    v405 = v405 * vec3f(0.776, 0.752, 0.776);
    v405 = v405 * (((mix(0.5, v6, @fall(900.0, 3000.0, p.dist)) * 0.16) + (mix(0.5, v26, @fall(90.0, 360.0, p.dist)) * 0.14)) + 0.86);
    v405 = v405 * @tint(vec3f(0.72, 0.62, 0.58), (((smoothstep(0.42, 0.68, @noise(m, wp.xz, 0.02702703, 0.71, p.ddx_pos.xz, p.ddy_pos.xz).y) * 0.6) * @fall(800.0, 2600.0, p.dist)) + ((smoothstep(0.46, 0.64, @noise(m, wp.xz, 0.08, 0.23, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.4) * @fall(280.0, 900.0, p.dist))));
    v405 = v405 * ((mix(0.5, @detail(m, wp.xz, 0.02631579, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y, @fall(700.0, 2400.0, p.dist)) * 0.12) + 0.94);
    let v534 = mix(v405, v69, 0.85);
    v405 = mix(v405, v534, @fall(0.78, 0.97, v28));
    v400 = mix(v69, v405, v39);
    let v542 = (v26 - 0.5) * 0.5;
    let v545 = v542 > 0.07;
    if (v545) {
      let v557 = v39 * ((smoothstep(0.7, 0.95, v28) * 0.7) + 0.3);
      v400 = mix(v400, (vec3f(0.4423229, 0.2195197, 0.1061561) * ((v26 * 0.26) + 0.86)), (smoothstep(0.32, 0.68, (v542 + ((@noise(m, wp.xz, 0.1111111, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.5))) * v557));
    }
    let v560 = wp.y < 10.8;
    if (v560) {
      let v568 = @fall(8.5, 10.8, wp.y) * v39;
      v400 = mix(v400, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v26 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), v568);
    }
    let v570 = mix(v28, ng.y, 0.65);
    let v575 = smoothstep(0.36, 0.5, v570) * @fall(0.84, 0.93, v570);
    let v581 = ((smoothstep(0.36, 0.5, v28) * @fall(0.85, 0.94, v28)) * smoothstep(0.55, 0.7, ng.y)) * 0.9;
    let v583 = smoothstep(0.02, 0.2, v39);
    let v572 = (max(v575, v581) * v583) * v191;
    v403 = v572;
    let v586 = v572 > 0.01;
    if (v586) {
      let v594 = @fall(18.0, 60.0, p.dist);
      let v596 = ws_tex(m, $noise, vec2f(((atan2(v9.z, v9.x) * 0.9) + (v8 * 0.0212766)), (wp.y * 0.005882353)), vec2f((v19 * 0.0212766), (p.ddx_pos.y * 0.005882353)), vec2f((v22 * 0.0212766), (p.ddy_pos.y * 0.005882353))).y;
      let v610 = smoothstep(0.52, 0.66, v596);
      let v618 = @detail(m, v14, 0.2702703, 0.53, v21, v24);
      var v620 = vec3f((((((@detail(m, (v14 + ((@noise(m, v14, 0.3703704, 0.0, v21, v24).xy - 0.5) * 0.38)), 0.05882353, 0.29, v21, v24).y - 0.5) * mix(0.55, 0.16, v594)) * @fall(120.0, 420.0, p.dist)) * (1.0 - (v610 * 0.7))) + 1.0));
      let v630 = v618.y - 0.5;
      v620 = v620 * (((v630 * 0.42) * v594) + 1.0);
      v620 = v620 * @tint(vec3f(0.72, 0.62, 0.7), ((v618.x * v594) * 0.4));
      var v639 = (vec2f(v630, (sin((v618.y * 19.0)) * 0.5)) * 0.4) * v594;
      let v646 = v594 > 0.01;
      if (v646) {
        let v647 = p.dist < 9.0;
        if (v647) {
          let v648 = @stone(m, v14, select(vec2f(dot(select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), v12), vec3f(-0.8443419, 0.2480254, 0.4749423)), 0.2480254), vec2f(-0.8443419, 0.4749423), v16), 0.17, 0.1699671, 0.9854497, 71.0, 0.5);
          let v654 = @fall(4.5, 9.0, p.dist);
          let v653 = v648.a * v654;
          v620 = v620 * (((v648.d * v654) * -0.55) + 1.0);
          v620 = mix(v620, mix(vec3f(0.7, 0.63, 0.7), vec3f(1.32, 1.28, 1.2), v648.b), v653);
          v639 = mix(v639, v648.c, v653);
        }
        let v664 = select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), v12);
        let v663 = @stone(m, v14, select(vec2f(dot(v664, vec3f(-0.8443419, 0.2480254, 0.4749423)), 0.2480254), vec2f(-0.8443419, 0.4749423), v16), 0.4, 0.7648422, 0.6442177, 31.0, 0.44);
        let v669 = @fall(12.0, 30.0, p.dist);
        let v668 = v663.a * v669;
        v620 = v620 * (((v663.d * v669) * -0.55) + 1.0);
        v620 = mix(v620, mix(vec3f(0.7, 0.63, 0.7), vec3f(1.32, 1.28, 1.2), v663.b), v668);
        v639 = mix(v639, v663.c, v668);
        let v679 = v664 * v639.x;
        let v680 = vec3f(0.0, v639.y, 0.0);
        let v682 = vec3f(v639.x, 0.0, v639.y);
        let v678 = select((v679 + v680), v682, v16);
        let v687 = normalize((vec3f(v9.z, 0.0, (v9.x * -1.0)) + vec3f(0.0001, 0.0, 0.0)));
        v2 = v2 + (vec2f(dot(v678, v687), dot(v678, cross(v9.xyz, v687))) * v572);
      }
      v620 = v620 * @tint(vec3f(0.74, 0.66, 0.74), v610);
      v620 = v620 * @tint(vec3f(1.22, 1.14, 1.04), @fall(0.3, 0.42, v596));
      let v700 = v400 * 1.08;
      let v706 = mix((ws_tex(m, $strata, vec2f(0.5, ((v53 + 16.0) * 0.001953125)), vec2f(0.03125, 0.0), vec2f(0.0, 0.03125)).xyz * 1.12), v700, max(0.55, (clamp((v581 - v575), 0.0, 1.0) * 0.85))) * v620;
      v400 = mix(v400, v706, (v572 * 0.92));
    }
  }
  if (v404) {
    let v710 = ng.y > 0.55;
    if (v710) {
      let v714 = smoothstep(0.35, 0.6, @noise(m, wp.xz, 0.05882353, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).x);
      var v719 = vec4f(0.0);
      let v720 = p.dist < 170.0;
      if (v720) {
        let v717 = @fall(50.0, 170.0, p.dist);
        let v721 = @detail(m, wp.xz, 0.1428571, 0.13, p.ddx_pos.xz, p.ddy_pos.xz);
        let v733 = ((((((v721.y - 0.5) * 0.1) + ((@detail(m, wp.xz, 0.04347826, 0.57, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.1)) - (v721.x * 0.035)) * 2.4) * v717) * v39;
        v400 = v400 * ((v733 * smoothstep(0.55, 0.8, ng.y)) + 1.0);
        let v739 = @detail(m, wp.xz, 0.04761905, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v743 = abs(v739);
        let v751 = abs((ws_tex(m, $detail, (((wp.xz * 0.04761905) + 0.63) + vec2f(-0.003486302, 0.001961045)), (p.ddx_pos.xz * 0.04761905), (p.ddy_pos.xz * 0.04761905)).z - 0.5));
        v719 = (vec4f(smoothstep(0.06, 0.12, v739), smoothstep(0.06, 0.12, (v739 * -1.0)), max((v743 - v751), 0.0), max((v751 - v743), 0.0)) * ((v714 * 0.85) + 0.15)) * v717;
      }
      let v761 = v28 > 0.8;
      let v762 = p.dist < 420.0;
      let v763 = v761 && v762;
      if (v763) {
        let v766 = @detail(m, wp.xz, 0.125, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v770 = abs(v766);
        let v777 = abs((ws_tex(m, $detail, ((wp.xz * 0.125) + vec2f(-0.004357878, 0.002451306)), (p.ddx_pos.xz * 0.125), (p.ddy_pos.xz * 0.125)).z - 0.5));
        let v786 = (vec4f(smoothstep(0.06, 0.12, v766), smoothstep(0.06, 0.12, (v766 * -1.0)), max((v770 - v777), 0.0), max((v777 - v770), 0.0)) * ((v714 * 0.75) + 0.25)) + v719;
        let v788 = @detail(m, wp.xz, 0.1960784, 0.27, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v792 = abs(v788);
        let v800 = abs((ws_tex(m, $detail, (((wp.xz * 0.1960784) + 0.27) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.1960784), (p.ddy_pos.xz * 0.1960784)).z - 0.5));
        var v764 = v786 + (vec4f(smoothstep(0.06, 0.12, v788), smoothstep(0.06, 0.12, (v788 * -1.0)), max((v792 - v800), 0.0), max((v800 - v792), 0.0)) * v714);
        let v808 = @fall(14.0, 60.0, p.dist) * smoothstep(6.0, 11.0, p.dist);
        let v811 = v808 > 0.001;
        if (v811) {
          let v813 = @detail(m, wp.xz, 0.3703704, 0.41, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
          let v817 = abs(v813);
          let v825 = abs((ws_tex(m, $detail, (((wp.xz * 0.3703704) + 0.41) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.3703704), (p.ddy_pos.xz * 0.3703704)).z - 0.5));
          v764 = v764 + (vec4f(smoothstep(0.06, 0.12, v813), smoothstep(0.06, 0.12, (v813 * -1.0)), max((v817 - v825), 0.0), max((v825 - v817), 0.0)) * v808);
        }
        let v833 = v403 * 0.85;
        let v835 = (1.0 - v833) * v39;
        v764 = v764 * ((((v835 * smoothstep(0.8, 0.93, v28)) * smoothstep(0.55, 0.8, ng.y)) * 1.6) * @fall(252.0, 420.0, p.dist));
        let v844 = dot(v400, vec3f(0.3, 0.5, 0.2));
        let v848 = clamp(v764.x, 0.0, 1.0);
        v400 = mix(v400, ((vec3f(v844) * vec3f(1.12, 1.04, 0.96)) + 0.03), (v848 * 0.7));
        let v851 = clamp(v764.y, 0.0, 1.0);
        v400 = v400 * (1.0 - (v851 * 0.25));
        let v855 = clamp(v764.z, 0.0, 0.5);
        let v858 = clamp(v764.w, 0.0, 0.5);
        v400 = v400 * ((1.0 + (v855 * 0.9)) - (v858 * 0.9));
      }
      let v862 = p.dist < 11.0;
      let v863 = v28 > 0.6;
      let v864 = v862 && v863;
      if (v864) {
        let v867 = @fall(6.0, 11.0, p.dist) * v39;
        let v865 = v867 * smoothstep(0.55, 0.8, ng.y);
        let v873 = 1.0 - v403;
        let v870 = (v714 * smoothstep(0.8, 0.93, v28)) * v873;
        v400 = v400 * ((((dot(@noise(m, wp.xz, 1.052632, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).yz, vec2f(0.4, 0.6)) - dot(@noise(m, (wp.xz + vec2f(-0.01394521, 0.00784418)), 1.052632, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).yz, vec2f(0.4, 0.6))) * ((v870 * 1.1) + 0.45)) * v865) + 1.0);
        let v887 = v870 > 0.02;
        if (v887) {
          let v888 = @stone(m, wp.xz, vec2f(-0.8715755, 0.4902612), 0.12, 0.8775826, 0.4794255, 71.0, (v870 * 0.6));
          v400 = v400 * (((v888.d * v865) * -0.42) + 1.0);
          let v897 = v400 * mix(vec3f(0.72, 0.68, 0.74), vec3f(1.26, 1.24, 1.2), v888.b);
          v400 = mix(v400, (v897 * ((dot(v888.c, vec2f(-0.8715755, 0.4902612)) * 0.9) + 1.0)), (v888.a * v865));
        }
      }
    }
  }
  let v914 = wp.y < 10.8;
  if (v914) {
    let v922 = 1.0 - v39;
    v400 = mix(v400, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v26 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), (@fall(8.5, 10.8, wp.y) * v922));
  }
  let v927 = v39 * 0.85;
  var v926 = normalize(mix(ng, v9.xyz, v927));
  let v930 = abs(v2.x);
  let v931 = abs(v2.y);
  let v933 = (v930 + v931) > 0.002;
  if (v933) {
    let v934 = v926.x * -1.0;
    let v935 = vec3f(v926.z, 0.0, v934);
    let v937 = normalize((v935 + vec3f(0.0001, 0.0, 0.0)));
    let v938 = v937 * v2.x;
    let v939 = v926 + v938;
    let v940 = cross(v926, v937);
    let v941 = v940 * v2.y;
    v926 = normalize((v939 + v941));
  }
  let v945 = v926;
  var v946 = vec3f(0.0);
  let v950 = (v945.y * 0.5) + 0.5;
  var v948 = mix(vec3f(0.7, 0.31, 0.23), vec3f(0.62, 0.41, 0.54), ((v950 * v950) * ((v950 * -2.0) + 3.0)));
  var v956 = 0.0;
  var v959 = vec3f(1.0);
  let v961 = normalize(v9.xyz);
  let v963 = length((wp - eye));
  let v965 = smoothstep(45.0, 170.0, v963) * 0.4;
  let v967 = normalize(mix(v945, v961, v965));
  let v960 = dot(v967, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v970 = dot(v945, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v978 = @fall(0.5, 0.85, v945.y);
  v946 = ((vec3f(5.3, 3.1, 1.28) * v9.w) * mix(clamp((max(v970, 0.0) / max(dot(v961, vec3f(-0.9800037, 0.1960007, -0.03430013)), 0.12)), 0.0, 2.0), 1.0, v965)) * v978;
  v956 = smoothstep(-0.15, 0.8, v960);
  v948 = v948 * @tint(vec3f(0.48, 0.56, 0.78), (v978 * @fall(-0.35, 0.25, v960)));
  let v987 = @fall(80.0, 150.0, wp.y);
  v959 = @tint(vec3f(0.22, 0.62, 1.6), ((v978 * @fall(-0.2, 0.45, v960)) * v987));
  v948 = v948 * v959;
  let v994 = normalize(mix(v945, v961, (v965 * 0.6)));
  let v991 = max(dot(v994, vec3f(0.9, 0.12, 0.42)), (dot(v994, vec3f(0.42, -0.1, 0.9)) * @fall(40.0, 60.0, length((wp.xz - vec2f(256.0, 186.0)))))) + (v103 * 0.3);
  v946 = v946 + ((mix((vec3f(1.7, 1.25, 1.15) * smoothstep(0.44, 0.72, v991)), vec3f(3.3, 2.3, 1.35), smoothstep(0.72, 0.98, v991)) * ((v103 * 1.1) + 1.0)) * ((v978 * v987) * smoothstep(0.0, 0.12, p.extra.z)));
  v948 = v948 * (((dot(v967, vec3f(-0.2, 0.25, -0.95)) * v978) * 0.6) + 1.0);
  let v1024 = (dot(v945, vec3f(-0.8197172, 0.3397925, 0.4610909)) * 0.5) + 0.5;
  var v1021 = mix(vec3f(0.34, 0.2, 0.36), vec3f(1.5, 0.76, 0.52), (v1024 * v1024));
  v1021 = mix(vec3f(0.24, 0.17, 0.38), vec3f(2.4, 1.36, 0.74), v956);
  let v1028 = smoothstep(0.0, 0.1, p.extra.z);
  let v1029 = 1.0 - p.extra.z;
  let v1033 = (((v1028 * v1029) * v1029) * 5.5) * v959;
  v1021 = v1021 * v1033;
  let v1038 = (dot(v945, vec3f(0.62, -0.45, 0.64)) * 0.5) + 0.5;
  let v1046 = v948 * (p.extra.z + ((v1028 * 0.5) * v1029));
  v946 = v946 + (((v1046 + vec3f(0.01, 0.009, 0.016)) + (mix(vec3f(0.05, 0.03, 0.13), vec3f(0.12, 0.095, 0.21), (v1038 * v1038)) * (1.0 - v1028))) * 1.8);
  v946 = v946 + v1021;
  let v1052 = vec3f(0.03637973, 0.01774621, 0.012866) * v959;
  v946 = v946 + v1052;
  var v1054 = vec3f(0.0);
  let v1055 = max(dot(v945, vec3f(-0.8443419, 0.2480254, 0.4749423)), 0.0) * smoothstep(0.0, 0.03, p.extra.z);
  let v1060 = v1055 > 0.0;
  if (v1060) {
    let v1079 = (wp.xz + (vec2f(-3.404255, 1.914894) * (700.0 - wp.y))) * 0.003846154;
    v1054 = (((((((vec3f(0.6, 0.7, 1.1) * mix(1.0, 0.45, smoothstep(0.5, 0.85, p.extra.z))) * (1.0 - p.sun)) * p.extra.w) + p.sun) * @tint(vec3f(0.22, 0.6, 1.5), ((@fall(0.15, 0.65, v970) * @fall(0.35, 0.7, v945.y)) * v987))) * vec3f(4.6895, 3.1295, 1.992)) * v1055) * (1.0 - (mix(0.22, smoothstep(0.52, 0.68, ws_tex(m, $cloud, ((vec2f(dot(v1079, vec2f(-0.8715755, 0.4902612)), dot(v1079, vec2f(-0.4902612, -0.8715755))) * vec2f(0.42, 0.6)) + vec2f((p.time * 0.006), 0.31)), vec2f(0.0), vec2f(0.0)).x), @fall(150.0, 240.0, v963)) * 0.5));
  }
  let v1094 = v400.xyz;
  let v1095 = v946 * v94.x;
  let v1097 = (v1095 + p.col.rgb) + v1054;
  return v1094 * v1097;
}` },
};
