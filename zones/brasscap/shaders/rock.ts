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
  if (select(0.0, 1.0, v42)) {
    var v856 = mix(vec3f(0.2673581, 0.1390225, 0.1165758), vec3f(0.4995053, 0.183549, 0.07382777), smoothstep(40.0, 105.0, wp.y));
    v856 = mix(v856, vec3f(0.4995053, 0.1701384, 0.07805659), smoothstep(170.0, 235.0, wp.y));
    v856 = mix(v856, vec3f(0.4205079, 0.2309981, 0.1332085), smoothstep(290.0, 350.0, wp.y));
    let v944 = v856 * vec3f(0.84, 0.62, 0.5);
    v856 = mix(v856, v944, ((smoothstep(0.42, 0.66, @noise(m, wp.xz, 0.008333333, 0.37, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.45) * @fall(2500.0, 8000.0, p.dist)));
    let v951 = v856 * vec3f(1.14, 1.1, 1.02);
    v856 = mix(v856, v951, (@fall(0.3, 0.55, @noise(m, wp.xz, 0.003225806, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.55));
    v856 = v856 * vec3f(0.776, 0.752, 0.776);
    v856 = v856 * (((mix(0.5, v6, @fall(900.0, 3000.0, p.dist)) * 0.16) + (mix(0.5, v22, @fall(90.0, 360.0, p.dist)) * 0.14)) + 0.86);
    v856 = v856 * @tint(vec3f(0.72, 0.62, 0.58), (((smoothstep(0.42, 0.68, @noise(m, wp.xz, 0.02702703, 0.71, p.ddx_pos.xz, p.ddy_pos.xz).y) * 0.6) * @fall(800.0, 2600.0, p.dist)) + ((smoothstep(0.46, 0.64, @noise(m, wp.xz, 0.08, 0.23, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.4) * @fall(280.0, 900.0, p.dist))));
    v856 = v856 * ((mix(0.5, @detail(m, wp.xz, 0.02631579, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y, @fall(700.0, 2400.0, p.dist)) * 0.12) + 0.94);
    v856 = mix(v856, v60, 0.85);
    v852 = mix(v60, v856, v30);
    let v991 = (v22 - 0.5) * 0.5;
    let v994 = v991 > 0.07;
    if (v994) {
      let v1003 = v30 * 0.3;
      v852 = mix(v852, (vec3f(0.4423229, 0.2195197, 0.1061561) * ((v22 * 0.26) + 0.86)), (smoothstep(0.32, 0.68, (v991 + ((@noise(m, wp.xz, 0.1111111, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.5))) * v1003));
    }
    let v1006 = wp.y < 10.8;
    if (v1006) {
      let v1014 = @fall(8.5, 10.8, wp.y) * v30;
      v852 = mix(v852, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v22 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), v1014);
    }
  }
  let v1029 = wp.y < 10.8;
  if (v1029) {
    v852 = mix(v852, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v22 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), (@fall(8.5, 10.8, wp.y) * v849));
  }
  let v1041 = v30 * 0.85;
  var v1040 = normalize(mix(ng, v9.xyz, v1041));
  let v1044 = abs(v2.x);
  let v1045 = abs(v2.y);
  let v1047 = (v1044 + v1045) > 0.002;
  if (v1047) {
    let v1048 = v1040.x * -1.0;
    let v1049 = vec3f(v1040.z, 0.0, v1048);
    let v1051 = normalize((v1049 + vec3f(0.0001, 0.0, 0.0)));
    let v1052 = v1051 * v2.x;
    let v1053 = v1040 + v1052;
    let v1054 = cross(v1040, v1051);
    let v1055 = v1054 * v2.y;
    v1040 = normalize((v1053 + v1055));
  }
  let v1059 = v1040;
  var v1060 = vec3f(0.0);
  let v1064 = (v1059.y * 0.5) + 0.5;
  var v1062 = mix(vec3f(0.7, 0.31, 0.23), vec3f(0.62, 0.41, 0.54), ((v1064 * v1064) * ((v1064 * -2.0) + 3.0)));
  var v1070 = 0.0;
  var v1073 = vec3f(1.0);
  let v1075 = normalize(v9.xyz);
  let v1077 = length((wp - eye));
  let v1079 = smoothstep(45.0, 170.0, v1077) * 0.4;
  let v1081 = normalize(mix(v1059, v1075, v1079));
  let v1074 = dot(v1081, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v1084 = dot(v1059, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v1092 = @fall(0.5, 0.85, v1059.y);
  v1060 = ((vec3f(5.3, 3.1, 1.28) * v9.w) * mix(clamp((max(v1084, 0.0) / max(dot(v1075, vec3f(-0.9800037, 0.1960007, -0.03430013)), 0.12)), 0.0, 2.0), 1.0, v1079)) * v1092;
  v1070 = smoothstep(-0.15, 0.8, v1074);
  v1062 = v1062 * @tint(vec3f(0.48, 0.56, 0.78), (v1092 * @fall(-0.35, 0.25, v1074)));
  let v1101 = @fall(80.0, 150.0, wp.y);
  v1073 = @tint(vec3f(0.22, 0.62, 1.6), ((v1092 * @fall(-0.2, 0.45, v1074)) * v1101));
  v1062 = v1062 * v1073;
  let v1108 = normalize(mix(v1059, v1075, (v1079 * 0.6)));
  let v1105 = max(dot(v1108, vec3f(0.9, 0.12, 0.42)), (dot(v1108, vec3f(0.42, -0.1, 0.9)) * @fall(40.0, 60.0, length((wp.xz - vec2f(256.0, 186.0)))))) + (v94 * 0.3);
  v1060 = v1060 + ((mix((vec3f(1.7, 1.25, 1.15) * smoothstep(0.44, 0.72, v1105)), vec3f(3.3, 2.3, 1.35), smoothstep(0.72, 0.98, v1105)) * (v145 + 1.0)) * ((v1092 * v1101) * smoothstep(0.0, 0.12, p.extra.z)));
  v1062 = v1062 * (((dot(v1081, vec3f(-0.2, 0.25, -0.95)) * v1092) * 0.6) + 1.0);
  let v1137 = (dot(v1059, vec3f(-0.8197172, 0.3397925, 0.4610909)) * 0.5) + 0.5;
  var v1134 = mix(vec3f(0.34, 0.2, 0.36), vec3f(1.5, 0.76, 0.52), (v1137 * v1137));
  v1134 = mix(vec3f(0.24, 0.17, 0.38), vec3f(2.4, 1.36, 0.74), v1070);
  let v1141 = smoothstep(0.0, 0.1, p.extra.z);
  let v1142 = 1.0 - p.extra.z;
  let v1146 = (((v1141 * v1142) * v1142) * 5.5) * v1073;
  v1134 = v1134 * v1146;
  let v1151 = (dot(v1059, vec3f(0.62, -0.45, 0.64)) * 0.5) + 0.5;
  let v1159 = v1062 * (p.extra.z + ((v1141 * 0.5) * v1142));
  v1060 = v1060 + (((v1159 + vec3f(0.01, 0.009, 0.016)) + (mix(vec3f(0.05, 0.03, 0.13), vec3f(0.12, 0.095, 0.21), (v1151 * v1151)) * (1.0 - v1141))) * 1.8);
  v1060 = v1060 + v1134;
  let v1165 = vec3f(0.03637973, 0.01774621, 0.012866) * v1073;
  v1060 = v1060 + v1165;
  var v1167 = vec3f(0.0);
  let v1168 = max(dot(v1059, vec3f(-0.8443419, 0.2480254, 0.4749423)), 0.0) * smoothstep(0.0, 0.03, p.extra.z);
  let v1173 = v1168 > 0.0;
  if (v1173) {
    let v1192 = (wp.xz + (vec2f(-3.404255, 1.914894) * (700.0 - wp.y))) * 0.003846154;
    v1167 = (((((((vec3f(0.6, 0.7, 1.1) * mix(1.0, 0.45, smoothstep(0.5, 0.85, p.extra.z))) * (1.0 - p.sun)) * p.extra.w) + p.sun) * @tint(vec3f(0.22, 0.6, 1.5), ((@fall(0.15, 0.65, v1084) * @fall(0.35, 0.7, v1059.y)) * v1101))) * vec3f(4.6895, 3.1295, 1.992)) * v1168) * (1.0 - (mix(0.22, smoothstep(0.52, 0.68, ws_tex(m, $cloud, ((vec2f(dot(v1192, vec2f(-0.8715755, 0.4902612)), dot(v1192, vec2f(-0.4902612, -0.8715755))) * vec2f(0.42, 0.6)) + vec2f((p.time * 0.006), 0.31)), vec2f(0.0), vec2f(0.0)).x), @fall(150.0, 240.0, v1077)) * 0.5));
  }
  let v1207 = v852.xyz;
  let v1208 = v1060 * v85.x;
  let v1210 = (v1208 + p.col.rgb) + v1167;
  return v1207 * v1210;
}` },
  slope: { textures: ["cloud","detail","noise","strata"], code: `fn @noise(m: MaterialRow, q: vec2f, s: f32, o: f32, x: vec2f, y: vec2f) -> vec4f { return ws_tex(m, $noise, q * s + o, x * s, y * s); }
fn @fall(a: f32, b: f32, x: f32) -> f32 { return 1.0 - smoothstep(a, b, x); }
fn @tint(c: vec3f, k: f32) -> vec3f { return (c - 1.0) * k + 1.0; }
fn @detail(m: MaterialRow, q: vec2f, s: f32, o: f32, x: vec2f, y: vec2f) -> vec4f { return ws_tex(m, $detail, q * s + o, x * s, y * s); }
fn @die(x: f32) -> f32 { return fract(sin(x) * 43758.5453); }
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
  let v50 = select(0.0, 1.0, v51);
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
  if (v50) {
    var v686 = mix(vec3f(0.2673581, 0.1390225, 0.1165758), vec3f(0.4995053, 0.183549, 0.07382777), smoothstep(40.0, 105.0, wp.y));
    v686 = mix(v686, vec3f(0.4995053, 0.1701384, 0.07805659), smoothstep(170.0, 235.0, wp.y));
    v686 = mix(v686, vec3f(0.4205079, 0.2309981, 0.1332085), smoothstep(290.0, 350.0, wp.y));
    let v774 = v686 * vec3f(0.84, 0.62, 0.5);
    v686 = mix(v686, v774, ((smoothstep(0.42, 0.66, @noise(m, wp.xz, 0.008333333, 0.37, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.45) * @fall(2500.0, 8000.0, p.dist)));
    let v781 = v686 * vec3f(1.14, 1.1, 1.02);
    v686 = mix(v686, v781, (@fall(0.3, 0.55, @noise(m, wp.xz, 0.003225806, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.55));
    v686 = v686 * vec3f(0.776, 0.752, 0.776);
    v686 = v686 * (((mix(0.5, v6, @fall(900.0, 3000.0, p.dist)) * 0.16) + (mix(0.5, v26, @fall(90.0, 360.0, p.dist)) * 0.14)) + 0.86);
    v686 = v686 * @tint(vec3f(0.72, 0.62, 0.58), (((smoothstep(0.42, 0.68, @noise(m, wp.xz, 0.02702703, 0.71, p.ddx_pos.xz, p.ddy_pos.xz).y) * 0.6) * @fall(800.0, 2600.0, p.dist)) + ((smoothstep(0.46, 0.64, @noise(m, wp.xz, 0.08, 0.23, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.4) * @fall(280.0, 900.0, p.dist))));
    v686 = v686 * ((mix(0.5, @detail(m, wp.xz, 0.02631579, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y, @fall(700.0, 2400.0, p.dist)) * 0.12) + 0.94);
    let v815 = mix(v686, v69, 0.85);
    v686 = mix(v686, v815, @fall(0.78, 0.97, v28));
    v682 = mix(v69, v686, v39);
    let v823 = (1.0 - abs(((vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x).z * 255.0) - 1.0))) + ((v26 - 0.5) * 0.5);
    let v833 = v823 > 0.07;
    if (v833) {
      let v845 = v39 * ((smoothstep(0.7, 0.95, v28) * 0.7) + 0.3);
      v682 = mix(v682, (vec3f(0.4423229, 0.2195197, 0.1061561) * ((v26 * 0.26) + 0.86)), (smoothstep(0.32, 0.68, (v823 + ((@noise(m, wp.xz, 0.1111111, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.5))) * v845));
    }
    let v848 = wp.y < 10.8;
    if (v848) {
      let v856 = @fall(8.5, 10.8, wp.y) * v39;
      v682 = mix(v682, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v26 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), v856);
    }
  }
  if (v50) {
    let v876 = ng.y > 0.55;
    if (v876) {
      let v886 = p.dist < 170.0;
      if (v886) {
        let v887 = @detail(m, wp.xz, 0.1428571, 0.13, p.ddx_pos.xz, p.ddy_pos.xz);
        let v899 = ((((((v887.y - 0.5) * 0.1) + ((@detail(m, wp.xz, 0.04347826, 0.57, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.1)) - (v887.x * 0.035)) * 2.4) * @fall(50.0, 170.0, p.dist)) * v39;
        v682 = v682 * ((v899 * smoothstep(0.55, 0.8, ng.y)) + 1.0);
      }
    }
  }
  let v938 = wp.y < 10.8;
  if (v938) {
    let v946 = 1.0 - v39;
    v682 = mix(v682, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v26 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), (@fall(8.5, 10.8, wp.y) * v946));
  }
  let v951 = v39 * 0.85;
  var v950 = normalize(mix(ng, v9.xyz, v951));
  let v954 = abs(v2.x);
  let v955 = abs(v2.y);
  let v957 = (v954 + v955) > 0.002;
  if (v957) {
    let v958 = v950.x * -1.0;
    let v959 = vec3f(v950.z, 0.0, v958);
    let v961 = normalize((v959 + vec3f(0.0001, 0.0, 0.0)));
    let v962 = v961 * v2.x;
    let v963 = v950 + v962;
    let v964 = cross(v950, v961);
    let v965 = v964 * v2.y;
    v950 = normalize((v963 + v965));
  }
  let v969 = v950;
  var v970 = vec3f(0.0);
  let v974 = (v969.y * 0.5) + 0.5;
  var v972 = mix(vec3f(0.7, 0.31, 0.23), vec3f(0.62, 0.41, 0.54), ((v974 * v974) * ((v974 * -2.0) + 3.0)));
  var v980 = 0.0;
  var v983 = vec3f(1.0);
  let v985 = normalize(v9.xyz);
  let v987 = length((wp - eye));
  let v989 = smoothstep(45.0, 170.0, v987) * 0.4;
  let v991 = normalize(mix(v969, v985, v989));
  let v984 = dot(v991, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v994 = dot(v969, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v1002 = @fall(0.5, 0.85, v969.y);
  v970 = ((vec3f(5.3, 3.1, 1.28) * v9.w) * mix(clamp((max(v994, 0.0) / max(dot(v985, vec3f(-0.9800037, 0.1960007, -0.03430013)), 0.12)), 0.0, 2.0), 1.0, v989)) * v1002;
  v980 = smoothstep(-0.15, 0.8, v984);
  v972 = v972 * @tint(vec3f(0.48, 0.56, 0.78), (v1002 * @fall(-0.35, 0.25, v984)));
  let v1011 = @fall(80.0, 150.0, wp.y);
  v983 = @tint(vec3f(0.22, 0.62, 1.6), ((v1002 * @fall(-0.2, 0.45, v984)) * v1011));
  v972 = v972 * v983;
  let v1018 = normalize(mix(v969, v985, (v989 * 0.6)));
  let v1027 = vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x);
  let v1028 = v1027.w - 0.5;
  let v1015 = max(dot(v1018, vec3f(0.9, 0.12, 0.42)), (dot(v1018, vec3f(0.42, -0.1, 0.9)) * @fall(40.0, 60.0, length((wp.xz - vec2f(256.0, 186.0)))))) + (v1028 * 0.3);
  v970 = v970 + ((mix((vec3f(1.7, 1.25, 1.15) * smoothstep(0.44, 0.72, v1015)), vec3f(3.3, 2.3, 1.35), smoothstep(0.72, 0.98, v1015)) * ((v1028 * 1.1) + 1.0)) * ((v1002 * v1011) * smoothstep(0.0, 0.12, p.extra.z)));
  v972 = v972 * (((dot(v991, vec3f(-0.2, 0.25, -0.95)) * v1002) * 0.6) + 1.0);
  let v1051 = (dot(v969, vec3f(-0.8197172, 0.3397925, 0.4610909)) * 0.5) + 0.5;
  var v1048 = mix(vec3f(0.34, 0.2, 0.36), vec3f(1.5, 0.76, 0.52), (v1051 * v1051));
  v1048 = mix(vec3f(0.24, 0.17, 0.38), vec3f(2.4, 1.36, 0.74), v980);
  let v1055 = smoothstep(0.0, 0.1, p.extra.z);
  let v1056 = 1.0 - p.extra.z;
  let v1060 = (((v1055 * v1056) * v1056) * 5.5) * v983;
  v1048 = v1048 * v1060;
  let v1065 = (dot(v969, vec3f(0.62, -0.45, 0.64)) * 0.5) + 0.5;
  let v1073 = v972 * (p.extra.z + ((v1055 * 0.5) * v1056));
  v970 = v970 + (((v1073 + vec3f(0.01, 0.009, 0.016)) + (mix(vec3f(0.05, 0.03, 0.13), vec3f(0.12, 0.095, 0.21), (v1065 * v1065)) * (1.0 - v1055))) * 1.8);
  v970 = v970 + v1048;
  let v1079 = vec3f(0.03637973, 0.01774621, 0.012866) * v983;
  v970 = v970 + v1079;
  var v1081 = vec3f(0.0);
  let v1082 = max(dot(v969, vec3f(-0.8443419, 0.2480254, 0.4749423)), 0.0) * smoothstep(0.0, 0.03, p.extra.z);
  let v1087 = v1082 > 0.0;
  if (v1087) {
    let v1106 = (wp.xz + (vec2f(-3.404255, 1.914894) * (700.0 - wp.y))) * 0.003846154;
    v1081 = (((((((vec3f(0.6, 0.7, 1.1) * mix(1.0, 0.45, smoothstep(0.5, 0.85, p.extra.z))) * (1.0 - p.sun)) * p.extra.w) + p.sun) * @tint(vec3f(0.22, 0.6, 1.5), ((@fall(0.15, 0.65, v994) * @fall(0.35, 0.7, v969.y)) * v1011))) * vec3f(4.6895, 3.1295, 1.992)) * v1082) * (1.0 - (mix(0.22, smoothstep(0.52, 0.68, ws_tex(m, $cloud, ((vec2f(dot(v1106, vec2f(-0.8715755, 0.4902612)), dot(v1106, vec2f(-0.4902612, -0.8715755))) * vec2f(0.42, 0.6)) + vec2f((p.time * 0.006), 0.31)), vec2f(0.0), vec2f(0.0)).x), @fall(150.0, 240.0, v987)) * 0.5));
  }
  let v1121 = v682.xyz;
  let v1122 = v970 * v1027.x;
  let v1124 = (v1122 + p.col.rgb) + v1081;
  return v1121 * v1124;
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
  let v50 = select(0.0, 1.0, v51);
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
  if (v50) {
    var v242 = mix(vec3f(0.2673581, 0.1390225, 0.1165758), vec3f(0.4995053, 0.183549, 0.07382777), smoothstep(40.0, 105.0, wp.y));
    v242 = mix(v242, vec3f(0.4995053, 0.1701384, 0.07805659), smoothstep(170.0, 235.0, wp.y));
    v242 = mix(v242, vec3f(0.4205079, 0.2309981, 0.1332085), smoothstep(290.0, 350.0, wp.y));
    let v330 = v242 * vec3f(0.84, 0.62, 0.5);
    v242 = mix(v242, v330, ((smoothstep(0.42, 0.66, @noise(m, wp.xz, 0.008333333, 0.37, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.45) * @fall(2500.0, 8000.0, p.dist)));
    let v337 = v242 * vec3f(1.14, 1.1, 1.02);
    v242 = mix(v242, v337, (@fall(0.3, 0.55, @noise(m, wp.xz, 0.003225806, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.55));
    v242 = v242 * vec3f(0.776, 0.752, 0.776);
    v242 = v242 * (((mix(0.5, v6, @fall(900.0, 3000.0, p.dist)) * 0.16) + (mix(0.5, v26, @fall(90.0, 360.0, p.dist)) * 0.14)) + 0.86);
    v242 = v242 * @tint(vec3f(0.72, 0.62, 0.58), (((smoothstep(0.42, 0.68, @noise(m, wp.xz, 0.02702703, 0.71, p.ddx_pos.xz, p.ddy_pos.xz).y) * 0.6) * @fall(800.0, 2600.0, p.dist)) + ((smoothstep(0.46, 0.64, @noise(m, wp.xz, 0.08, 0.23, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.4) * @fall(280.0, 900.0, p.dist))));
    v242 = v242 * ((mix(0.5, @detail(m, wp.xz, 0.02631579, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y, @fall(700.0, 2400.0, p.dist)) * 0.12) + 0.94);
    let v371 = mix(v242, v69, 0.85);
    v242 = mix(v242, v371, @fall(0.78, 0.97, v28));
    v238 = mix(v69, v242, v39);
    let v375 = wp.xz * 0.002;
    let v376 = p.ddx_pos.xz * 0.002;
    let v377 = p.ddy_pos.xz * 0.002;
    let v378 = vec4f(ws_tex(m, $roads, v375, v376, v377).r, ws_tex(m, $roadHeight, v375, v376, v377).r, ws_tex(m, $roadMiddle, v375, v376, v377).r, 1.0);
    let v384 = (v378.x * step(abs((wp.y - (v378.y * 512.0))), 8.0)) * v39;
    let v392 = v384 * (((step(0.0, wp.x) * step(wp.x, 500.0)) * step(0.0, wp.z)) * step(wp.z, 500.0));
    let v395 = v26 - 0.5;
    v239 = smoothstep(0.08, 0.8, ((v392 + (v46 * 0.5)) + (v395 * 0.2))) * step(0.01, v392);
    var v401 = 0.0;
    var v402 = 0.0;
    var v403 = vec2f(0.0);
    let v404 = v239 > 0.001;
    if (v404) {
      let v405 = @noise(m, wp.xz, 0.5263158, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y;
      let v410 = v239 * 0.72;
      v238 = mix(v238, (vec3f(0.5234432, 0.2758328, 0.1572807) * ((v405 * 0.34) + 0.8)), v410);
      let v418 = wp.xz - vec2f(228.0, 88.0);
      let v424 = exp(((v418.y * v418.y) * -0.01111111)) * step(abs(v418.x), 14.0);
      v402 = (((v378.z - 0.5) * 12.0) + ((@noise(m, wp.xz, 0.03448276, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x - 0.5) * 0.5)) + (v424 * 2.5);
      let v428 = (wp.xz + vec2f(0.8, 0.0)) * 0.002;
      let v429 = vec4f(ws_tex(m, $roads, v428, v376, v377).r, ws_tex(m, $roadHeight, v428, v376, v377).r, ws_tex(m, $roadMiddle, v428, v376, v377).r, 1.0);
      let v431 = (wp.xz + vec2f(-0.8, 0.0)) * 0.002;
      let v432 = vec4f(ws_tex(m, $roads, v431, v376, v377).r, ws_tex(m, $roadHeight, v431, v376, v377).r, ws_tex(m, $roadMiddle, v431, v376, v377).r, 1.0);
      let v435 = (wp.xz + vec2f(0.0, 0.8)) * 0.002;
      let v436 = vec4f(ws_tex(m, $roads, v435, v376, v377).r, ws_tex(m, $roadHeight, v435, v376, v377).r, ws_tex(m, $roadMiddle, v435, v376, v377).r, 1.0);
      let v438 = (wp.xz + vec2f(0.0, -0.8)) * 0.002;
      let v439 = vec4f(ws_tex(m, $roads, v438, v376, v377).r, ws_tex(m, $roadHeight, v438, v376, v377).r, ws_tex(m, $roadMiddle, v438, v376, v377).r, 1.0);
      v403 = vec2f((v429.z - v432.z), (v436.z - v439.z));
      let v443 = v239 * step(0.03, v378.z);
      let v449 = length(v403);
      v401 = (v443 * step(0.03, min(min(v429.z, v432.z), min(v436.z, v439.z)))) * @fall(1.5, 2.4, (v449 * 7.5));
      let v453 = v401;
      let v454 = v453 > 0.001;
      if (v454) {
        let v455 = abs(v402);
        let v457 = abs((v455 - 0.74));
        let v461 = @noise(m, wp.xz, 0.5882353, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z * 0.3;
        let v471 = smoothstep(0.3, 0.62, (@noise(m, wp.xz, 0.1639344, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y + v461)) * (1.0 - (smoothstep(0.42, 0.6, ((@noise(m, wp.xz, 0.4347826, 0.71, p.ddx_pos.xz, p.ddy_pos.xz).x * 0.7) + (v405 * 0.3))) * 0.85));
        let v476 = v402 + ((@noise(m, wp.xz, 0.05882353, 0.4, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.9);
        v238 = v238 * ((1.0 - (v453 * ((max((@fall(0.04, 0.2, v457) * v471), (((@fall(0.04, 0.17, abs((abs((abs(v476) - 2.7)) - 0.74))) * smoothstep(0.36, 0.66, (@noise(m, wp.xz, 0.1369863, 0.31, p.ddx_pos.xz, p.ddy_pos.xz).y + v461))) * 0.8) * (1.0 - v424))) * 0.36) + ((@fall(0.15, 0.5, v455) * v405) * 0.1)))) + ((v453 * (@fall(0.06, 0.2, abs((v457 - 0.36))) * v471)) * 0.12));
      }
      let v506 = p.dist < 70.0;
      if (v506) {
        let v509 = @fall(0.37, 0.43, @detail(m, wp.xz, 0.2439024, 0.53, p.ddx_pos.xz, p.ddy_pos.xz).z) * v239;
        v238 = v238 * (1.0 - ((v509 * @fall(25.0, 70.0, p.dist)) * 0.3));
      }
    }
    let v518 = (1.0 - abs(((vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x).z * 255.0) - 1.0))) + (v395 * 0.5);
    let v527 = v518 > 0.07;
    if (v527) {
      let v539 = v39 * ((smoothstep(0.7, 0.95, v28) * 0.7) + 0.3);
      v238 = mix(v238, (vec3f(0.4423229, 0.2195197, 0.1061561) * ((v26 * 0.26) + 0.86)), (smoothstep(0.32, 0.68, (v518 + ((@noise(m, wp.xz, 0.1111111, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.5))) * v539));
    }
    let v542 = wp.y < 10.8;
    if (v542) {
      let v550 = @fall(8.5, 10.8, wp.y) * v39;
      v238 = mix(v238, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v26 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), v550);
    }
    let v559 = 1.0 - v239;
    let v563 = smoothstep(0.02, 0.2, v39);
    v241 = (max(@fall(0.84, 0.93, mix(v28, ng.y, 0.65)), (((@fall(0.85, 0.94, v28) * smoothstep(0.55, 0.7, ng.y)) * v559) * 0.9)) * v563) * smoothstep(0.05, 0.3, p.extra.z);
  }
  if (v50) {
    let v568 = ng.y > 0.55;
    if (v568) {
      let v569 = @fall(14.0, 60.0, p.dist);
      let v572 = v239 * 0.62;
      let v574 = smoothstep(0.35, 0.6, @noise(m, wp.xz, 0.05882353, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).x);
      var v579 = vec4f(0.0);
      let v580 = p.dist < 170.0;
      if (v580) {
        let v577 = @fall(50.0, 170.0, p.dist);
        let v581 = @detail(m, wp.xz, 0.1428571, 0.13, p.ddx_pos.xz, p.ddy_pos.xz);
        let v593 = ((((((v581.y - 0.5) * 0.1) + ((@detail(m, wp.xz, 0.04347826, 0.57, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.1)) - (v581.x * 0.035)) * 2.4) * v577) * v39;
        v238 = v238 * ((v593 * smoothstep(0.55, 0.8, ng.y)) + 1.0);
        let v599 = @detail(m, wp.xz, 0.04761905, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v603 = abs(v599);
        let v611 = abs((ws_tex(m, $detail, (((wp.xz * 0.04761905) + 0.63) + vec2f(-0.003486302, 0.001961045)), (p.ddx_pos.xz * 0.04761905), (p.ddy_pos.xz * 0.04761905)).z - 0.5));
        v579 = (vec4f(smoothstep(0.06, 0.12, v599), smoothstep(0.06, 0.12, (v599 * -1.0)), max((v603 - v611), 0.0), max((v611 - v603), 0.0)) * ((v574 * 0.85) + 0.15)) * v577;
      }
      let v621 = v28 > 0.8;
      let v622 = p.dist < 420.0;
      let v623 = v621 && v622;
      if (v623) {
        let v626 = @detail(m, wp.xz, 0.125, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v630 = abs(v626);
        let v637 = abs((ws_tex(m, $detail, ((wp.xz * 0.125) + vec2f(-0.004357878, 0.002451306)), (p.ddx_pos.xz * 0.125), (p.ddy_pos.xz * 0.125)).z - 0.5));
        let v646 = (vec4f(smoothstep(0.06, 0.12, v626), smoothstep(0.06, 0.12, (v626 * -1.0)), max((v630 - v637), 0.0), max((v637 - v630), 0.0)) * ((v574 * 0.75) + 0.25)) + v579;
        let v648 = @detail(m, wp.xz, 0.1960784, 0.27, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v652 = abs(v648);
        let v660 = abs((ws_tex(m, $detail, (((wp.xz * 0.1960784) + 0.27) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.1960784), (p.ddy_pos.xz * 0.1960784)).z - 0.5));
        var v624 = v646 + (vec4f(smoothstep(0.06, 0.12, v648), smoothstep(0.06, 0.12, (v648 * -1.0)), max((v652 - v660), 0.0), max((v660 - v652), 0.0)) * v574);
        let v668 = v569 * smoothstep(6.0, 11.0, p.dist);
        let v671 = v668 > 0.001;
        if (v671) {
          let v673 = @detail(m, wp.xz, 0.3703704, 0.41, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
          let v677 = abs(v673);
          let v685 = abs((ws_tex(m, $detail, (((wp.xz * 0.3703704) + 0.41) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.3703704), (p.ddy_pos.xz * 0.3703704)).z - 0.5));
          v624 = v624 + (vec4f(smoothstep(0.06, 0.12, v673), smoothstep(0.06, 0.12, (v673 * -1.0)), max((v677 - v685), 0.0), max((v685 - v677), 0.0)) * v668);
        }
        let v693 = v241 * 0.85;
        let v696 = ((1.0 - v572) * (1.0 - v693)) * v39;
        v624 = v624 * ((((v696 * smoothstep(0.8, 0.93, v28)) * smoothstep(0.55, 0.8, ng.y)) * 1.6) * @fall(252.0, 420.0, p.dist));
        let v705 = dot(v238, vec3f(0.3, 0.5, 0.2));
        let v709 = v238 * 1.22;
        let v710 = v239 * 0.75;
        let v712 = clamp(v624.x, 0.0, 1.0);
        v238 = mix(v238, mix(((vec3f(v705) * vec3f(1.12, 1.04, 0.96)) + 0.03), v709, v710), (v712 * 0.7));
        let v715 = clamp(v624.y, 0.0, 1.0);
        v238 = v238 * (1.0 - (v715 * 0.25));
        let v719 = clamp(v624.z, 0.0, 0.5);
        let v722 = clamp(v624.w, 0.0, 0.5);
        v238 = v238 * ((1.0 + (v719 * 0.9)) - (v722 * 0.9));
      }
      let v726 = p.dist < 11.0;
      if (v726) {
        let v729 = @fall(6.0, 11.0, p.dist) * v39;
        let v727 = v729 * smoothstep(0.55, 0.8, ng.y);
        let v733 = v239 * -0.45;
        let v738 = 1.0 - v241;
        let v732 = ((v574 * (v733 + 1.0)) * smoothstep(0.8, 0.93, v28)) * v738;
        v238 = v238 * ((((dot(@noise(m, wp.xz, 1.052632, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).yz, vec2f(0.4, 0.6)) - dot(@noise(m, (wp.xz + vec2f(-0.01394521, 0.00784418)), 1.052632, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).yz, vec2f(0.4, 0.6))) * ((v732 * 1.1) + 0.45)) * v727) + 1.0);
        let v752 = v732 > 0.02;
        if (v752) {
          let v753 = @stone(m, wp.xz, vec2f(-0.8715755, 0.4902612), 0.12, 0.8775826, 0.4794255, 71.0, (v732 * 0.6));
          v238 = v238 * (((v753.d * v727) * -0.42) + 1.0);
          let v762 = v238 * mix(vec3f(0.72, 0.68, 0.74), vec3f(1.26, 1.24, 1.2), v753.b);
          v238 = mix(v238, (v762 * ((dot(v753.c, vec2f(-0.8715755, 0.4902612)) * 0.9) + 1.0)), (v753.a * v727));
        }
      }
      let v768 = v569 > 0.001;
      let v769 = v28 > 0.82;
      let v770 = v768 && v769;
      if (v770) {
        let v786 = 1.0 - v239;
        let v793 = v39 * smoothstep(0.82, 0.96, v28);
        let v796 = mix(1.0, (((((@detail(m, wp.xz, 0.1666667, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).w - 0.5) * 0.2) * v569) + (((((sin(((dot(wp.xz, vec2f(0.83, 0.56)) * 16.0) + (@noise(m, wp.xz, 0.1111111, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x * 22.0))) * 0.07) * v569) * smoothstep(0.52, 0.7, @noise(m, wp.xz, 0.02439024, 0.19, p.ddx_pos.xz, p.ddy_pos.xz).y)) * v786) * smoothstep(0.1, 0.4, p.extra.z))) + 1.0), (v793 * smoothstep(0.55, 0.8, ng.y)));
        v238 = v238 * v796;
      }
    }
  }
  let v807 = wp.y < 10.8;
  if (v807) {
    let v815 = 1.0 - v39;
    v238 = mix(v238, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v26 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), (@fall(8.5, 10.8, wp.y) * v815));
  }
  let v820 = v39 * 0.85;
  let v824 = normalize(mix(ng, v9.xyz, v820));
  var v825 = vec3f(0.0);
  let v829 = (v824.y * 0.5) + 0.5;
  var v827 = mix(vec3f(0.7, 0.31, 0.23), vec3f(0.62, 0.41, 0.54), ((v829 * v829) * ((v829 * -2.0) + 3.0)));
  var v835 = 0.0;
  var v838 = vec3f(1.0);
  let v840 = normalize(v9.xyz);
  let v842 = length((wp - eye));
  let v844 = smoothstep(45.0, 170.0, v842) * 0.4;
  let v846 = normalize(mix(v824, v840, v844));
  let v839 = dot(v846, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v849 = dot(v824, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v857 = @fall(0.5, 0.85, v824.y);
  v825 = ((vec3f(5.3, 3.1, 1.28) * v9.w) * mix(clamp((max(v849, 0.0) / max(dot(v840, vec3f(-0.9800037, 0.1960007, -0.03430013)), 0.12)), 0.0, 2.0), 1.0, v844)) * v857;
  v835 = smoothstep(-0.15, 0.8, v839);
  v827 = v827 * @tint(vec3f(0.48, 0.56, 0.78), (v857 * @fall(-0.35, 0.25, v839)));
  let v866 = @fall(80.0, 150.0, wp.y);
  v838 = @tint(vec3f(0.22, 0.62, 1.6), ((v857 * @fall(-0.2, 0.45, v839)) * v866));
  v827 = v827 * v838;
  let v873 = normalize(mix(v824, v840, (v844 * 0.6)));
  let v882 = vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x);
  let v883 = v882.w - 0.5;
  let v870 = max(dot(v873, vec3f(0.9, 0.12, 0.42)), (dot(v873, vec3f(0.42, -0.1, 0.9)) * @fall(40.0, 60.0, length((wp.xz - vec2f(256.0, 186.0)))))) + (v883 * 0.3);
  v825 = v825 + ((mix((vec3f(1.7, 1.25, 1.15) * smoothstep(0.44, 0.72, v870)), vec3f(3.3, 2.3, 1.35), smoothstep(0.72, 0.98, v870)) * ((v883 * 1.1) + 1.0)) * ((v857 * v866) * smoothstep(0.0, 0.12, p.extra.z)));
  v827 = v827 * (((dot(v846, vec3f(-0.2, 0.25, -0.95)) * v857) * 0.6) + 1.0);
  let v906 = (dot(v824, vec3f(-0.8197172, 0.3397925, 0.4610909)) * 0.5) + 0.5;
  var v903 = mix(vec3f(0.34, 0.2, 0.36), vec3f(1.5, 0.76, 0.52), (v906 * v906));
  v903 = mix(vec3f(0.24, 0.17, 0.38), vec3f(2.4, 1.36, 0.74), v835);
  let v910 = smoothstep(0.0, 0.1, p.extra.z);
  let v911 = 1.0 - p.extra.z;
  let v915 = (((v910 * v911) * v911) * 5.5) * v838;
  v903 = v903 * v915;
  let v920 = (dot(v824, vec3f(0.62, -0.45, 0.64)) * 0.5) + 0.5;
  let v928 = v827 * (p.extra.z + ((v910 * 0.5) * v911));
  v825 = v825 + (((v928 + vec3f(0.01, 0.009, 0.016)) + (mix(vec3f(0.05, 0.03, 0.13), vec3f(0.12, 0.095, 0.21), (v920 * v920)) * (1.0 - v910))) * 1.8);
  v825 = v825 + v903;
  let v934 = vec3f(0.03637973, 0.01774621, 0.012866) * v838;
  v825 = v825 + v934;
  var v936 = vec3f(0.0);
  let v937 = max(dot(v824, vec3f(-0.8443419, 0.2480254, 0.4749423)), 0.0) * smoothstep(0.0, 0.03, p.extra.z);
  let v942 = v937 > 0.0;
  if (v942) {
    let v961 = (wp.xz + (vec2f(-3.404255, 1.914894) * (700.0 - wp.y))) * 0.003846154;
    v936 = (((((((vec3f(0.6, 0.7, 1.1) * mix(1.0, 0.45, smoothstep(0.5, 0.85, p.extra.z))) * (1.0 - p.sun)) * p.extra.w) + p.sun) * @tint(vec3f(0.22, 0.6, 1.5), ((@fall(0.15, 0.65, v849) * @fall(0.35, 0.7, v824.y)) * v866))) * vec3f(4.6895, 3.1295, 1.992)) * v937) * (1.0 - (mix(0.22, smoothstep(0.52, 0.68, ws_tex(m, $cloud, ((vec2f(dot(v961, vec2f(-0.8715755, 0.4902612)), dot(v961, vec2f(-0.4902612, -0.8715755))) * vec2f(0.42, 0.6)) + vec2f((p.time * 0.006), 0.31)), vec2f(0.0), vec2f(0.0)).x), @fall(150.0, 240.0, v842)) * 0.5));
  }
  let v976 = v238.xyz;
  let v977 = v825 * v882.x;
  let v979 = (v977 + p.col.rgb) + v936;
  return v976 * v979;
}` },
  soils: { textures: ["cloud","detail","noise","roadHeight","roadMiddle","roads","strata"], code: `fn @noise(m: MaterialRow, q: vec2f, s: f32, o: f32, x: vec2f, y: vec2f) -> vec4f { return ws_tex(m, $noise, q * s + o, x * s, y * s); }
fn @fall(a: f32, b: f32, x: f32) -> f32 { return 1.0 - smoothstep(a, b, x); }
fn @tint(c: vec3f, k: f32) -> vec3f { return (c - 1.0) * k + 1.0; }
fn @detail(m: MaterialRow, q: vec2f, s: f32, o: f32, x: vec2f, y: vec2f) -> vec4f { return ws_tex(m, $detail, q * s + o, x * s, y * s); }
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
  let v50 = select(0.0, 1.0, v51);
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
  if (v50) {
    var v242 = mix(vec3f(0.2673581, 0.1390225, 0.1165758), vec3f(0.4995053, 0.183549, 0.07382777), smoothstep(40.0, 105.0, wp.y));
    v242 = mix(v242, vec3f(0.4995053, 0.1701384, 0.07805659), smoothstep(170.0, 235.0, wp.y));
    v242 = mix(v242, vec3f(0.4205079, 0.2309981, 0.1332085), smoothstep(290.0, 350.0, wp.y));
    let v249 = ((@noise(m, wp.xz, 0.01886792, 0.29, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.36) + ((@noise(m, wp.xz, 0.09090909, 0.61, p.ddx_pos.xz, p.ddy_pos.xz).x - 0.5) * 0.1);
    let v266 = step(200.0, wp.y);
    let v257 = @fall(0.82, 1.0, (length(vec2f(((wp.x - 268.0) * 0.009615385), ((wp.z - 6.0) * 0.02380952))) + v249)) * v266;
    let v268 = max((@fall(0.82, 1.0, (length(vec2f(((wp.x - 148.0) * 0.02), ((wp.z - 228.0) * 0.02173913))) + v249)) * v266), (@fall(0.82, 1.0, (length(vec2f(((wp.x - 92.0) * 0.0125), ((wp.z - 236.0) * 0.01315789))) + v249)) * v266));
    let v308 = (@fall(0.82, 1.0, (length(vec2f(((wp.x - 338.0) * 0.01219512), ((wp.z - 104.0) * 0.01315789))) + v249)) * v266) * @fall(290.0, 300.0, wp.y);
    let v331 = mix(v242, vec3f(0.5604992, 0.3586539, 0.1636407), (v257 * 0.9));
    v242 = mix(mix(v331, vec3f(0.1219857, 0.07805659, 0.07382777), (v268 * 0.9)), vec3f(0.4995053, 0.1219857, 0.05112205), (v308 * 0.9));
    let v336 = v242 * vec3f(0.84, 0.62, 0.5);
    v242 = mix(v242, v336, ((smoothstep(0.42, 0.66, @noise(m, wp.xz, 0.008333333, 0.37, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.45) * @fall(2500.0, 8000.0, p.dist)));
    let v343 = v242 * vec3f(1.14, 1.1, 1.02);
    v242 = mix(v242, v343, (@fall(0.3, 0.55, @noise(m, wp.xz, 0.003225806, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.55));
    v242 = v242 * vec3f(0.776, 0.752, 0.776);
    v242 = v242 * (((mix(0.5, v6, @fall(900.0, 3000.0, p.dist)) * 0.16) + (mix(0.5, v26, @fall(90.0, 360.0, p.dist)) * 0.14)) + 0.86);
    v242 = v242 * @tint(vec3f(0.72, 0.62, 0.58), (((smoothstep(0.42, 0.68, @noise(m, wp.xz, 0.02702703, 0.71, p.ddx_pos.xz, p.ddy_pos.xz).y) * 0.6) * @fall(800.0, 2600.0, p.dist)) + ((smoothstep(0.46, 0.64, @noise(m, wp.xz, 0.08, 0.23, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.4) * @fall(280.0, 900.0, p.dist))));
    v242 = v242 * ((mix(0.5, @detail(m, wp.xz, 0.02631579, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y, @fall(700.0, 2400.0, p.dist)) * 0.12) + 0.94);
    let v377 = mix(v242, v69, 0.85);
    v242 = mix(v242, v377, @fall(0.78, 0.97, v28));
    v238 = mix(v69, v242, v39);
    let v381 = wp.xz * 0.002;
    let v382 = p.ddx_pos.xz * 0.002;
    let v383 = p.ddy_pos.xz * 0.002;
    let v384 = vec4f(ws_tex(m, $roads, v381, v382, v383).r, ws_tex(m, $roadHeight, v381, v382, v383).r, ws_tex(m, $roadMiddle, v381, v382, v383).r, 1.0);
    let v390 = (v384.x * step(abs((wp.y - (v384.y * 512.0))), 8.0)) * v39;
    let v398 = v390 * (((step(0.0, wp.x) * step(wp.x, 500.0)) * step(0.0, wp.z)) * step(wp.z, 500.0));
    let v401 = v26 - 0.5;
    v239 = smoothstep(0.08, 0.8, ((v398 + (v46 * 0.5)) + (v401 * 0.2))) * step(0.01, v398);
    var v407 = 0.0;
    var v408 = 0.0;
    var v409 = vec2f(0.0);
    let v410 = v239 > 0.001;
    if (v410) {
      let v411 = @noise(m, wp.xz, 0.5263158, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y;
      let v422 = v239 * 0.72;
      v238 = mix(v238, (mix(mix(mix(vec3f(0.5234432, 0.2758328, 0.1572807), vec3f(0.5604992, 0.3586539, 0.1636407), (v257 * 0.7)), vec3f(0.1219857, 0.07805659, 0.07382777), (v268 * 0.7)), vec3f(0.4995053, 0.1219857, 0.05112205), (v308 * 0.7)) * ((v411 * 0.34) + 0.8)), v422);
      let v430 = wp.xz - vec2f(228.0, 88.0);
      let v436 = exp(((v430.y * v430.y) * -0.01111111)) * step(abs(v430.x), 14.0);
      v408 = (((v384.z - 0.5) * 12.0) + ((@noise(m, wp.xz, 0.03448276, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x - 0.5) * 0.5)) + (v436 * 2.5);
      let v440 = (wp.xz + vec2f(0.8, 0.0)) * 0.002;
      let v441 = vec4f(ws_tex(m, $roads, v440, v382, v383).r, ws_tex(m, $roadHeight, v440, v382, v383).r, ws_tex(m, $roadMiddle, v440, v382, v383).r, 1.0);
      let v443 = (wp.xz + vec2f(-0.8, 0.0)) * 0.002;
      let v444 = vec4f(ws_tex(m, $roads, v443, v382, v383).r, ws_tex(m, $roadHeight, v443, v382, v383).r, ws_tex(m, $roadMiddle, v443, v382, v383).r, 1.0);
      let v447 = (wp.xz + vec2f(0.0, 0.8)) * 0.002;
      let v448 = vec4f(ws_tex(m, $roads, v447, v382, v383).r, ws_tex(m, $roadHeight, v447, v382, v383).r, ws_tex(m, $roadMiddle, v447, v382, v383).r, 1.0);
      let v450 = (wp.xz + vec2f(0.0, -0.8)) * 0.002;
      let v451 = vec4f(ws_tex(m, $roads, v450, v382, v383).r, ws_tex(m, $roadHeight, v450, v382, v383).r, ws_tex(m, $roadMiddle, v450, v382, v383).r, 1.0);
      v409 = vec2f((v441.z - v444.z), (v448.z - v451.z));
      let v455 = v239 * step(0.03, v384.z);
      let v461 = length(v409);
      v407 = (v455 * step(0.03, min(min(v441.z, v444.z), min(v448.z, v451.z)))) * @fall(1.5, 2.4, (v461 * 7.5));
      let v465 = v407;
      let v466 = v465 > 0.001;
      if (v466) {
        let v467 = abs(v408);
        let v469 = abs((v467 - 0.74));
        let v473 = @noise(m, wp.xz, 0.5882353, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z * 0.3;
        let v483 = smoothstep(0.3, 0.62, (@noise(m, wp.xz, 0.1639344, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y + v473)) * (1.0 - (smoothstep(0.42, 0.6, ((@noise(m, wp.xz, 0.4347826, 0.71, p.ddx_pos.xz, p.ddy_pos.xz).x * 0.7) + (v411 * 0.3))) * 0.85));
        let v488 = v408 + ((@noise(m, wp.xz, 0.05882353, 0.4, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.9);
        v238 = v238 * ((1.0 - (v465 * ((max((@fall(0.04, 0.2, v469) * v483), (((@fall(0.04, 0.17, abs((abs((abs(v488) - 2.7)) - 0.74))) * smoothstep(0.36, 0.66, (@noise(m, wp.xz, 0.1369863, 0.31, p.ddx_pos.xz, p.ddy_pos.xz).y + v473))) * 0.8) * (1.0 - v436))) * 0.36) + ((@fall(0.15, 0.5, v467) * v411) * 0.1)))) + ((v465 * (@fall(0.06, 0.2, abs((v469 - 0.36))) * v483)) * 0.12));
      }
      let v518 = p.dist < 70.0;
      if (v518) {
        let v521 = @fall(0.37, 0.43, @detail(m, wp.xz, 0.2439024, 0.53, p.ddx_pos.xz, p.ddy_pos.xz).z) * v239;
        v238 = v238 * (1.0 - ((v521 * @fall(25.0, 70.0, p.dist)) * 0.3));
      }
    }
    let v530 = (1.0 - abs(((vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x).z * 255.0) - 1.0))) + (v401 * 0.5);
    let v539 = v530 > 0.07;
    if (v539) {
      let v557 = v39 * ((smoothstep(0.7, 0.95, v28) * 0.7) + 0.3);
      v238 = mix(v238, (mix(mix(mix(vec3f(0.4423229, 0.2195197, 0.1061561), vec3f(0.5604992, 0.3586539, 0.1636407), (v257 * 0.75)), vec3f(0.1219857, 0.07805659, 0.07382777), (v268 * 0.75)), vec3f(0.4995053, 0.1219857, 0.05112205), (v308 * 0.75)) * ((v26 * 0.26) + 0.86)), (smoothstep(0.32, 0.68, (v530 + ((@noise(m, wp.xz, 0.1111111, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.5))) * v557));
    }
    let v560 = wp.y < 10.8;
    if (v560) {
      let v568 = @fall(8.5, 10.8, wp.y) * v39;
      v238 = mix(v238, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v26 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), v568);
    }
    let v577 = 1.0 - v239;
    let v581 = smoothstep(0.02, 0.2, v39);
    v241 = (max(@fall(0.84, 0.93, mix(v28, ng.y, 0.65)), (((@fall(0.85, 0.94, v28) * smoothstep(0.55, 0.7, ng.y)) * v577) * 0.9)) * v581) * smoothstep(0.05, 0.3, p.extra.z);
  }
  if (v50) {
    let v586 = ng.y > 0.55;
    if (v586) {
      let v590 = v239 * 0.62;
      let v592 = smoothstep(0.35, 0.6, @noise(m, wp.xz, 0.05882353, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).x);
      var v597 = vec4f(0.0);
      let v598 = p.dist < 170.0;
      if (v598) {
        let v595 = @fall(50.0, 170.0, p.dist);
        let v599 = @detail(m, wp.xz, 0.1428571, 0.13, p.ddx_pos.xz, p.ddy_pos.xz);
        let v611 = ((((((v599.y - 0.5) * 0.1) + ((@detail(m, wp.xz, 0.04347826, 0.57, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.1)) - (v599.x * 0.035)) * 2.4) * v595) * v39;
        v238 = v238 * ((v611 * smoothstep(0.55, 0.8, ng.y)) + 1.0);
        let v617 = @detail(m, wp.xz, 0.04761905, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v621 = abs(v617);
        let v629 = abs((ws_tex(m, $detail, (((wp.xz * 0.04761905) + 0.63) + vec2f(-0.003486302, 0.001961045)), (p.ddx_pos.xz * 0.04761905), (p.ddy_pos.xz * 0.04761905)).z - 0.5));
        v597 = (vec4f(smoothstep(0.06, 0.12, v617), smoothstep(0.06, 0.12, (v617 * -1.0)), max((v621 - v629), 0.0), max((v629 - v621), 0.0)) * ((v592 * 0.85) + 0.15)) * v595;
      }
      let v639 = v28 > 0.8;
      let v640 = p.dist < 420.0;
      let v641 = v639 && v640;
      if (v641) {
        let v644 = @detail(m, wp.xz, 0.125, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v648 = abs(v644);
        let v655 = abs((ws_tex(m, $detail, ((wp.xz * 0.125) + vec2f(-0.004357878, 0.002451306)), (p.ddx_pos.xz * 0.125), (p.ddy_pos.xz * 0.125)).z - 0.5));
        let v664 = (vec4f(smoothstep(0.06, 0.12, v644), smoothstep(0.06, 0.12, (v644 * -1.0)), max((v648 - v655), 0.0), max((v655 - v648), 0.0)) * ((v592 * 0.75) + 0.25)) + v597;
        let v666 = @detail(m, wp.xz, 0.1960784, 0.27, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v670 = abs(v666);
        let v678 = abs((ws_tex(m, $detail, (((wp.xz * 0.1960784) + 0.27) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.1960784), (p.ddy_pos.xz * 0.1960784)).z - 0.5));
        var v642 = v664 + (vec4f(smoothstep(0.06, 0.12, v666), smoothstep(0.06, 0.12, (v666 * -1.0)), max((v670 - v678), 0.0), max((v678 - v670), 0.0)) * v592);
        let v686 = @fall(14.0, 60.0, p.dist) * smoothstep(6.0, 11.0, p.dist);
        let v689 = v686 > 0.001;
        if (v689) {
          let v691 = @detail(m, wp.xz, 0.3703704, 0.41, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
          let v695 = abs(v691);
          let v703 = abs((ws_tex(m, $detail, (((wp.xz * 0.3703704) + 0.41) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.3703704), (p.ddy_pos.xz * 0.3703704)).z - 0.5));
          v642 = v642 + (vec4f(smoothstep(0.06, 0.12, v691), smoothstep(0.06, 0.12, (v691 * -1.0)), max((v695 - v703), 0.0), max((v703 - v695), 0.0)) * v686);
        }
        let v711 = v241 * 0.85;
        let v714 = ((1.0 - v590) * (1.0 - v711)) * v39;
        v642 = v642 * (((((v714 * smoothstep(0.8, 0.93, v28)) * smoothstep(0.55, 0.8, ng.y)) * max(((1.0 - (v268 * 0.7)) - (v308 * 0.75)), 0.0)) * 1.6) * @fall(252.0, 420.0, p.dist));
        let v729 = dot(v238, vec3f(0.3, 0.5, 0.2));
        let v733 = v238 * 1.22;
        let v734 = v239 * 0.75;
        let v736 = clamp(v642.x, 0.0, 1.0);
        v238 = mix(v238, mix(((vec3f(v729) * vec3f(1.12, 1.04, 0.96)) + 0.03), v733, v734), (v736 * 0.7));
        let v739 = clamp(v642.y, 0.0, 1.0);
        v238 = v238 * (1.0 - (v739 * 0.25));
        let v743 = clamp(v642.z, 0.0, 0.5);
        let v746 = clamp(v642.w, 0.0, 0.5);
        v238 = v238 * ((1.0 + (v743 * 0.9)) - (v746 * 0.9));
      }
    }
    let v752 = v39 * smoothstep(0.62, 0.86, v9.y);
    let v753 = 1.0 - v241;
    let v750 = v752 * v753;
    let v755 = @fall(12.0, 48.0, p.dist);
    let v757 = @fall(60.0, 190.0, p.dist);
    let v759 = v257 * v750;
    let v760 = v759 > 0.01;
    if (v760) {
      let v761 = v759;
      let v772 = (((wp.z + (sin((wp.x * 0.047)) * 2.4)) + (sin(((wp.x * 0.019) + 1.1)) * 4.0)) * 0.2173913) + (sin(((wp.x * 0.033) + (wp.z * 0.06))) * 0.3);
      let v780 = p.dist * 0.0016;
      let v784 = fract(v772) - 0.5;
      let v788 = abs((abs((v784 * 4.6)) - 0.74));
      let v799 = smoothstep(0.3, 0.48, ws_tex(m, $noise, vec2f((wp.x * 0.0212766), (floor(v772) * 0.37)), vec2f((p.ddx_pos.x * 0.0212766), 0.0), vec2f((p.ddy_pos.x * 0.0212766), 0.0)).y);
      v238 = v238 * @tint(vec3f(0.5, 0.42, 0.44), (((((@fall((v780 + 0.02), (v780 + 0.12), v788) * v799) * smoothstep(0.24, 0.5, @noise(m, wp.xz, 0.1886792, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y)) * v757) * v761) * 0.9));
      v238 = v238 * (((((@fall(0.03, 0.12, abs((v788 - 0.21))) * v799) * v755) * v761) * 0.34) + 1.0);
      let v818 = @detail(m, wp.xz, 0.2941176, 0.19, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
      let v823 = abs(v818);
      let v831 = ((smoothstep(0.32, 0.5, abs(v784)) * 0.8) + 0.2) * smoothstep(0.36, 0.6, @noise(m, wp.xz, 0.05263158, 0.4, p.ddx_pos.xz, p.ddy_pos.xz).x);
      v238 = mix(v238, mix(vec3f(0.183549, 0.1636407, 0.1975164), vec3f(0.6253447, 0.5356416, 0.4205079), step(0.0, v818)), ((((smoothstep(0.06, 0.12, v823) * v831) * v761) * v755) * 0.85));
      v238 = v238 * (1.0 - ((((max((abs((@detail(m, (wp.xz + vec2f(-0.01917466, 0.01078575)), 0.2941176, 0.19, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5)) - v823), 0.0) * v831) * v761) * v755) * 1.5));
    }
    let v849 = v268 * v750;
    let v850 = v849 > 0.01;
    if (v850) {
      let v851 = v849;
      v238 = v238 * (((((@detail(m, wp.xz, 0.02439024, 0.33, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.5) * v851) * v757) + 1.0);
      let v860 = smoothstep(0.5, 0.62, ((@noise(m, wp.xz, 0.9090909, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z * 0.6) + (@noise(m, wp.xz, 0.3703704, 0.4, p.ddx_pos.xz, p.ddy_pos.xz).y * 0.4)));
      v238 = v238 * @tint(vec3f(0.6, 0.55, 0.6), ((v860 * v851) * v755));
      let v871 = wp.xz - vec2f(-0.04357878, 0.02451306);
      v238 = v238 * ((((max((smoothstep(0.5, 0.62, ((@noise(m, v871, 0.9090909, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z * 0.6) + (@noise(m, v871, 0.3703704, 0.4, p.ddx_pos.xz, p.ddy_pos.xz).y * 0.4))) - v860), 0.0) * v851) * v755) * 0.5) + 1.0);
      let v885 = (smoothstep(0.4, 0.62, @noise(m, wp.xz, 0.07142857, 0.83, p.ddx_pos.xz, p.ddy_pos.xz).y) * 0.8) + 0.2;
      v238 = mix(v238, vec3f(0.666117, 0.5731589, 0.4534565), ((((smoothstep(0.05, 0.1, abs((@detail(m, wp.xz, 0.4761905, 0.27, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5))) * v885) * v851) * v755) * 0.8));
      v238 = mix(v238, vec3f(0.3992933, 0.3203815, 0.2758328), (((v885 * v851) * (1.0 - v755)) * 0.22));
    }
    let v904 = v308 * v750;
    let v905 = v904 > 0.01;
    if (v905) {
      let v907 = v239 * 0.8;
      let v906 = v904 * (1.0 - v907);
      let v910 = (dot(wp.xz, vec2f(0.83, 0.56)) + (@noise(m, wp.xz, 0.03225806, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y * 0.45)) + (@noise(m, wp.xz, 0.1754386, 0.3, p.ddx_pos.xz, p.ddy_pos.xz).x * 0.07);
      let v918 = fract((v910 * 5.2));
      let v921 = smoothstep(0.34, 0.52, @noise(m, wp.xz, 0.03448276, 0.66, p.ddx_pos.xz, p.ddy_pos.xz).y);
      let v930 = @fall(9.0, 30.0, p.dist);
      v238 = v238 * ((((((@fall(0.08, 0.45, v918) * smoothstep(0.0, 0.08, v918)) * 0.12) * v921) * v906) * v930) + 1.0);
      v238 = v238 * @tint(vec3f(0.84, 0.76, 0.8), ((((smoothstep(0.5, 0.88, v918) * @fall(0.9, 1.0, v918)) * v921) * v906) * v930));
      v238 = mix(v238, vec3f(0.6800203, 0.2427964, 0.09151835), ((smoothstep(0.45, 0.95, ((sin(((v910 * 0.55) + (@noise(m, wp.xz, 0.01408451, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x * 5.0))) * 0.5) + 0.5)) * v906) * 0.4));
      v238 = v238 * @tint(vec3f(0.82, 0.74, 0.76), ((((1.0 - v921) * smoothstep(0.42, 0.6, @noise(m, wp.xz, 0.4761905, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z)) * v906) * v757));
    }
  }
  let v962 = wp.y < 10.8;
  if (v962) {
    let v970 = 1.0 - v39;
    v238 = mix(v238, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v26 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), (@fall(8.5, 10.8, wp.y) * v970));
  }
  let v975 = v39 * 0.85;
  let v979 = normalize(mix(ng, v9.xyz, v975));
  var v980 = vec3f(0.0);
  let v984 = (v979.y * 0.5) + 0.5;
  var v982 = mix(vec3f(0.7, 0.31, 0.23), vec3f(0.62, 0.41, 0.54), ((v984 * v984) * ((v984 * -2.0) + 3.0)));
  var v990 = 0.0;
  var v993 = vec3f(1.0);
  let v995 = normalize(v9.xyz);
  let v997 = length((wp - eye));
  let v999 = smoothstep(45.0, 170.0, v997) * 0.4;
  let v1001 = normalize(mix(v979, v995, v999));
  let v994 = dot(v1001, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v1004 = dot(v979, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v1012 = @fall(0.5, 0.85, v979.y);
  v980 = ((vec3f(5.3, 3.1, 1.28) * v9.w) * mix(clamp((max(v1004, 0.0) / max(dot(v995, vec3f(-0.9800037, 0.1960007, -0.03430013)), 0.12)), 0.0, 2.0), 1.0, v999)) * v1012;
  v990 = smoothstep(-0.15, 0.8, v994);
  v982 = v982 * @tint(vec3f(0.48, 0.56, 0.78), (v1012 * @fall(-0.35, 0.25, v994)));
  let v1021 = @fall(80.0, 150.0, wp.y);
  v993 = @tint(vec3f(0.22, 0.62, 1.6), ((v1012 * @fall(-0.2, 0.45, v994)) * v1021));
  v982 = v982 * v993;
  let v1028 = normalize(mix(v979, v995, (v999 * 0.6)));
  let v1037 = vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x);
  let v1038 = v1037.w - 0.5;
  let v1025 = max(dot(v1028, vec3f(0.9, 0.12, 0.42)), (dot(v1028, vec3f(0.42, -0.1, 0.9)) * @fall(40.0, 60.0, length((wp.xz - vec2f(256.0, 186.0)))))) + (v1038 * 0.3);
  v980 = v980 + ((mix((vec3f(1.7, 1.25, 1.15) * smoothstep(0.44, 0.72, v1025)), vec3f(3.3, 2.3, 1.35), smoothstep(0.72, 0.98, v1025)) * ((v1038 * 1.1) + 1.0)) * ((v1012 * v1021) * smoothstep(0.0, 0.12, p.extra.z)));
  v982 = v982 * (((dot(v1001, vec3f(-0.2, 0.25, -0.95)) * v1012) * 0.6) + 1.0);
  let v1061 = (dot(v979, vec3f(-0.8197172, 0.3397925, 0.4610909)) * 0.5) + 0.5;
  var v1058 = mix(vec3f(0.34, 0.2, 0.36), vec3f(1.5, 0.76, 0.52), (v1061 * v1061));
  v1058 = mix(vec3f(0.24, 0.17, 0.38), vec3f(2.4, 1.36, 0.74), v990);
  let v1065 = smoothstep(0.0, 0.1, p.extra.z);
  let v1066 = 1.0 - p.extra.z;
  let v1070 = (((v1065 * v1066) * v1066) * 5.5) * v993;
  v1058 = v1058 * v1070;
  let v1075 = (dot(v979, vec3f(0.62, -0.45, 0.64)) * 0.5) + 0.5;
  let v1083 = v982 * (p.extra.z + ((v1065 * 0.5) * v1066));
  v980 = v980 + (((v1083 + vec3f(0.01, 0.009, 0.016)) + (mix(vec3f(0.05, 0.03, 0.13), vec3f(0.12, 0.095, 0.21), (v1075 * v1075)) * (1.0 - v1065))) * 1.8);
  v980 = v980 + v1058;
  let v1089 = vec3f(0.03637973, 0.01774621, 0.012866) * v993;
  v980 = v980 + v1089;
  var v1091 = vec3f(0.0);
  let v1092 = max(dot(v979, vec3f(-0.8443419, 0.2480254, 0.4749423)), 0.0) * smoothstep(0.0, 0.03, p.extra.z);
  let v1097 = v1092 > 0.0;
  if (v1097) {
    let v1116 = (wp.xz + (vec2f(-3.404255, 1.914894) * (700.0 - wp.y))) * 0.003846154;
    v1091 = (((((((vec3f(0.6, 0.7, 1.1) * mix(1.0, 0.45, smoothstep(0.5, 0.85, p.extra.z))) * (1.0 - p.sun)) * p.extra.w) + p.sun) * @tint(vec3f(0.22, 0.6, 1.5), ((@fall(0.15, 0.65, v1004) * @fall(0.35, 0.7, v979.y)) * v1021))) * vec3f(4.6895, 3.1295, 1.992)) * v1092) * (1.0 - (mix(0.22, smoothstep(0.52, 0.68, ws_tex(m, $cloud, ((vec2f(dot(v1116, vec2f(-0.8715755, 0.4902612)), dot(v1116, vec2f(-0.4902612, -0.8715755))) * vec2f(0.42, 0.6)) + vec2f((p.time * 0.006), 0.31)), vec2f(0.0), vec2f(0.0)).x), @fall(150.0, 240.0, v997)) * 0.5));
  }
  let v1131 = v238.xyz;
  let v1132 = v980 * v1037.x;
  let v1134 = (v1132 + p.col.rgb) + v1091;
  return v1131 * v1134;
}` },
  slabs: { textures: ["cloud","detail","noise","strata"], code: `fn @noise(m: MaterialRow, q: vec2f, s: f32, o: f32, x: vec2f, y: vec2f) -> vec4f { return ws_tex(m, $noise, q * s + o, x * s, y * s); }
fn @fall(a: f32, b: f32, x: f32) -> f32 { return 1.0 - smoothstep(a, b, x); }
fn @tint(c: vec3f, k: f32) -> vec3f { return (c - 1.0) * k + 1.0; }
fn @detail(m: MaterialRow, q: vec2f, s: f32, o: f32, x: vec2f, y: vec2f) -> vec4f { return ws_tex(m, $detail, q * s + o, x * s, y * s); }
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
  v39 = smoothstep(0.5, 0.9, (((v28 + (v40 * 0.16)) + (v43 * 0.3)) + ((v6 - 0.5) * 0.24)));
  let v51 = v39 > 0.001;
  let v50 = select(0.0, 1.0, v51);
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
  if (v50) {
    var v242 = mix(vec3f(0.2673581, 0.1390225, 0.1165758), vec3f(0.4995053, 0.183549, 0.07382777), smoothstep(40.0, 105.0, wp.y));
    v242 = mix(v242, vec3f(0.4995053, 0.1701384, 0.07805659), smoothstep(170.0, 235.0, wp.y));
    v242 = mix(v242, vec3f(0.4205079, 0.2309981, 0.1332085), smoothstep(290.0, 350.0, wp.y));
    let v249 = ((@noise(m, wp.xz, 0.01886792, 0.29, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.36) + ((@noise(m, wp.xz, 0.09090909, 0.61, p.ddx_pos.xz, p.ddy_pos.xz).x - 0.5) * 0.1);
    let v266 = step(200.0, wp.y);
    let v288 = @fall(0.82, 1.0, (length(vec2f(((wp.x - 442.0) * 0.01190476), ((wp.z - 48.0) * 0.01351351))) + v249)) * v266;
    let v298 = @fall(0.82, 1.0, (length(vec2f(((wp.x - 428.0) * 0.01351351), ((wp.z - 250.0) * 0.01923077))) + v249)) * v266;
    let v320 = smoothstep(296.0, 312.0, wp.y) * smoothstep(330.0, 372.0, (wp.z + (v249 * 90.0)));
    let v326 = @fall(30.0, 38.0, wp.y) * smoothstep(0.12, 0.3, p.extra.z);
    let v331 = mix(v242, vec3f(0.5604992, 0.2195197, 0.1275298), (v288 * 0.9));
    v242 = mix(mix(mix(v331, vec3f(0.1767743, 0.06972708, 0.02775528), (v298 * 0.9)), vec3f(0.2427964, 0.1975164, 0.1636407), (v326 * 0.9)), vec3f(0.4761773, 0.3203815, 0.2047101), (v320 * 0.9));
    let v338 = v242 * vec3f(0.84, 0.62, 0.5);
    v242 = mix(v242, v338, ((smoothstep(0.42, 0.66, @noise(m, wp.xz, 0.008333333, 0.37, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.45) * @fall(2500.0, 8000.0, p.dist)));
    let v345 = v242 * vec3f(1.14, 1.1, 1.02);
    v242 = mix(v242, v345, (@fall(0.3, 0.55, @noise(m, wp.xz, 0.003225806, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.55));
    v242 = v242 * vec3f(0.776, 0.752, 0.776);
    v242 = v242 * (((mix(0.5, v6, @fall(900.0, 3000.0, p.dist)) * 0.16) + (mix(0.5, v26, @fall(90.0, 360.0, p.dist)) * 0.14)) + 0.86);
    v242 = v242 * @tint(vec3f(0.72, 0.62, 0.58), (((smoothstep(0.42, 0.68, @noise(m, wp.xz, 0.02702703, 0.71, p.ddx_pos.xz, p.ddy_pos.xz).y) * 0.6) * @fall(800.0, 2600.0, p.dist)) + ((smoothstep(0.46, 0.64, @noise(m, wp.xz, 0.08, 0.23, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.4) * @fall(280.0, 900.0, p.dist))));
    v242 = v242 * ((mix(0.5, @detail(m, wp.xz, 0.02631579, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y, @fall(700.0, 2400.0, p.dist)) * 0.12) + 0.94);
    let v379 = mix(v242, v69, 0.85);
    v242 = mix(v242, v379, @fall(0.78, 0.97, v28));
    v238 = mix(v69, v242, v39);
    let v387 = (1.0 - abs(((vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x).z * 255.0) - 1.0))) + ((v26 - 0.5) * 0.5);
    let v397 = v387 > 0.07;
    if (v397) {
      let v417 = v39 * ((smoothstep(0.7, 0.95, v28) * 0.7) + 0.3);
      v238 = mix(v238, (mix(mix(mix(mix(vec3f(0.4423229, 0.2195197, 0.1061561), vec3f(0.5604992, 0.2195197, 0.1275298), (v288 * 0.75)), vec3f(0.1767743, 0.06972708, 0.02775528), (v298 * 0.75)), vec3f(0.2427964, 0.1975164, 0.1636407), (v326 * 0.75)), vec3f(0.4761773, 0.3203815, 0.2047101), (v320 * 0.75)) * ((v26 * 0.26) + 0.86)), (smoothstep(0.32, 0.68, (v387 + ((@noise(m, wp.xz, 0.1111111, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.5))) * v417));
    }
    let v420 = wp.y < 10.8;
    if (v420) {
      let v428 = @fall(8.5, 10.8, wp.y) * v39;
      v238 = mix(v238, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v26 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), v428);
    }
    let v439 = smoothstep(0.02, 0.2, v39);
    v241 = (max(@fall(0.84, 0.93, mix(v28, ng.y, 0.65)), ((@fall(0.85, 0.94, v28) * smoothstep(0.55, 0.7, ng.y)) * 0.9)) * v439) * smoothstep(0.05, 0.3, p.extra.z);
  }
  if (v50) {
    let v444 = ng.y > 0.55;
    if (v444) {
      let v448 = smoothstep(0.35, 0.6, @noise(m, wp.xz, 0.05882353, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).x);
      var v453 = vec4f(0.0);
      let v454 = p.dist < 170.0;
      if (v454) {
        let v451 = @fall(50.0, 170.0, p.dist);
        let v455 = @detail(m, wp.xz, 0.1428571, 0.13, p.ddx_pos.xz, p.ddy_pos.xz);
        let v467 = ((((((v455.y - 0.5) * 0.1) + ((@detail(m, wp.xz, 0.04347826, 0.57, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.1)) - (v455.x * 0.035)) * 2.4) * v451) * v39;
        v238 = v238 * ((v467 * smoothstep(0.55, 0.8, ng.y)) + 1.0);
        let v473 = @detail(m, wp.xz, 0.04761905, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v477 = abs(v473);
        let v485 = abs((ws_tex(m, $detail, (((wp.xz * 0.04761905) + 0.63) + vec2f(-0.003486302, 0.001961045)), (p.ddx_pos.xz * 0.04761905), (p.ddy_pos.xz * 0.04761905)).z - 0.5));
        v453 = (vec4f(smoothstep(0.06, 0.12, v473), smoothstep(0.06, 0.12, (v473 * -1.0)), max((v477 - v485), 0.0), max((v485 - v477), 0.0)) * ((v448 * 0.85) + 0.15)) * v451;
      }
      let v495 = v28 > 0.8;
      let v496 = p.dist < 420.0;
      let v497 = v495 && v496;
      if (v497) {
        let v500 = @detail(m, wp.xz, 0.125, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v504 = abs(v500);
        let v511 = abs((ws_tex(m, $detail, ((wp.xz * 0.125) + vec2f(-0.004357878, 0.002451306)), (p.ddx_pos.xz * 0.125), (p.ddy_pos.xz * 0.125)).z - 0.5));
        let v520 = (vec4f(smoothstep(0.06, 0.12, v500), smoothstep(0.06, 0.12, (v500 * -1.0)), max((v504 - v511), 0.0), max((v511 - v504), 0.0)) * ((v448 * 0.75) + 0.25)) + v453;
        let v522 = @detail(m, wp.xz, 0.1960784, 0.27, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v526 = abs(v522);
        let v534 = abs((ws_tex(m, $detail, (((wp.xz * 0.1960784) + 0.27) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.1960784), (p.ddy_pos.xz * 0.1960784)).z - 0.5));
        var v498 = v520 + (vec4f(smoothstep(0.06, 0.12, v522), smoothstep(0.06, 0.12, (v522 * -1.0)), max((v526 - v534), 0.0), max((v534 - v526), 0.0)) * v448);
        let v542 = @fall(14.0, 60.0, p.dist) * smoothstep(6.0, 11.0, p.dist);
        let v545 = v542 > 0.001;
        if (v545) {
          let v547 = @detail(m, wp.xz, 0.3703704, 0.41, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
          let v551 = abs(v547);
          let v559 = abs((ws_tex(m, $detail, (((wp.xz * 0.3703704) + 0.41) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.3703704), (p.ddy_pos.xz * 0.3703704)).z - 0.5));
          v498 = v498 + (vec4f(smoothstep(0.06, 0.12, v547), smoothstep(0.06, 0.12, (v547 * -1.0)), max((v551 - v559), 0.0), max((v559 - v551), 0.0)) * v542);
        }
        let v567 = v241 * 0.85;
        let v569 = (1.0 - v567) * v39;
        v498 = v498 * (((((v569 * smoothstep(0.8, 0.93, v28)) * smoothstep(0.55, 0.8, ng.y)) * max((((1.0 - (v288 * 0.95)) - (v298 * 0.85)) - (v320 * 0.6)), 0.0)) * 1.6) * @fall(252.0, 420.0, p.dist));
        let v586 = dot(v238, vec3f(0.3, 0.5, 0.2));
        let v590 = clamp(v498.x, 0.0, 1.0);
        v238 = mix(v238, ((vec3f(v586) * vec3f(1.12, 1.04, 0.96)) + 0.03), (v590 * 0.7));
        let v593 = clamp(v498.y, 0.0, 1.0);
        v238 = v238 * (1.0 - (v593 * 0.25));
        let v597 = clamp(v498.z, 0.0, 0.5);
        let v600 = clamp(v498.w, 0.0, 0.5);
        v238 = v238 * ((1.0 + (v597 * 0.9)) - (v600 * 0.9));
      }
    }
    let v606 = v39 * smoothstep(0.62, 0.86, v9.y);
    let v607 = 1.0 - v241;
    let v604 = v606 * v607;
    let v609 = @fall(12.0, 48.0, p.dist);
    let v611 = @fall(60.0, 190.0, p.dist);
    let v613 = v288 * v604;
    let v614 = v613 > 0.01;
    if (v614) {
      let v615 = v613;
      let v616 = step(0.5, @noise(m, wp.xz, 0.02564103, 0.47, p.ddx_pos.xz, p.ddy_pos.xz).y);
      let v619 = wp.xz - vec2f(442.0, 48.0);
      let v622 = mix(0.5, 1.25, v616);
      let v621 = dot(v619, vec2f(cos(v622), sin(v622))) + ((sin(((v619.x * 0.071) + (sin((v619.y * 0.043)) * 1.3))) * 2.6) + (sin((((v619.y * 0.093) + (v619.x * 0.031)) + (v616 * 2.0))) * 1.5));
      v238 = mix(v238, mix(vec3f(0.4534565, 0.1390225, 0.08690125), vec3f(0.6800203, 0.3586539, 0.2047101), smoothstep(0.15, 0.85, ((((sin((v621 * 0.62)) * 0.6) + (sin(((v621 * 0.23) + 1.3)) * 0.4)) * 0.5) + 0.5))), (v615 * ((v611 * 0.3) + 0.3)));
      let v659 = fract(((v621 * 1.55) + (@noise(m, wp.xz, 0.09090909, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y * 0.9)));
      let v665 = ((smoothstep(0.34, 0.6, @noise(m, wp.xz, 0.05882353, 0.23, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.85) + 0.15) * v609;
      v238 = v238 * (1.0 + (((@fall(0.0, 0.16, v659) * v665) * 0.24) * v615));
      v238 = v238 * @tint(vec3f(0.72, 0.62, 0.68), ((smoothstep(0.7, 0.95, v659) * v665) * v615));
      v238 = mix(v238, vec3f(0.6253447, 0.2844521, 0.1275298), ((smoothstep(0.62, 0.7, @noise(m, wp.xz, 0.04347826, 0.55, p.ddx_pos.xz, p.ddy_pos.xz).y) * v615) * 0.85));
    }
    let v687 = v298 * v604;
    let v688 = v687 > 0.01;
    if (v688) {
      let v689 = v687;
      v238 = v238 * @tint(vec3f(0.6, 0.55, 0.56), (smoothstep(0.5, 0.64, @noise(m, wp.xz, 0.04761905, 0.77, p.ddx_pos.xz, p.ddy_pos.xz).y) * v689));
      let v698 = smoothstep(0.42, 0.62, @noise(m, wp.xz, 0.07692308, 0.05, p.ddx_pos.xz, p.ddy_pos.xz).x);
      var v701 = 0.0;
      let v702 = wp.xz * 5.882353;
      let v704 = fract((sin(dot(floor(v702), vec2f(39.346, 11.135))) * 24634.63));
      let v710 = (fract(v702) - ((fract((v704 * 3.7)) * 0.3) + 0.35)) * 0.17;
      let v719 = (p.dist * 0.0006) + 0.0024;
      let v720 = v719 * 2.0;
      let v722 = (v704 * 1.5) + 0.4;
      let v723 = cos(v722);
      let v725 = sin(v722);
      v701 = (@fall(v719, v720, abs((((v710.y * v723) - (v710.x * v725)) + ((v704 - 0.5) * 0.08)))) * @fall(0.0442, 0.0578, abs(((v710.x * v723) + (v710.y * v725))))) * step(0.4, fract((v704 * 9.1)));
      let v743 = (wp.xz * 4.347826) + 6.85;
      let v746 = fract((sin(dot(floor(v743), vec2f(39.346, 11.135))) * 24634.63));
      let v752 = (fract(v743) - ((fract((v746 * 3.7)) * 0.3) + 0.35)) * 0.23;
      let v761 = (v746 * 1.5) + 1.7;
      let v762 = cos(v761);
      let v764 = sin(v761);
      v701 = max(v701, ((@fall(v719, v720, abs((((v752.y * v762) - (v752.x * v764)) + ((v746 - 0.5) * 0.08)))) * @fall(0.0598, 0.0782, abs(((v752.x * v762) + (v752.y * v764))))) * step(0.4, fract((v746 * 9.1)))));
      let v783 = (wp.xz * 3.448276) + 12.33;
      let v786 = fract((sin(dot(floor(v783), vec2f(39.346, 11.135))) * 24634.63));
      let v792 = (fract(v783) - ((fract((v786 * 3.7)) * 0.3) + 0.35)) * 0.29;
      let v801 = (v786 * 1.5) + 2.6;
      let v802 = cos(v801);
      let v804 = sin(v801);
      v701 = max(v701, ((@fall(v719, v720, abs((((v792.y * v802) - (v792.x * v804)) + ((v786 - 0.5) * 0.08)))) * @fall(0.0754, 0.0986, abs(((v792.x * v802) + (v792.y * v804))))) * step(0.4, fract((v786 * 9.1)))));
      let v823 = (wp.xz * 4.761905) + 17.81;
      let v826 = fract((sin(dot(floor(v823), vec2f(39.346, 11.135))) * 24634.63));
      let v832 = (fract(v823) - ((fract((v826 * 3.7)) * 0.3) + 0.35)) * 0.21;
      let v841 = (v826 * 1.5) + 3.4;
      let v842 = cos(v841);
      let v844 = sin(v841);
      v701 = max(v701, ((@fall(v719, v720, abs((((v832.y * v842) - (v832.x * v844)) + ((v826 - 0.5) * 0.08)))) * @fall(0.0546, 0.0714, abs(((v832.x * v842) + (v832.y * v844))))) * step(0.4, fract((v826 * 9.1)))));
      let v863 = v701 * v698;
      let v865 = @fall(7.0, 24.0, p.dist);
      v238 = mix(v238, vec3f(0.7667436, 0.4647411, 0.1165758), (((v863 * v689) * v865) * 0.9));
      v238 = mix(v238, vec3f(0.5234432, 0.2758328, 0.07382777), (((v698 * v689) * (1.0 - (v865 * 0.65))) * 0.4));
    }
    let v875 = v320 * v604;
    let v876 = v875 > 0.01;
    if (v876) {
      let v877 = v875;
      let v878 = (wp.xz + ((@noise(m, wp.xz, 0.1111111, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).xy - 0.5) * 0.8)) * 0.04;
      let v885 = p.ddx_pos.xz * 0.04;
      let v886 = p.ddy_pos.xz * 0.04;
      let v884 = ws_tex(m, $detail, v878, v885, v886);
      let v888 = smoothstep(0.4, 0.58, @noise(m, wp.xz, 0.03030303, 0.07, p.ddx_pos.xz, p.ddy_pos.xz).y);
      v238 = v238 * ((((((v884.y - 0.5) * 0.3) * v888) * v877) * v611) + 1.0);
      v238 = v238 * @tint(vec3f(0.62, 0.55, 0.6), (((smoothstep(0.55, 0.95, v884.x) * v888) * v877) * v611));
      v238 = v238 * (((((max((ws_tex(m, $detail, (v878 + vec2f(-0.001394521, 0.000784418)), v885, v886).x - v884.x), 0.0) * v888) * v877) * v609) * 0.3) + 1.0);
      v238 = mix(v238, vec3f(0.2508402, 0.2758328, 0.1636407), (((((smoothstep(0.62, 0.72, @noise(m, wp.xz, 0.5882353, 0.4, p.ddx_pos.xz, p.ddy_pos.xz).y) * smoothstep(0.5, 0.62, @noise(m, wp.xz, 0.08333333, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x)) * v888) * v877) * v611) * 0.6));
      let v924 = 1.0 - v888;
      v238 = mix(v238, vec3f(0.3992933, 0.1636407, 0.05112205), ((v924 * v877) * 0.6));
      let v961 = (((smoothstep(0.52, 0.7, ws_tex(m, $noise, vec2f((((wp.x * 0.8) + (wp.z * 0.6)) * 2.0), (((wp.z * 0.8) - (wp.x * 0.6)) * 0.3225806)), vec2f((((p.ddx_pos.x * 0.8) + (p.ddx_pos.z * 0.6)) * 2.0), (((p.ddx_pos.z * 0.8) - (p.ddx_pos.x * 0.6)) * 0.3225806)), vec2f((((p.ddy_pos.x * 0.8) + (p.ddy_pos.z * 0.6)) * 2.0), (((p.ddy_pos.z * 0.8) - (p.ddy_pos.x * 0.6)) * 0.3225806))).z) * v924) * v877) * v609) * 0.7;
      v238 = v238 * @tint(vec3f(0.72, 0.58, 0.54), v961);
    }
    let v964 = v326 * v604;
    let v965 = v964 > 0.01;
    if (v965) {
      let v966 = v964;
      let v973 = (wp.xz + ((@noise(m, wp.xz, 0.1428571, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).xy - 0.5) * 0.5)) * 0.07407407;
      let v980 = p.ddx_pos.xz * 0.07407407;
      let v981 = p.ddy_pos.xz * 0.07407407;
      let v979 = ws_tex(m, $detail, v973, v980, v981);
      let v983 = smoothstep(0.36, 0.52, @noise(m, wp.xz, 0.03225806, 0.21, p.ddx_pos.xz, p.ddy_pos.xz).y);
      v238 = v238 * (((((v979.y - 0.5) * 0.3) * v966) * v611) + 1.0);
      v238 = v238 * @tint(vec3f(0.34, 0.3, 0.36), (((smoothstep(0.25, 0.75, v979.x) * v983) * v966) * v609));
      v238 = v238 * (((((max((ws_tex(m, $detail, (v973 + vec2f(-0.003486302, 0.001961045)), v980, v981).x - v979.x), 0.0) * v983) * v966) * v609) * 0.35) + 1.0);
      v238 = v238 * @tint(vec3f(0.5, 0.5, 0.58), (@fall(9.4, 13.7, (wp.y + ((@noise(m, wp.xz, 0.05882353, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x - 0.5) * 3.0))) * v966));
      let v1016 = @detail(m, wp.xz, 0.1612903, 0.44, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
      v238 = mix(v238, mix(vec3f(0.08690125, 0.1061561, 0.1636407), vec3f(0.3992933, 0.4205079, 0.4647411), step(0.0, v1016)), ((((smoothstep(0.05, 0.11, abs(v1016)) * smoothstep(0.5, 0.62, @noise(m, wp.xz, 0.06666667, 0.9, p.ddx_pos.xz, p.ddy_pos.xz).x)) * v966) * v611) * 0.85));
    }
  }
  let v1028 = wp.y < 10.8;
  if (v1028) {
    let v1036 = 1.0 - v39;
    v238 = mix(v238, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v26 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), (@fall(8.5, 10.8, wp.y) * v1036));
  }
  let v1042 = v39 * 0.85;
  let v1046 = normalize(mix(ng, v9.xyz, v1042));
  var v1047 = vec3f(0.0);
  let v1051 = (v1046.y * 0.5) + 0.5;
  var v1049 = mix(vec3f(0.7, 0.31, 0.23), vec3f(0.62, 0.41, 0.54), ((v1051 * v1051) * ((v1051 * -2.0) + 3.0)));
  var v1057 = 0.0;
  var v1060 = vec3f(1.0);
  let v1062 = normalize(v9.xyz);
  let v1064 = length((wp - eye));
  let v1066 = smoothstep(45.0, 170.0, v1064) * 0.4;
  let v1068 = normalize(mix(v1046, v1062, v1066));
  let v1061 = dot(v1068, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v1071 = dot(v1046, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v1079 = @fall(0.5, 0.85, v1046.y);
  v1047 = ((vec3f(5.3, 3.1, 1.28) * v9.w) * mix(clamp((max(v1071, 0.0) / max(dot(v1062, vec3f(-0.9800037, 0.1960007, -0.03430013)), 0.12)), 0.0, 2.0), 1.0, v1066)) * v1079;
  v1057 = smoothstep(-0.15, 0.8, v1061);
  v1049 = v1049 * @tint(vec3f(0.48, 0.56, 0.78), (v1079 * @fall(-0.35, 0.25, v1061)));
  let v1088 = @fall(80.0, 150.0, wp.y);
  v1060 = @tint(vec3f(0.22, 0.62, 1.6), ((v1079 * @fall(-0.2, 0.45, v1061)) * v1088));
  v1049 = v1049 * v1060;
  let v1095 = normalize(mix(v1046, v1062, (v1066 * 0.6)));
  let v1104 = vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x);
  let v1105 = v1104.w - 0.5;
  let v1092 = max(dot(v1095, vec3f(0.9, 0.12, 0.42)), (dot(v1095, vec3f(0.42, -0.1, 0.9)) * @fall(40.0, 60.0, length((wp.xz - vec2f(256.0, 186.0)))))) + (v1105 * 0.3);
  v1047 = v1047 + ((mix((vec3f(1.7, 1.25, 1.15) * smoothstep(0.44, 0.72, v1092)), vec3f(3.3, 2.3, 1.35), smoothstep(0.72, 0.98, v1092)) * ((v1105 * 1.1) + 1.0)) * ((v1079 * v1088) * smoothstep(0.0, 0.12, p.extra.z)));
  v1049 = v1049 * (((dot(v1068, vec3f(-0.2, 0.25, -0.95)) * v1079) * 0.6) + 1.0);
  let v1128 = (dot(v1046, vec3f(-0.8197172, 0.3397925, 0.4610909)) * 0.5) + 0.5;
  var v1125 = mix(vec3f(0.34, 0.2, 0.36), vec3f(1.5, 0.76, 0.52), (v1128 * v1128));
  v1125 = mix(vec3f(0.24, 0.17, 0.38), vec3f(2.4, 1.36, 0.74), v1057);
  let v1132 = smoothstep(0.0, 0.1, p.extra.z);
  let v1133 = 1.0 - p.extra.z;
  let v1137 = (((v1132 * v1133) * v1133) * 5.5) * v1060;
  v1125 = v1125 * v1137;
  let v1142 = (dot(v1046, vec3f(0.62, -0.45, 0.64)) * 0.5) + 0.5;
  let v1150 = v1049 * (p.extra.z + ((v1132 * 0.5) * v1133));
  v1047 = v1047 + (((v1150 + vec3f(0.01, 0.009, 0.016)) + (mix(vec3f(0.05, 0.03, 0.13), vec3f(0.12, 0.095, 0.21), (v1142 * v1142)) * (1.0 - v1132))) * 1.8);
  v1047 = v1047 + v1125;
  let v1156 = vec3f(0.03637973, 0.01774621, 0.012866) * v1060;
  v1047 = v1047 + v1156;
  var v1158 = vec3f(0.0);
  let v1159 = max(dot(v1046, vec3f(-0.8443419, 0.2480254, 0.4749423)), 0.0) * smoothstep(0.0, 0.03, p.extra.z);
  let v1164 = v1159 > 0.0;
  if (v1164) {
    let v1183 = (wp.xz + (vec2f(-3.404255, 1.914894) * (700.0 - wp.y))) * 0.003846154;
    v1158 = (((((((vec3f(0.6, 0.7, 1.1) * mix(1.0, 0.45, smoothstep(0.5, 0.85, p.extra.z))) * (1.0 - p.sun)) * p.extra.w) + p.sun) * @tint(vec3f(0.22, 0.6, 1.5), ((@fall(0.15, 0.65, v1071) * @fall(0.35, 0.7, v1046.y)) * v1088))) * vec3f(4.6895, 3.1295, 1.992)) * v1159) * (1.0 - (mix(0.22, smoothstep(0.52, 0.68, ws_tex(m, $cloud, ((vec2f(dot(v1183, vec2f(-0.8715755, 0.4902612)), dot(v1183, vec2f(-0.4902612, -0.8715755))) * vec2f(0.42, 0.6)) + vec2f((p.time * 0.006), 0.31)), vec2f(0.0), vec2f(0.0)).x), @fall(150.0, 240.0, v1064)) * 0.5));
  }
  let v1198 = v238.xyz;
  let v1199 = v1047 * v1104.x;
  let v1201 = (v1199 + p.col.rgb) + v1158;
  return v1198 * v1201;
}` },
  street: { textures: ["cloud","detail","noise","strata"], code: `fn @noise(m: MaterialRow, q: vec2f, s: f32, o: f32, x: vec2f, y: vec2f) -> vec4f { return ws_tex(m, $noise, q * s + o, x * s, y * s); }
fn @fall(a: f32, b: f32, x: f32) -> f32 { return 1.0 - smoothstep(a, b, x); }
fn @tint(c: vec3f, k: f32) -> vec3f { return (c - 1.0) * k + 1.0; }
fn @detail(m: MaterialRow, q: vec2f, s: f32, o: f32, x: vec2f, y: vec2f) -> vec4f { return ws_tex(m, $detail, q * s + o, x * s, y * s); }
struct @dice_out { a: f32 }
fn @dice(m: MaterialRow, a0: vec2f, a1: f32) -> @dice_out {
  let v0 = fract((vec3f(a0.x, a0.y, (a1 + 930.0)) * vec3f(0.1031, 0.103, 0.0973)));
  let v5 = v0 + dot(v0, (v0.yzx + 33.33));
  return @dice_out(fract(((v5.x + v5.y) * v5.z)));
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
  v39 = smoothstep(0.5, 0.9, (((v28 + (v40 * 0.16)) + (v43 * 0.3)) + ((v6 - 0.5) * 0.24)));
  let v51 = v39 > 0.001;
  let v50 = select(0.0, 1.0, v51);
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
    v69 = mix(v69, vec3f(0.4534565, 0.2427964, 0.1390225), ((@fall((v117 - 0.5), (v117 + 0.12), ((v53 - 110.5) + v108)) * smoothstep(0.35, 1.3, v116)) * 0.72));
    let v144 = fract(((((v53 + (sin((v8 * 0.04347826)) * 1.3)) + ((ws_tex(m, $noise, vec2f((v8 * 0.004761905), 0.43), vec2f((v19 * 0.004761905), 0.0), vec2f((v22 * 0.004761905), 0.0)).y - 0.5) * 9.0)) + (v107 * 1.1)) * 0.0212766));
    v69 = mix(v69, mix(vec3f(0.2348953, 0.08241421, 0.09151835), vec3f(0.5234432, 0.183549, 0.04455263), (smoothstep(0.36, 0.366, v144) * @fall(0.43, 0.436, v144))), ((smoothstep(0.3, 0.306, v144) * @fall(0.5, 0.506, v144)) * 0.62));
    v69 = v69 * @tint(mix(vec3f(1.14, 1.12, 0.84), vec3f(0.84, 0.74, 1.12), smoothstep(0.2, 0.8, v98.w)), 0.75);
    v69 = v69 * ((v107 * 0.405) + 1.0);
    v69 = v69 * (1.0 - (smoothstep(0.56, 0.78, ws_tex(m, $noise, (vec2f(v83, wp.y) * vec2f(0.04347826, 0.01111111)), (vec2f(v88, p.ddx_pos.y) * vec2f(0.04347826, 0.01111111)), (vec2f(v92, p.ddy_pos.y) * vec2f(0.04347826, 0.01111111))).y) * 0.22));
    v69 = v69 * ((v18 * 0.28) + 0.86);
  }
  var v214 = v69;
  let v223 = (smoothstep(20.0, 27.0, wp.z) * @fall(112.0, 118.0, wp.z)) * @fall(8.5, 10.5, abs((wp.x - 228.0)));
  let v226 = step(abs((wp.y - 250.5)), 3.0);
  if (v50) {
    var v229 = vec3f(0.4995053, 0.183549, 0.07382777);
    v229 = mix(vec3f(0.4995053, 0.183549, 0.07382777), vec3f(0.4995053, 0.1701384, 0.07805659), smoothstep(170.0, 235.0, wp.y));
    v229 = mix(v229, vec3f(0.4205079, 0.2309981, 0.1332085), smoothstep(290.0, 350.0, wp.y));
    let v312 = v229 * vec3f(0.84, 0.62, 0.5);
    v229 = mix(v229, v312, ((smoothstep(0.42, 0.66, @noise(m, wp.xz, 0.008333333, 0.37, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.45) * @fall(2500.0, 8000.0, p.dist)));
    let v319 = v229 * vec3f(1.14, 1.1, 1.02);
    v229 = mix(v229, v319, (@fall(0.3, 0.55, @noise(m, wp.xz, 0.003225806, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.55));
    v229 = v229 * vec3f(0.776, 0.752, 0.776);
    v229 = v229 * (((mix(0.5, v6, @fall(900.0, 3000.0, p.dist)) * 0.16) + (mix(0.5, v26, @fall(90.0, 360.0, p.dist)) * 0.14)) + 0.86);
    v229 = v229 * @tint(vec3f(0.72, 0.62, 0.58), (((smoothstep(0.42, 0.68, @noise(m, wp.xz, 0.02702703, 0.71, p.ddx_pos.xz, p.ddy_pos.xz).y) * 0.6) * @fall(800.0, 2600.0, p.dist)) + ((smoothstep(0.46, 0.64, @noise(m, wp.xz, 0.08, 0.23, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.4) * @fall(280.0, 900.0, p.dist))));
    v229 = v229 * ((mix(0.5, @detail(m, wp.xz, 0.02631579, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y, @fall(700.0, 2400.0, p.dist)) * 0.12) + 0.94);
    let v353 = mix(v229, v69, 0.85);
    v229 = mix(v229, v353, @fall(0.78, 0.97, v28));
    v214 = mix(v69, v229, v39);
    let v365 = (1.0 - abs(((vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x).z * 255.0) - 1.0))) + ((v26 - 0.5) * 0.5);
    let v375 = v365 > 0.07;
    if (v375) {
      let v387 = v39 * ((smoothstep(0.7, 0.95, v28) * 0.7) + 0.3);
      v214 = mix(v214, (vec3f(0.4423229, 0.2195197, 0.1061561) * ((v26 * 0.26) + 0.86)), (smoothstep(0.32, 0.68, (v365 + ((@noise(m, wp.xz, 0.1111111, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.5))) * v387));
    }
  }
  if (v50) {
    let v404 = ng.y > 0.55;
    if (v404) {
      let v414 = p.dist < 170.0;
      if (v414) {
        let v415 = @detail(m, wp.xz, 0.1428571, 0.13, p.ddx_pos.xz, p.ddy_pos.xz);
        let v427 = ((((((v415.y - 0.5) * 0.1) + ((@detail(m, wp.xz, 0.04347826, 0.57, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.1)) - (v415.x * 0.035)) * 2.4) * @fall(50.0, 170.0, p.dist)) * v39;
        v214 = v214 * ((v427 * smoothstep(0.55, 0.8, ng.y)) + 1.0);
      }
    }
  }
  let v466 = (v223 * v226) > 0.004;
  if (v466) {
    var v467 = v214;
    let v468 = v223 * v226;
    v467 = v467 * @tint(vec3f(1.4, 1.06, 0.76), v468);
    let v481 = wp.x - (((228.53 + (smoothstep(46.64, 54.4, wp.z) * -3.3)) + (smoothstep(54.4, 66.0, wp.z) * 1.7)) + (smoothstep(66.0, 88.0, wp.z) * -2.65));
    let v484 = clamp(((wp.z - 46.64) * 0.128866), 0.0, 1.0);
    let v490 = clamp(((wp.z - 54.4) * 0.0862069), 0.0, 1.0);
    let v497 = clamp(((wp.z - 66.0) * 0.04545455), 0.0, 1.0);
    let v501 = (((v484 * (1.0 - v484)) * -2.551546) + ((v490 * (1.0 - v490)) * 0.8793103)) + ((v497 * (1.0 - v497)) * -0.7227273);
    let v504 = sqrt(((v501 * v501) + 1.0));
    let v471 = v481 / v504;
    let v506 = (v471 - mix(-0.7, 0.7, step(0.0, v471))) + ((@noise(m, wp.xz, 0.2702703, 0.31, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.075);
    let v524 = v506 * 10.30928;
    let v546 = vec3f(@fall(0.035, 0.093, abs(v506)), (@fall(0.009, 0.055, abs((v506 - 0.105))) + (@fall(0.0, 0.043, abs((v506 + 0.125))) * 0.28)), ((v524 * exp(((v524 * v524) * -1.0))) * -1.0)) * (((((smoothstep(0.36, 0.57, ws_tex(m, $noise, vec2f((wp.z * 0.02702703), 0.13), vec2f((p.ddx_pos.z * 0.02702703), 0.0), vec2f((p.ddy_pos.z * 0.02702703), 0.0)).x) * 0.34) + 0.66) * smoothstep(24.0, 31.0, wp.z)) * @fall(95.0, 97.0, wp.z)) * v468);
    v467 = v467 * ((1.0 - (v546.x * 0.36)) + (v546.y * 0.37));
    v467 = v467 * (vec3f(1.0) - (vec3f(0.02, 0.06, 0.0) * v546.x));
    let v555 = wp.z - 49.14;
    let v557 = abs(v555) < 1.0;
    let v560 = abs((wp.x - 227.0)) < 1.5;
    let v561 = v557 && v560;
    if (v561) {
      let v562 = ws_tex(m, $noise, (wp.xz * 0.6756757), vec2f(0.00390625, 0.0), vec2f(0.0, 0.00390625));
      let v582 = ((v562.y - 0.5) * 0.084) + ((v562.z - 0.5) * 0.054);
      let v565 = ((length(vec2f((((v481 / v504) + 0.668) + ((ws_tex(m, $noise, ((wp.xz * 0.2702703) + 0.31), vec2f(0.00390625, 0.0), vec2f(0.0, 0.00390625)).y - 0.5) * 0.075)), (v555 * 0.273913))) - 0.126) + v582) + (@fall(0.01, 0.095, abs((v555 + 0.185))) * 0.048);
      let v589 = vec3f(@fall(-0.023, 0.006, v565), v565, @fall(0.008, 0.085, (v565 + (v582 * 0.42))));
      v467 = v467 * @tint(vec3f(0.36, 0.31, 0.33), v589.z);
      v467 = v467 * (1.0 - (v589.x * 0.22));
    }
    v214 = v467;
  }
  let v600 = p.dist < 13.0;
  let v603 = abs((wp.y - 250.4)) < 0.6;
  let v604 = v600 && v603;
  let v607 = abs((wp.x - 214.0)) < 23.0;
  let v608 = v604 && v607;
  let v611 = abs((wp.z - 90.0)) < 38.0;
  let v612 = v608 && v611;
  if (v612) {
    let v656 = min(min(length(vec2f((wp.x - 221.7), min(max((abs((wp.z - 56.0)) - 1.6), 0.0), min(max((abs((wp.z - 81.5)) - 4.1), 0.0), max((abs((wp.z - 107.0)) - 1.6), 0.0))))), length(vec2f((wp.x - 234.3), min(max((abs((wp.z - 70.5)) - 3.2), 0.0), min(max((abs((wp.z - 78.5)) - 1.6), 0.0), max((abs((wp.z - 97.0)) - 1.6), 0.0)))))), min(length(((wp.xz - vec2f(205.8, 112.0)) * 0.42)), length(((wp.xz - vec2f(193.0, 124.0)) * 0.56))));
    let v613 = @fall(0.5, 1.13, v656) * @fall(6.0, 13.0, p.dist);
    let v660 = v613 > 0.004;
    if (v660) {
      let v661 = wp.xz * 1.162791;
      let v665 = floor(v661) - vec2f(220.0, 60.0);
      let v667 = (fract(v661) - ((vec2f(@dice(m, v665, 2.0).a, @dice(m, v665, 3.0).a) * 0.54) + 0.23)) * 0.86;
      let v676 = length(v667) < 0.18;
      let v677 = @dice(m, v665, 1.0).a > 0.36;
      let v678 = v676 && v677;
      if (v678) {
        let v680 = @dice(m, v665, 4.0).a * 6.283;
        let v682 = (p.dist * 0.00038) + 0.003;
        var v685 = 0.0;
        let v687 = @dice(m, v665, 5.0).a;
        let v688 = (v680 + -0.525) + ((v687 - 0.5) * 0.78);
        let v695 = v667 - ((vec2f(@dice(m, v665, 11.0).a, @dice(m, v665, 17.0).a) - 0.5) * 0.095);
        let v700 = v682 * 2.1;
        let v701 = cos(v688);
        let v703 = sin(v688);
        let v709 = (v687 * 0.043) + 0.032;
        v685 = max(0.0, ((@fall(v682, v700, abs(((v695.y * v701) - (v695.x * v703)))) * @fall((v709 * 0.72), v709, abs(((v695.x * v701) + (v695.y * v703))))) * ((v687 * 0.35) + 0.65)));
        let v722 = @dice(m, v665, 6.0).a;
        let v723 = (v680 + -0.315) + ((v722 - 0.5) * 0.78);
        let v730 = v667 - ((vec2f(@dice(m, v665, 12.0).a, @dice(m, v665, 18.0).a) - 0.5) * 0.095);
        let v735 = cos(v723);
        let v737 = sin(v723);
        let v743 = (v722 * 0.043) + 0.032;
        v685 = max(v685, ((@fall(v682, v700, abs(((v730.y * v735) - (v730.x * v737)))) * @fall((v743 * 0.72), v743, abs(((v730.x * v735) + (v730.y * v737))))) * ((v722 * 0.35) + 0.65)));
        let v756 = @dice(m, v665, 7.0).a;
        let v757 = (v680 + -0.105) + ((v756 - 0.5) * 0.78);
        let v764 = v667 - ((vec2f(@dice(m, v665, 13.0).a, @dice(m, v665, 19.0).a) - 0.5) * 0.095);
        let v769 = cos(v757);
        let v771 = sin(v757);
        let v777 = (v756 * 0.043) + 0.032;
        v685 = max(v685, ((@fall(v682, v700, abs(((v764.y * v769) - (v764.x * v771)))) * @fall((v777 * 0.72), v777, abs(((v764.x * v769) + (v764.y * v771))))) * ((v756 * 0.35) + 0.65)));
        let v790 = @dice(m, v665, 8.0).a;
        let v791 = (v680 + 0.105) + ((v790 - 0.5) * 0.78);
        let v798 = v667 - ((vec2f(@dice(m, v665, 14.0).a, @dice(m, v665, 20.0).a) - 0.5) * 0.095);
        let v803 = cos(v791);
        let v805 = sin(v791);
        let v811 = (v790 * 0.043) + 0.032;
        v685 = max(v685, ((@fall(v682, v700, abs(((v798.y * v803) - (v798.x * v805)))) * @fall((v811 * 0.72), v811, abs(((v798.x * v803) + (v798.y * v805))))) * ((v790 * 0.35) + 0.65)));
        let v824 = @dice(m, v665, 9.0).a;
        let v825 = (v680 + 0.315) + ((v824 - 0.5) * 0.78);
        let v832 = v667 - ((vec2f(@dice(m, v665, 15.0).a, @dice(m, v665, 21.0).a) - 0.5) * 0.095);
        let v837 = cos(v825);
        let v839 = sin(v825);
        let v845 = (v824 * 0.043) + 0.032;
        v685 = max(v685, ((@fall(v682, v700, abs(((v832.y * v837) - (v832.x * v839)))) * @fall((v845 * 0.72), v845, abs(((v832.x * v837) + (v832.y * v839))))) * ((v824 * 0.35) + 0.65)));
        let v858 = @dice(m, v665, 10.0).a;
        let v859 = (v680 + 0.525) + ((v858 - 0.5) * 0.78);
        let v866 = v667 - ((vec2f(@dice(m, v665, 16.0).a, @dice(m, v665, 22.0).a) - 0.5) * 0.095);
        let v871 = cos(v859);
        let v873 = sin(v859);
        let v879 = (v858 * 0.043) + 0.032;
        v685 = max(v685, ((@fall(v682, v700, abs(((v866.y * v871) - (v866.x * v873)))) * @fall((v879 * 0.72), v879, abs(((v866.x * v871) + (v866.y * v873))))) * ((v858 * 0.35) + 0.65)));
        v214 = v214 * (1.0 - ((@fall(0.01, 0.12, length((v667 + vec2f(-0.01435381, 0.008074019)))) * v613) * 0.31));
        let v898 = v685 * v613;
        v214 = mix(v214, vec3f(0.5989418, 0.325037, 0.1036341), (v898 * 0.92));
      }
    }
  }
  let v902 = v39 * 0.85;
  var v901 = normalize(mix(ng, v9.xyz, v902));
  let v905 = v223 * v226;
  let v906 = v905 > 0.004;
  if (v906) {
    let v920 = clamp(((wp.z - 46.64) * 0.128866), 0.0, 1.0);
    let v926 = clamp(((wp.z - 54.4) * 0.0862069), 0.0, 1.0);
    let v933 = clamp(((wp.z - 66.0) * 0.04545455), 0.0, 1.0);
    let v937 = (((v920 * (1.0 - v920)) * -2.551546) + ((v926 * (1.0 - v926)) * 0.8793103)) + ((v933 * (1.0 - v933)) * -0.7227273);
    let v907 = (wp.x - (((228.53 + (smoothstep(46.64, 54.4, wp.z) * -3.3)) + (smoothstep(54.4, 66.0, wp.z) * 1.7)) + (smoothstep(66.0, 88.0, wp.z) * -2.65))) / sqrt(((v937 * v937) + 1.0));
    let v942 = (v907 - mix(-0.7, 0.7, step(0.0, v907))) + ((@noise(m, wp.xz, 0.2702703, 0.31, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.075);
    let v960 = v942 * 10.30928;
    let v982 = vec3f(@fall(0.035, 0.093, abs(v942)), (@fall(0.009, 0.055, abs((v942 - 0.105))) + (@fall(0.0, 0.043, abs((v942 + 0.125))) * 0.28)), ((v960 * exp(((v960 * v960) * -1.0))) * -1.0)) * (((((smoothstep(0.36, 0.57, ws_tex(m, $noise, vec2f((wp.z * 0.02702703), 0.13), vec2f((p.ddx_pos.z * 0.02702703), 0.0), vec2f((p.ddy_pos.z * 0.02702703), 0.0)).x) * 0.34) + 0.66) * smoothstep(24.0, 31.0, wp.z)) * @fall(95.0, 97.0, wp.z)) * v905);
    let v989 = v901 + (vec3f((v982.z * 0.42), 0.0, 0.0) * @fall(16.0, 45.0, length((wp - eye))));
    v901 = normalize(v989);
  }
  var v991 = vec3f(0.0);
  let v992 = wp.z - 49.14;
  let v994 = abs(v992) < 1.0;
  let v997 = abs((wp.x - 227.0)) < 1.5;
  let v998 = v994 && v997;
  let v999 = v998 && v906;
  if (v999) {
    let v1000 = ws_tex(m, $noise, (wp.xz * 0.6756757), vec2f(0.00390625, 0.0), vec2f(0.0, 0.00390625));
    let v1016 = clamp(((wp.z - 46.64) * 0.128866), 0.0, 1.0);
    let v1022 = clamp(((wp.z - 54.4) * 0.0862069), 0.0, 1.0);
    let v1029 = clamp(((wp.z - 66.0) * 0.04545455), 0.0, 1.0);
    let v1033 = (((v1016 * (1.0 - v1016)) * -2.551546) + ((v1022 * (1.0 - v1022)) * 0.8793103)) + ((v1029 * (1.0 - v1029)) * -0.7227273);
    let v1053 = ((v1000.y - 0.5) * 0.084) + ((v1000.z - 0.5) * 0.054);
    let v1003 = ((length(vec2f(((((wp.x - (((228.53 + (smoothstep(46.64, 54.4, wp.z) * -3.3)) + (smoothstep(54.4, 66.0, wp.z) * 1.7)) + (smoothstep(66.0, 88.0, wp.z) * -2.65))) / sqrt(((v1033 * v1033) + 1.0))) + 0.668) + ((ws_tex(m, $noise, ((wp.xz * 0.2702703) + 0.31), vec2f(0.00390625, 0.0), vec2f(0.0, 0.00390625)).y - 0.5) * 0.075)), (v992 * 0.273913))) - 0.126) + v1053) + (@fall(0.01, 0.095, abs((v992 + 0.185))) * 0.048);
    let v1060 = vec3f(@fall(-0.023, 0.006, v1003), v1003, @fall(0.008, 0.085, (v1003 + (v1053 * 0.42))));
    let v1067 = wp.xz - vec2f(226.9585, 49.14);
    let v1070 = normalize(((vec2f(226.9585, 49.14) - eye.xz) + vec2f(0.00001, 0.0)));
    let v1066 = dot(v1067, v1070) * 2.173913;
    let v1073 = dot(v1067, vec2f((v1070.y * -1.0), v1070.x)) * 2.173913;
    let v1078 = (v1066 + (v1073 * 0.28)) + (sin(((v1073 * 19.0) + (v1066 * 5.0))) * 0.026);
    let v1112 = (mix(vec3f(0.1165758, 0.06381487, 0.1390225), vec3f(0.5989418, 0.3066348, 0.3440257), smoothstep(-0.55, 0.62, v1078)) + (vec3f(1.38, 0.71, 0.24) * ((@fall(0.0, 0.047, abs((v1078 - 0.25))) + (@fall(0.0, 0.022, abs((v1078 - 0.15))) * 0.45)) * @fall(0.025, 0.22, abs((v1073 + 0.08)))))) * (mix(0.12, 1.0, @fall(0.16, 0.94, abs(normalize((eye - wp)).y))) * ((@fall(-0.07, 0.008, v1060.y) * 0.63) + 0.37));
    v991 = v1112 * v1060.x;
  }
  let v1114 = v901;
  var v1115 = vec3f(0.0);
  let v1119 = (v1114.y * 0.5) + 0.5;
  var v1117 = mix(vec3f(0.7, 0.31, 0.23), vec3f(0.62, 0.41, 0.54), ((v1119 * v1119) * ((v1119 * -2.0) + 3.0)));
  var v1125 = 0.0;
  let v1130 = normalize(v9.xyz);
  let v1132 = length((wp - eye));
  let v1134 = smoothstep(45.0, 170.0, v1132) * 0.4;
  let v1136 = normalize(mix(v1114, v1130, v1134));
  let v1129 = dot(v1136, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v1147 = @fall(0.5, 0.85, v1114.y);
  v1115 = ((vec3f(5.3, 3.1, 1.28) * v9.w) * mix(clamp((max(dot(v1114, vec3f(-0.9800037, 0.1960007, -0.03430013)), 0.0) / max(dot(v1130, vec3f(-0.9800037, 0.1960007, -0.03430013)), 0.12)), 0.0, 2.0), 1.0, v1134)) * v1147;
  v1125 = smoothstep(-0.15, 0.8, v1129);
  v1117 = v1117 * @tint(vec3f(0.48, 0.56, 0.78), (v1147 * @fall(-0.35, 0.25, v1129)));
  v1117 = v1117 * (((dot(v1136, vec3f(-0.2, 0.25, -0.95)) * v1147) * 0.6) + 1.0);
  v1117 = v1117 * @tint(vec3f(0.52, 0.9, 1.34), (v905 * smoothstep(0.7, 0.95, ng.y)));
  let v1182 = (dot(v1114, vec3f(-0.8197172, 0.3397925, 0.4610909)) * 0.5) + 0.5;
  var v1179 = mix(vec3f(0.34, 0.2, 0.36), vec3f(1.5, 0.76, 0.52), (v1182 * v1182));
  v1179 = mix(vec3f(0.24, 0.17, 0.38), vec3f(2.4, 1.36, 0.74), v1125);
  let v1186 = smoothstep(0.0, 0.1, p.extra.z);
  let v1187 = 1.0 - p.extra.z;
  v1179 = v1179 * vec3f((((v1186 * v1187) * v1187) * 5.5));
  let v1196 = (dot(v1114, vec3f(0.62, -0.45, 0.64)) * 0.5) + 0.5;
  let v1204 = v1117 * (p.extra.z + ((v1186 * 0.5) * v1187));
  v1115 = v1115 + (((v1204 + vec3f(0.01, 0.009, 0.016)) + (mix(vec3f(0.05, 0.03, 0.13), vec3f(0.12, 0.095, 0.21), (v1196 * v1196)) * (1.0 - v1186))) * 1.8);
  v1115 = v1115 + v1179;
  v1115 = v1115 + vec3f(0.03637973, 0.01774621, 0.012866);
  var v1211 = vec3f(0.0);
  let v1212 = max(dot(v1114, vec3f(-0.8443419, 0.2480254, 0.4749423)), 0.0) * smoothstep(0.0, 0.03, p.extra.z);
  let v1217 = v1212 > 0.0;
  if (v1217) {
    let v1230 = (wp.xz + (vec2f(-3.404255, 1.914894) * (700.0 - wp.y))) * 0.003846154;
    v1211 = ((((((vec3f(0.6, 0.7, 1.1) * mix(1.0, 0.45, smoothstep(0.5, 0.85, p.extra.z))) * (1.0 - p.sun)) * p.extra.w) + p.sun) * vec3f(4.6895, 3.1295, 1.992)) * v1212) * (1.0 - (mix(0.22, smoothstep(0.52, 0.68, ws_tex(m, $cloud, ((vec2f(dot(v1230, vec2f(-0.8715755, 0.4902612)), dot(v1230, vec2f(-0.4902612, -0.8715755))) * vec2f(0.42, 0.6)) + vec2f((p.time * 0.006), 0.31)), vec2f(0.0), vec2f(0.0)).x), @fall(150.0, 240.0, v1132)) * 0.5));
  }
  let v1245 = v214.xyz;
  let v1246 = v1115 * vec4f(p.col.a, 0.3, (p.uv.x * 0.003921569), p.extra.x).x;
  let v1248 = (v1246 + p.col.rgb) + v1211;
  let v1250 = (v1245 * v1248) + v991;
  return v1250;
}` },
  under: { textures: ["detail","noise","strata"], code: `fn @noise(m: MaterialRow, q: vec2f, s: f32, o: f32, x: vec2f, y: vec2f) -> vec4f { return ws_tex(m, $noise, q * s + o, x * s, y * s); }
fn @fall(a: f32, b: f32, x: f32) -> f32 { return 1.0 - smoothstep(a, b, x); }
fn @tint(c: vec3f, k: f32) -> vec3f { return (c - 1.0) * k + 1.0; }
fn @detail(m: MaterialRow, q: vec2f, s: f32, o: f32, x: vec2f, y: vec2f) -> vec4f { return ws_tex(m, $detail, q * s + o, x * s, y * s); }
fn @die(x: f32) -> f32 { return fract(sin(x) * 43758.5453); }
fn @look(p: PixelIn, m: MaterialRow, wp: vec3f, eye: vec3f, sn: vec3f, ng: vec3f) -> vec3f {
  var v737 = vec3f(0.0);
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
  let v50 = select(0.0, 1.0, v51);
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
  if (v50) {
    var v193 = mix(vec3f(0.2673581, 0.1390225, 0.1165758), vec3f(0.4995053, 0.183549, 0.07382777), smoothstep(40.0, 105.0, wp.y));
    v193 = mix(v193, vec3f(0.4995053, 0.1701384, 0.07805659), smoothstep(170.0, 235.0, wp.y));
    v193 = mix(v193, vec3f(0.4205079, 0.2309981, 0.1332085), smoothstep(290.0, 350.0, wp.y));
    let v281 = v193 * vec3f(0.84, 0.62, 0.5);
    v193 = mix(v193, v281, ((smoothstep(0.42, 0.66, @noise(m, wp.xz, 0.008333333, 0.37, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.45) * @fall(2500.0, 8000.0, p.dist)));
    let v288 = v193 * vec3f(1.14, 1.1, 1.02);
    v193 = mix(v193, v288, (@fall(0.3, 0.55, @noise(m, wp.xz, 0.003225806, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.55));
    v193 = v193 * vec3f(0.776, 0.752, 0.776);
    v193 = v193 * (((mix(0.5, v6, @fall(900.0, 3000.0, p.dist)) * 0.16) + (mix(0.5, v26, @fall(90.0, 360.0, p.dist)) * 0.14)) + 0.86);
    v193 = v193 * @tint(vec3f(0.72, 0.62, 0.58), (((smoothstep(0.42, 0.68, @noise(m, wp.xz, 0.02702703, 0.71, p.ddx_pos.xz, p.ddy_pos.xz).y) * 0.6) * @fall(800.0, 2600.0, p.dist)) + ((smoothstep(0.46, 0.64, @noise(m, wp.xz, 0.08, 0.23, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.4) * @fall(280.0, 900.0, p.dist))));
    v193 = v193 * ((mix(0.5, @detail(m, wp.xz, 0.02631579, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y, @fall(700.0, 2400.0, p.dist)) * 0.12) + 0.94);
    let v322 = mix(v193, v69, 0.85);
    v193 = mix(v193, v322, @fall(0.78, 0.97, v28));
    v189 = mix(v69, v193, v39);
    let v330 = (v26 - 0.5) * 0.5;
    let v333 = v330 > 0.07;
    if (v333) {
      let v345 = v39 * ((smoothstep(0.7, 0.95, v28) * 0.7) + 0.3);
      v189 = mix(v189, (vec3f(0.4423229, 0.2195197, 0.1061561) * ((v26 * 0.26) + 0.86)), (smoothstep(0.32, 0.68, (v330 + ((@noise(m, wp.xz, 0.1111111, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.5))) * v345));
    }
  }
  var v351 = 0.0;
  let v352 = v95.z * 255.0;
  let v360 = floor(((floor((v352 + 0.5)) + (floor((v95.w * 4.99)) * 0.1666667)) + 0.01));
  let v361 = v360 < 2.5;
  if (v361) {
    let v362 = v69 * vec3f(0.8, 0.7, 0.7);
    let v363 = dot(v69, vec3f(0.3, 0.5, 0.2));
    let v379 = max(((@fall(0.2, 0.6, (v360 - 2.0)) * smoothstep(7.0, 24.0, v129)) * @fall(55.0, 70.0, wp.y)), (@fall(0.2, 0.6, abs((v360 - 3.0))) * @fall(97.0, 113.0, wp.y)));
    v189 = mix(mix(v362, ((vec3f(0.4, 0.46, 0.92) * v363) * ((v95.w * 0.7) + 0.65)), v379), (mix(vec3f(0.07382777, 0.04614884, 0.04455263), vec3f(0.02775528, 0.03561437, 0.08690125), v379) * ((v26 * 0.3) + 0.8)), v39);
    v351 = v379;
  } else {
    let v386 = v360 > 2.5;
    let v387 = v360 < 3.5;
    let v388 = v386 && v387;
    if (v388) {
      v351 = 1.0;
    } else {
      let v389 = v360 > 3.5;
      if (v389) {
        let v398 = step(0.6, abs(ng.y));
        let v399 = mix(((vec2f((v80 * 0.7), wp.y) * 0.01333333) + (wp.zx * 0.006060606)), ((wp.xz * 0.01538462) + 0.3), v398);
        let v406 = mix(((vec2f((v85 * 0.7), p.ddx_pos.y) * 0.01333333) + (p.ddx_pos.zx * 0.006060606)), (p.ddx_pos.xz * 0.01538462), v398);
        let v413 = mix(((vec2f((v89 * 0.7), p.ddy_pos.y) * 0.01333333) + (p.ddy_pos.zx * 0.006060606)), (p.ddy_pos.xz * 0.01538462), v398);
        let v416 = (@noise(m, v399, 5.5, 0.0, v406, v413).z * 0.09) + 0.02;
        let v443 = abs((fract(((ws_tex(m, $noise, v399, v406, v413).x + ((@noise(m, v399, 5.3, 0.0, v406, v413).y - 0.5) * 0.028)) * 5.0)) - 0.5)) / max(((length(vec2f((ws_tex(m, $noise, (v399 + vec2f(0.005859375, 0.0)), v406, v413).x - ws_tex(m, $noise, (v399 - vec2f(0.005859375, 0.0)), v406, v413).x), (ws_tex(m, $noise, (v399 + vec2f(0.0, 0.005859375)), v406, v413).x - ws_tex(m, $noise, (v399 - vec2f(0.0, 0.005859375)), v406, v413).x))) * 426.6667) / mix(75.0, 65.0, v398)), 0.05);
        let v459 = smoothstep(0.24, 0.46, @noise(m, v399, 2.1, 0.71, v406, v413).y) * smoothstep(0.26, 0.48, ws_tex(m, $noise, (((wp.xz * 0.01886792) + (wp.y * 0.03225806)) + 0.4), ((p.ddx_pos.xz * 0.01886792) + (p.ddx_pos.y * 0.03225806)), ((p.ddy_pos.xz * 0.01886792) + (p.ddy_pos.y * 0.03225806))).x);
        let v461 = @noise(m, wp.xz, 0.1428571, 0.2, p.ddx_pos.xz, p.ddy_pos.xz);
        let v462 = smoothstep(0.3, 0.7, v461.y);
        let v463 = mix(0.7, 0.5, v462);
        let v468 = wp.xz + ((@noise(m, wp.xz, 0.01639344, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).xy - 0.5) * vec2f(5.0, 2.4));
        let v469 = @detail(m, v468, 0.008264463, 0.29, p.ddx_pos.xz, p.ddy_pos.xz);
        let v473 = step(0.6, ng.y);
        let v474 = smoothstep(0.12, 0.4, @noise(m, wp.xz, 0.01754386, 0.43, p.ddx_pos.xz, p.ddy_pos.xz).y) * v473;
        let v476 = @detail(m, v468, 0.0212766, 0.61, p.ddx_pos.xz, p.ddy_pos.xz);
        let v480 = smoothstep(0.18, 0.5, @noise(m, wp.xz, 0.02631579, 0.9, p.ddx_pos.xz, p.ddy_pos.xz).y) * v473;
        let v485 = @detail(m, v468, 0.05882353, 0.33, p.ddx_pos.xz, p.ddy_pos.xz);
        let v492 = max((@fall((v416 * 0.35), v416, v443) * v459), max((max((smoothstep((v463 - 0.15), 0.97, v469.x) * v474), (smoothstep(v463, 0.97, v476.x) * v480)) * mix(0.3, 1.0, v462)), (((smoothstep(0.6, 0.98, v485.x) * v480) * smoothstep(0.55, 0.75, v461.y)) * 0.45)));
        let v493 = wp.xz - vec2f(394.0, 422.0);
        let v495 = atan2(v493.x, v493.y) * 21.0;
        let v496 = vec2f(v495, wp.y);
        let v497 = mix(v496, wp.xz, v473);
        let v503 = (v493.y * v493.y) + (v493.x * v493.x);
        let v506 = vec2f(((((v493.y * p.ddx_pos.x) - (v493.x * p.ddx_pos.z)) / v503) * 21.0), p.ddx_pos.y);
        let v507 = mix(v506, p.ddx_pos.xz, v473);
        let v513 = vec2f(((((v493.y * p.ddy_pos.x) - (v493.x * p.ddy_pos.z)) / v503) * 21.0), p.ddy_pos.y);
        let v514 = mix(v513, p.ddy_pos.xz, v473);
        let v515 = @noise(m, v497, 0.2, 0.31, v507, v514);
        let v517 = (v515.z * 0.5) + 0.75;
        v0 = v492 * v517;
        let v520 = v496 + vec2f(7.1, 3.3);
        let v523 = v506 / vec2f(97.0, 61.0);
        let v524 = v513 / vec2f(97.0, 61.0);
        let v526 = ws_tex(m, $noise, ((v520 / vec2f(97.0, 61.0)) + 0.169), v523, v524).xy - 0.5;
        let v533 = ((v520.y + (v526.x * 10.0)) + (v520.x * 0.06)) * 0.1333333;
        let v534 = floor(v533);
        let v540 = ((@die(dot(vec2f(v534, 7.7), vec2f(127.1, 311.7))) * 0.9) + 0.55) * 13.0;
        let v546 = ((v520.x + (v526.y * 6.0)) / v540) + (@die(dot(vec2f(v534, 3.1), vec2f(127.1, 311.7))) * 9.7);
        let v548 = vec2f(floor(v546), v534);
        let v552 = fract(v546);
        let v559 = fract(v533);
        let v568 = ws_tex(m, $noise, ((v496 / vec2f(97.0, 61.0)) + 0.0598), v523, v524).xy - 0.5;
        let v575 = ((wp.y + (v568.x * 5.0)) + (v495 * 0.06)) * 0.4;
        let v576 = floor(v575);
        let v582 = ((@die(dot(vec2f(v576, 7.7), vec2f(127.1, 311.7))) * 0.9) + 0.55) * 4.6;
        let v588 = ((v495 + (v568.y * 3.0)) / v582) + (@die(dot(vec2f(v576, 3.1), vec2f(127.1, 311.7))) * 9.7);
        let v590 = vec2f(floor(v588), v576);
        let v595 = fract(v588);
        let v602 = fract(v575);
        let v608 = v496 + vec2f(31.7, 11.3);
        let v612 = ws_tex(m, $noise, ((v608 / vec2f(97.0, 61.0)) + 0.0286), v523, v524).xy - 0.5;
        let v619 = ((v608.y + (v612.x * 4.0)) + (v608.x * 0.06)) * 1.25;
        let v620 = floor(v619);
        let v626 = ((@die(dot(vec2f(v620, 7.7), vec2f(127.1, 311.7))) * 0.9) + 0.55) * 2.2;
        let v632 = ((v608.x + (v612.y * 2.4)) / v626) + (@die(dot(vec2f(v620, 3.1), vec2f(127.1, 311.7))) * 9.7);
        let v638 = ((((@die(dot(v548, vec2f(127.1, 311.7))) * 0.22) + (step((v552 + ((@die(dot((v548 + vec2f(13.7, 5.3)), vec2f(127.1, 311.7))) - 0.5) * 0.5)), ((v559 * 0.6) + 0.2)) * 0.13)) + (@die(dot(v590, vec2f(127.1, 311.7))) * 0.35)) + (step((v595 + ((@die(dot((v590 + vec2f(13.7, 5.3)), vec2f(127.1, 311.7))) - 0.5) * 0.7)), ((v602 * 0.7) + 0.15)) * 0.2)) + (@die(dot(vec2f(floor(v632), v620), vec2f(127.1, 311.7))) * 0.1);
        let v646 = mix(v638, (((((v469.y * 0.45) + (v476.y * 0.35)) + (v485.y * 0.2)) * 0.5) + 0.32), v473);
        let v659 = fract(v619);
        let v685 = fract(v632);
        let v698 = mix(((((@fall(0.0, 0.22, v602) * 0.6) + (@fall(0.0, 0.1, v559) * 0.5)) + (@fall(0.0, 0.2, v659) * 0.12)) + (((@fall(0.0, 0.09, (min(v595, (1.0 - v595)) * v582)) * 0.6) + (@fall(0.0, 0.14, (min(v552, (1.0 - v552)) * v540)) * 0.6)) + (@fall(0.0, 0.05, (min(v685, (1.0 - v685)) * v626)) * 0.12))), (max(max(v469.x, (v476.x * 0.85)), (v485.x * 0.7)) * 0.6), v473);
        let v711 = ((mix(vec3f(0.001963416, 0.001433135, 0.009021492), mix(vec3f(0.3488648, 0.3021255, 0.6253447), vec3f(0.2120444, 0.1869885, 0.3992933), v473), (v646 * mix(((v646 * 0.95) + 0.2), ((v646 * 0.6) + 0.4), v473))) * (mix((((smoothstep(0.8, 0.97, v602) * 0.7) + (smoothstep(0.88, 0.98, v559) * 0.5)) + (smoothstep(0.75, 0.95, v659) * 0.12)), 0.0, v473) + 1.0)) * (1.0 - min(v698, 0.85))) * mix(((smoothstep(0.3, 0.7, ws_tex(m, $noise, ((v496 / vec2f(64.0, 41.0)) + 0.37), (v506 / vec2f(64.0, 41.0)), (v513 / vec2f(64.0, 41.0))).y) * 0.8) + 0.36), 1.3, v473);
        let v712 = @noise(m, v497, 0.3030303, 0.17, v507, v514);
        let v730 = v492 * v517;
        v189 = mix((((v711 * ((v712.z * 0.34) + 0.8)) * ((v515.z * 0.2) + 0.9)) * mix(1.0, ((clamp(((@detail(m, wp.xz, 0.1587302, 0.47, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5) * 1.5), -0.35, 0.6) + ((@detail(m, wp.xz, 0.3448276, 0.11, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5) * 0.5)) + 1.0), v473)), vec3f(0.4877652, 0.5479935, 0.7226725), v730);
        let v739 = @fall(v416, 0.6, v443);
        let v760 = max((ws_tex(m, $detail, ((v468 * 0.008264463) + 0.29), ((p.ddx_pos.xz * 0.008264463) * 6.062866), ((p.ddy_pos.xz * 0.008264463) * 6.062866)).x * v474), ((ws_tex(m, $detail, ((v468 * 0.0212766) + 0.61), ((p.ddx_pos.xz * 0.0212766) * 6.062866), ((p.ddy_pos.xz * 0.0212766) * 6.062866)).x * v480) * 0.8));
        v737 = vec3f(0.34, 0.62, 1.5) * ((v730 * 1.4) + (((((v739 * v739) * v459) * 0.6) + ((v760 * v760) * 0.55)) * ((((v646 * 0.9) + 0.35) * ((v712.z * 0.5) + 0.6)) * (1.0 - (min(v698, 0.8) * 0.6)))));
      }
    }
  }
  let v776 = v351 > 0.0;
  if (v776) {
    let v777 = dot(v69, vec3f(0.3, 0.5, 0.2));
    let v779 = mix(v69, vec3f(v777), 0.5);
    let v795 = max(((@fall(0.2, 0.6, (v360 - 2.0)) * smoothstep(7.0, 24.0, v129)) * @fall(55.0, 70.0, wp.y)), (@fall(0.2, 0.6, abs((v360 - 3.0))) * @fall(97.0, 113.0, wp.y)));
    let v801 = mix(mix((v779 * vec3f(0.6, 0.54, 0.52)), ((vec3f(0.38, 0.34, 0.94) * v777) * (v95.w + 0.52)), v795), (mix(vec3f(0.08690125, 0.05459228, 0.05112205), vec3f(0.05112205, 0.04145189, 0.08241421), v795) * ((v26 * 0.35) + 0.75)), v39);
    let v809 = v15 + ((ws_tex(m, $noise, ((v15 / vec2f(53.0, 37.0)) + 0.23), (v20 / vec2f(53.0, 37.0)), (v23 / vec2f(53.0, 37.0))).xy - 0.5) * vec2f(1.6, 0.9));
    let v810 = v809 / vec2f(54.0, 25.0);
    let v812 = v20 / vec2f(54.0, 25.0);
    let v813 = v23 / vec2f(54.0, 25.0);
    let v814 = ws_tex(m, $detail, (v810 + 0.13), v812, v813);
    let v821 = ws_tex(m, $detail, ((v809 / vec2f(17.0, 9.0)) + 0.57), (v20 / vec2f(17.0, 9.0)), (v23 / vec2f(17.0, 9.0)));
    let v840 = 1.0 - v39;
    v189 = mix(v189, (v801 * mix(1.0, ((((((v814.y - 0.5) * 0.55) + ((v821.y - 0.5) * 0.3)) + 1.04) * (1.0 - max((smoothstep(0.6, 0.95, v814.x) * 0.6), (smoothstep(0.72, 0.97, v821.x) * 0.34)))) + (max((ws_tex(m, $detail, (v810 + vec2f(0.13, 0.126)), v812, v813).x - v814.x), 0.0) * 0.5)), ((mix(1.0, 0.42, v795) * v840) * @fall(0.0, 0.3, p.extra.z)))), v351);
  }
  if (v50) {
    let v847 = ng.y > 0.55;
    if (v847) {
      let v851 = smoothstep(0.35, 0.6, @noise(m, wp.xz, 0.05882353, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).x);
      var v856 = vec4f(0.0);
      let v857 = p.dist < 170.0;
      if (v857) {
        let v861 = @detail(m, wp.xz, 0.04761905, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v865 = abs(v861);
        let v873 = abs((ws_tex(m, $detail, (((wp.xz * 0.04761905) + 0.63) + vec2f(-0.003486302, 0.001961045)), (p.ddx_pos.xz * 0.04761905), (p.ddy_pos.xz * 0.04761905)).z - 0.5));
        v856 = (vec4f(smoothstep(0.06, 0.12, v861), smoothstep(0.06, 0.12, (v861 * -1.0)), max((v865 - v873), 0.0), max((v873 - v865), 0.0)) * ((v851 * 0.85) + 0.15)) * @fall(50.0, 170.0, p.dist);
      }
      let v883 = v28 > 0.8;
      let v884 = p.dist < 420.0;
      let v885 = v883 && v884;
      let v886 = v360 < 3.5;
      let v887 = v885 && v886;
      if (v887) {
        let v890 = @detail(m, wp.xz, 0.125, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v894 = abs(v890);
        let v901 = abs((ws_tex(m, $detail, ((wp.xz * 0.125) + vec2f(-0.004357878, 0.002451306)), (p.ddx_pos.xz * 0.125), (p.ddy_pos.xz * 0.125)).z - 0.5));
        let v910 = (vec4f(smoothstep(0.06, 0.12, v890), smoothstep(0.06, 0.12, (v890 * -1.0)), max((v894 - v901), 0.0), max((v901 - v894), 0.0)) * ((v851 * 0.75) + 0.25)) + v856;
        let v912 = @detail(m, wp.xz, 0.1960784, 0.27, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v916 = abs(v912);
        let v924 = abs((ws_tex(m, $detail, (((wp.xz * 0.1960784) + 0.27) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.1960784), (p.ddy_pos.xz * 0.1960784)).z - 0.5));
        var v888 = v910 + (vec4f(smoothstep(0.06, 0.12, v912), smoothstep(0.06, 0.12, (v912 * -1.0)), max((v916 - v924), 0.0), max((v924 - v916), 0.0)) * v851);
        let v932 = @fall(14.0, 60.0, p.dist) * smoothstep(6.0, 11.0, p.dist);
        let v935 = v932 > 0.001;
        if (v935) {
          let v937 = @detail(m, wp.xz, 0.3703704, 0.41, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
          let v941 = abs(v937);
          let v949 = abs((ws_tex(m, $detail, (((wp.xz * 0.3703704) + 0.41) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.3703704), (p.ddy_pos.xz * 0.3703704)).z - 0.5));
          v888 = v888 + (vec4f(smoothstep(0.06, 0.12, v937), smoothstep(0.06, 0.12, (v937 * -1.0)), max((v941 - v949), 0.0), max((v949 - v941), 0.0)) * v932);
        }
        let v958 = v39 * smoothstep(0.8, 0.93, v28);
        v888 = v888 * (((v958 * smoothstep(0.55, 0.8, ng.y)) * 1.6) * @fall(252.0, 420.0, p.dist));
        let v965 = dot(v189, vec3f(0.3, 0.5, 0.2));
        let v969 = clamp(v888.x, 0.0, 1.0);
        v189 = mix(v189, ((vec3f(v965) * vec3f(1.12, 1.04, 0.96)) + 0.03), (v969 * 0.7));
        let v972 = clamp(v888.y, 0.0, 1.0);
        v189 = v189 * (1.0 - (v972 * 0.25));
        let v976 = clamp(v888.z, 0.0, 0.5);
        let v979 = clamp(v888.w, 0.0, 0.5);
        v189 = v189 * ((1.0 + (v976 * 0.9)) - (v979 * 0.9));
      }
    }
  }
  let v993 = v39 * 0.85;
  let v997 = normalize(mix(ng, v9.xyz, v993));
  var v998 = vec3f(0.0);
  let v1002 = (v997.y * 0.5) + 0.5;
  var v1000 = mix(vec3f(0.7, 0.31, 0.23), vec3f(0.62, 0.41, 0.54), ((v1002 * v1002) * ((v1002 * -2.0) + 3.0)));
  var v1008 = 0.0;
  var v1011 = vec3f(1.0);
  let v1013 = normalize(v9.xyz);
  let v1017 = smoothstep(45.0, 170.0, length((wp - eye))) * 0.4;
  let v1019 = normalize(mix(v997, v1013, v1017));
  let v1012 = dot(v1019, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v1030 = @fall(0.5, 0.85, v997.y);
  v998 = ((vec3f(5.3, 3.1, 1.28) * v9.w) * mix(clamp((max(dot(v997, vec3f(-0.9800037, 0.1960007, -0.03430013)), 0.0) / max(dot(v1013, vec3f(-0.9800037, 0.1960007, -0.03430013)), 0.12)), 0.0, 2.0), 1.0, v1017)) * v1030;
  v1008 = smoothstep(-0.15, 0.8, v1012);
  v1000 = v1000 * @tint(vec3f(0.48, 0.56, 0.78), (v1030 * @fall(-0.35, 0.25, v1012)));
  let v1039 = @fall(80.0, 150.0, wp.y);
  v1011 = @tint(vec3f(0.22, 0.62, 1.6), ((v1030 * @fall(-0.2, 0.45, v1012)) * v1039));
  v1000 = v1000 * v1011;
  let v1046 = normalize(mix(v997, v1013, (v1017 * 0.6)));
  let v1043 = max(dot(v1046, vec3f(0.9, 0.12, 0.42)), (dot(v1046, vec3f(0.42, -0.1, 0.9)) * @fall(40.0, 60.0, length((wp.xz - vec2f(256.0, 186.0)))))) + (v104 * 0.3);
  v998 = v998 + ((mix((vec3f(1.7, 1.25, 1.15) * smoothstep(0.44, 0.72, v1043)), vec3f(3.3, 2.3, 1.35), smoothstep(0.72, 0.98, v1043)) * ((v104 * 1.1) + 1.0)) * ((v1030 * v1039) * smoothstep(0.0, 0.12, p.extra.z)));
  v1000 = v1000 * (((dot(v1019, vec3f(-0.2, 0.25, -0.95)) * v1030) * 0.6) + 1.0);
  let v1076 = (dot(v997, vec3f(-0.8197172, 0.3397925, 0.4610909)) * 0.5) + 0.5;
  var v1073 = mix(vec3f(0.34, 0.2, 0.36), vec3f(1.5, 0.76, 0.52), (v1076 * v1076));
  v1073 = mix(vec3f(0.24, 0.17, 0.38), vec3f(2.4, 1.36, 0.74), v1008);
  let v1080 = smoothstep(0.0, 0.1, p.extra.z);
  let v1081 = 1.0 - p.extra.z;
  let v1085 = (((v1080 * v1081) * v1081) * 5.5) * v1011;
  v1073 = v1073 * v1085;
  let v1090 = (dot(v997, vec3f(0.62, -0.45, 0.64)) * 0.5) + 0.5;
  let v1091 = v1090 * v1090;
  let v1093 = 1.0 - v1080;
  var v1087 = mix(vec3f(0.05, 0.03, 0.13), vec3f(0.12, 0.095, 0.21), v1091) * v1093;
  let v1097 = abs((wp.x - 323.0));
  let v1098 = v1097 < 34.0;
  let v1099 = wp.z > 465.0;
  let v1100 = v1098 && v1099;
  let v1101 = v352 > 2.0;
  let v1102 = v1100 && v1101;
  let v1103 = v352 < 3.0;
  let v1104 = v1102 && v1103;
  let v1105 = select(v352, 3.0, v1104);
  let v1117 = max(((@fall(0.2, 0.6, (v1105 - 2.0)) * smoothstep(7.0, 24.0, v129)) * @fall(55.0, 70.0, wp.y)), (@fall(0.2, 0.6, abs((v1105 - 3.0))) * @fall(97.0, 113.0, wp.y)));
  v1087 = v1087 + ((mix(vec3f(0.045, 0.06, 0.14), vec3f(0.24, 0.31, 0.6), v1091) * v1117) * v1093);
  v1087 = v1087 + ((mix(vec3f(0.07, 0.075, 0.15), vec3f(0.42, 0.44, 0.78), v1090) * ((v1117 * max(@fall(2.4, 2.6, v352), (smoothstep(460.0, 470.0, wp.z) * @fall(34.0, 37.0, v1097)))) * smoothstep(12.0, 30.0, v1097))) * v1093);
  v1087 = v1087 + ((((mix(vec3f(0.8, 0.44, 0.52), vec3f(1.25, 0.72, 0.8), v1090) * ((v95.w * 0.7) + 0.65)) / max(v95.x, 0.16)) * ((smoothstep(2.6, 2.85, v352) * @fall(3.1, 3.35, v352)) * smoothstep(1.08, 1.25, length(((wp - vec3f(322.0, 28.0, 454.0)) / vec3f(32.0, 13.0, 25.0)))))) * v1093);
  let v1153 = v1000 * (p.extra.z + ((v1080 * 0.5) * v1081));
  let v1155 = (v1153 + vec3f(0.01, 0.009, 0.016)) + v1087;
  v998 = v998 + (v1155 * 1.8);
  v998 = v998 + v1073;
  let v1159 = vec3f(0.03637973, 0.01774621, 0.012866) * v1011;
  v998 = v998 + v1159;
  var v1161 = vec3f(0.0);
  let v1162 = max(dot(v997, vec3f(-0.8443419, 0.2480254, 0.4749423)), 0.0) * smoothstep(0.0, 0.03, p.extra.z);
  let v1167 = v1162 > 0.0;
  if (v1167) {
    v1161 = ((((vec3f(0.6, 0.7, 1.1) * (1.0 - p.sun)) * p.extra.w) + p.sun) * vec3f(4.6895, 3.1295, 1.992)) * v1162;
  }
  let v1174 = v189.xyz;
  let v1175 = v0 * 0.6;
  let v1178 = v998 * v95.x;
  let v1180 = (v1178 + p.col.rgb) + v1161;
  let v1182 = vec3f(0.3111805, 0.4368128, 0.7969165) * v0;
  let v1184 = (v1182 * 0.05) + v737;
  return ((v1174 * (1.0 - v1175)) * v1180) + v1184;
}` },
  channel: { textures: ["cloud","detail","noise","strata"], code: `fn @noise(m: MaterialRow, q: vec2f, s: f32, o: f32, x: vec2f, y: vec2f) -> vec4f { return ws_tex(m, $noise, q * s + o, x * s, y * s); }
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
  let v50 = select(0.0, 1.0, v51);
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
  v2 = vec2f(0.0);
  var v197 = v69;
  var v200 = 0.0;
  if (v50) {
    var v201 = mix(vec3f(0.2673581, 0.1390225, 0.1165758), vec3f(0.4995053, 0.183549, 0.07382777), smoothstep(40.0, 105.0, wp.y));
    v201 = mix(v201, vec3f(0.4995053, 0.1701384, 0.07805659), smoothstep(170.0, 235.0, wp.y));
    v201 = mix(v201, vec3f(0.4205079, 0.2309981, 0.1332085), smoothstep(290.0, 350.0, wp.y));
    let v289 = v201 * vec3f(0.84, 0.62, 0.5);
    v201 = mix(v201, v289, ((smoothstep(0.42, 0.66, @noise(m, wp.xz, 0.008333333, 0.37, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.45) * @fall(2500.0, 8000.0, p.dist)));
    let v296 = v201 * vec3f(1.14, 1.1, 1.02);
    v201 = mix(v201, v296, (@fall(0.3, 0.55, @noise(m, wp.xz, 0.003225806, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.55));
    v201 = v201 * vec3f(0.776, 0.752, 0.776);
    v201 = v201 * (((mix(0.5, v6, @fall(900.0, 3000.0, p.dist)) * 0.16) + (mix(0.5, v26, @fall(90.0, 360.0, p.dist)) * 0.14)) + 0.86);
    v201 = v201 * @tint(vec3f(0.72, 0.62, 0.58), (((smoothstep(0.42, 0.68, @noise(m, wp.xz, 0.02702703, 0.71, p.ddx_pos.xz, p.ddy_pos.xz).y) * 0.6) * @fall(800.0, 2600.0, p.dist)) + ((smoothstep(0.46, 0.64, @noise(m, wp.xz, 0.08, 0.23, p.ddx_pos.xz, p.ddy_pos.xz).x) * 0.4) * @fall(280.0, 900.0, p.dist))));
    v201 = v201 * ((mix(0.5, @detail(m, wp.xz, 0.02631579, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).y, @fall(700.0, 2400.0, p.dist)) * 0.12) + 0.94);
    let v330 = mix(v201, v69, 0.85);
    v201 = mix(v201, v330, @fall(0.78, 0.97, v28));
    v197 = mix(v69, v201, v39);
    let v338 = (v26 - 0.5) * 0.5;
    let v341 = v338 > 0.07;
    if (v341) {
      let v353 = v39 * ((smoothstep(0.7, 0.95, v28) * 0.7) + 0.3);
      v197 = mix(v197, (vec3f(0.4423229, 0.2195197, 0.1061561) * ((v26 * 0.26) + 0.86)), (smoothstep(0.32, 0.68, (v338 + ((@noise(m, wp.xz, 0.1111111, 0.17, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.5))) * v353));
    }
    let v356 = wp.y < 10.8;
    if (v356) {
      let v364 = @fall(8.5, 10.8, wp.y) * v39;
      v197 = mix(v197, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v26 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), v364);
    }
    let v366 = mix(v28, ng.y, 0.65);
    let v371 = smoothstep(0.36, 0.5, v366) * @fall(0.84, 0.93, v366);
    let v377 = ((smoothstep(0.36, 0.5, v28) * @fall(0.85, 0.94, v28)) * smoothstep(0.55, 0.7, ng.y)) * 0.9;
    let v379 = smoothstep(0.02, 0.2, v39);
    let v368 = (max(v371, v377) * v379) * smoothstep(0.05, 0.3, p.extra.z);
    v200 = v368;
    let v382 = v368 > 0.01;
    if (v382) {
      let v390 = @fall(18.0, 60.0, p.dist);
      let v392 = ws_tex(m, $noise, vec2f(((atan2(v9.z, v9.x) * 0.9) + (v8 * 0.0212766)), (wp.y * 0.005882353)), vec2f((v19 * 0.0212766), (p.ddx_pos.y * 0.005882353)), vec2f((v22 * 0.0212766), (p.ddy_pos.y * 0.005882353))).y;
      let v406 = smoothstep(0.52, 0.66, v392);
      let v414 = @detail(m, v14, 0.2702703, 0.53, v21, v24);
      var v416 = vec3f((((((@detail(m, (v14 + ((@noise(m, v14, 0.3703704, 0.0, v21, v24).xy - 0.5) * 0.38)), 0.05882353, 0.29, v21, v24).y - 0.5) * mix(0.55, 0.16, v390)) * @fall(120.0, 420.0, p.dist)) * (1.0 - (v406 * 0.7))) + 1.0));
      let v426 = v414.y - 0.5;
      v416 = v416 * (((v426 * 0.42) * v390) + 1.0);
      v416 = v416 * @tint(vec3f(0.72, 0.62, 0.7), ((v414.x * v390) * 0.4));
      var v435 = (vec2f(v426, (sin((v414.y * 19.0)) * 0.5)) * 0.4) * v390;
      let v442 = v390 > 0.01;
      if (v442) {
        let v443 = p.dist < 9.0;
        if (v443) {
          let v444 = @stone(m, v14, select(vec2f(dot(select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), v12), vec3f(-0.8443419, 0.2480254, 0.4749423)), 0.2480254), vec2f(-0.8443419, 0.4749423), v16), 0.17, 0.1699671, 0.9854497, 71.0, 0.5);
          let v450 = @fall(4.5, 9.0, p.dist);
          let v449 = v444.a * v450;
          v416 = v416 * (((v444.d * v450) * -0.55) + 1.0);
          v416 = mix(v416, mix(vec3f(0.7, 0.63, 0.7), vec3f(1.32, 1.28, 1.2), v444.b), v449);
          v435 = mix(v435, v444.c, v449);
        }
        let v460 = select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), v12);
        let v459 = @stone(m, v14, select(vec2f(dot(v460, vec3f(-0.8443419, 0.2480254, 0.4749423)), 0.2480254), vec2f(-0.8443419, 0.4749423), v16), 0.4, 0.7648422, 0.6442177, 31.0, 0.44);
        let v465 = @fall(12.0, 30.0, p.dist);
        let v464 = v459.a * v465;
        v416 = v416 * (((v459.d * v465) * -0.55) + 1.0);
        v416 = mix(v416, mix(vec3f(0.7, 0.63, 0.7), vec3f(1.32, 1.28, 1.2), v459.b), v464);
        v435 = mix(v435, v459.c, v464);
        let v475 = v460 * v435.x;
        let v476 = vec3f(0.0, v435.y, 0.0);
        let v478 = vec3f(v435.x, 0.0, v435.y);
        let v474 = select((v475 + v476), v478, v16);
        let v483 = normalize((vec3f(v9.z, 0.0, (v9.x * -1.0)) + vec3f(0.0001, 0.0, 0.0)));
        v2 = vec2f(dot(v474, v483), dot(v474, cross(v9.xyz, v483))) * v368;
      }
      v416 = v416 * @tint(vec3f(0.74, 0.66, 0.74), v406);
      v416 = v416 * @tint(vec3f(1.22, 1.14, 1.04), @fall(0.3, 0.42, v392));
      let v495 = v197 * 1.08;
      let v501 = mix((ws_tex(m, $strata, vec2f(0.5, ((v53 + 16.0) * 0.001953125)), vec2f(0.03125, 0.0), vec2f(0.0, 0.03125)).xyz * 1.12), v495, max(0.55, (clamp((v377 - v371), 0.0, 1.0) * 0.85))) * v416;
      v197 = mix(v197, v501, (v368 * 0.92));
    }
  }
  if (v50) {
    let v505 = ng.y > 0.55;
    if (v505) {
      let v509 = smoothstep(0.35, 0.6, @noise(m, wp.xz, 0.05882353, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).x);
      var v514 = vec4f(0.0);
      let v515 = p.dist < 170.0;
      if (v515) {
        let v512 = @fall(50.0, 170.0, p.dist);
        let v516 = @detail(m, wp.xz, 0.1428571, 0.13, p.ddx_pos.xz, p.ddy_pos.xz);
        let v528 = ((((((v516.y - 0.5) * 0.1) + ((@detail(m, wp.xz, 0.04347826, 0.57, p.ddx_pos.xz, p.ddy_pos.xz).y - 0.5) * 0.1)) - (v516.x * 0.035)) * 2.4) * v512) * v39;
        v197 = v197 * ((v528 * smoothstep(0.55, 0.8, ng.y)) + 1.0);
        let v534 = @detail(m, wp.xz, 0.04761905, 0.63, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v538 = abs(v534);
        let v546 = abs((ws_tex(m, $detail, (((wp.xz * 0.04761905) + 0.63) + vec2f(-0.003486302, 0.001961045)), (p.ddx_pos.xz * 0.04761905), (p.ddy_pos.xz * 0.04761905)).z - 0.5));
        v514 = (vec4f(smoothstep(0.06, 0.12, v534), smoothstep(0.06, 0.12, (v534 * -1.0)), max((v538 - v546), 0.0), max((v546 - v538), 0.0)) * ((v509 * 0.85) + 0.15)) * v512;
      }
      let v556 = v28 > 0.8;
      let v557 = p.dist < 420.0;
      let v558 = v556 && v557;
      if (v558) {
        let v561 = @detail(m, wp.xz, 0.125, 0.0, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v565 = abs(v561);
        let v572 = abs((ws_tex(m, $detail, ((wp.xz * 0.125) + vec2f(-0.004357878, 0.002451306)), (p.ddx_pos.xz * 0.125), (p.ddy_pos.xz * 0.125)).z - 0.5));
        let v581 = (vec4f(smoothstep(0.06, 0.12, v561), smoothstep(0.06, 0.12, (v561 * -1.0)), max((v565 - v572), 0.0), max((v572 - v565), 0.0)) * ((v509 * 0.75) + 0.25)) + v514;
        let v583 = @detail(m, wp.xz, 0.1960784, 0.27, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
        let v587 = abs(v583);
        let v595 = abs((ws_tex(m, $detail, (((wp.xz * 0.1960784) + 0.27) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.1960784), (p.ddy_pos.xz * 0.1960784)).z - 0.5));
        var v559 = v581 + (vec4f(smoothstep(0.06, 0.12, v583), smoothstep(0.06, 0.12, (v583 * -1.0)), max((v587 - v595), 0.0), max((v595 - v587), 0.0)) * v509);
        let v603 = @fall(14.0, 60.0, p.dist) * smoothstep(6.0, 11.0, p.dist);
        let v606 = v603 > 0.001;
        if (v606) {
          let v608 = @detail(m, wp.xz, 0.3703704, 0.41, p.ddx_pos.xz, p.ddy_pos.xz).z - 0.5;
          let v612 = abs(v608);
          let v620 = abs((ws_tex(m, $detail, (((wp.xz * 0.3703704) + 0.41) + vec2f(-0.005229453, 0.002941567)), (p.ddx_pos.xz * 0.3703704), (p.ddy_pos.xz * 0.3703704)).z - 0.5));
          v559 = v559 + (vec4f(smoothstep(0.06, 0.12, v608), smoothstep(0.06, 0.12, (v608 * -1.0)), max((v612 - v620), 0.0), max((v620 - v612), 0.0)) * v603);
        }
        let v628 = v200 * 0.85;
        let v630 = (1.0 - v628) * v39;
        v559 = v559 * ((((v630 * smoothstep(0.8, 0.93, v28)) * smoothstep(0.55, 0.8, ng.y)) * 1.6) * @fall(252.0, 420.0, p.dist));
        let v639 = dot(v197, vec3f(0.3, 0.5, 0.2));
        let v643 = clamp(v559.x, 0.0, 1.0);
        v197 = mix(v197, ((vec3f(v639) * vec3f(1.12, 1.04, 0.96)) + 0.03), (v643 * 0.7));
        let v646 = clamp(v559.y, 0.0, 1.0);
        v197 = v197 * (1.0 - (v646 * 0.25));
        let v650 = clamp(v559.z, 0.0, 0.5);
        let v653 = clamp(v559.w, 0.0, 0.5);
        v197 = v197 * ((1.0 + (v650 * 0.9)) - (v653 * 0.9));
      }
    }
  }
  let v668 = wp.y < 10.8;
  if (v668) {
    let v676 = 1.0 - v39;
    v197 = mix(v197, (mix(vec3f(0.08690125, 0.05112205, 0.03287592), vec3f(0.2590273, 0.1767743, 0.1011452), ((v26 * 0.4) + 0.34)) * mix(0.55, 1.0, smoothstep(4.0, 9.0, wp.y))), (@fall(8.5, 10.8, wp.y) * v676));
  }
  let v681 = v39 * 0.85;
  var v680 = normalize(mix(ng, v9.xyz, v681));
  let v684 = abs(v2.x);
  let v685 = abs(v2.y);
  let v687 = (v684 + v685) > 0.002;
  if (v687) {
    let v688 = v680.x * -1.0;
    let v689 = vec3f(v680.z, 0.0, v688);
    let v691 = normalize((v689 + vec3f(0.0001, 0.0, 0.0)));
    let v692 = v691 * v2.x;
    let v693 = v680 + v692;
    let v694 = cross(v680, v691);
    let v695 = v694 * v2.y;
    v680 = normalize((v693 + v695));
  }
  let v699 = v680;
  var v700 = vec3f(0.0);
  let v704 = (v699.y * 0.5) + 0.5;
  var v702 = mix(vec3f(0.7, 0.31, 0.23), vec3f(0.62, 0.41, 0.54), ((v704 * v704) * ((v704 * -2.0) + 3.0)));
  var v710 = 0.0;
  var v713 = vec3f(1.0);
  let v715 = normalize(v9.xyz);
  let v717 = length((wp - eye));
  let v719 = smoothstep(45.0, 170.0, v717) * 0.4;
  let v721 = normalize(mix(v699, v715, v719));
  let v714 = dot(v721, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v724 = dot(v699, vec3f(-0.9800037, 0.1960007, -0.03430013));
  let v732 = @fall(0.5, 0.85, v699.y);
  v700 = ((vec3f(5.3, 3.1, 1.28) * v9.w) * mix(clamp((max(v724, 0.0) / max(dot(v715, vec3f(-0.9800037, 0.1960007, -0.03430013)), 0.12)), 0.0, 2.0), 1.0, v719)) * v732;
  v710 = smoothstep(-0.15, 0.8, v714);
  v702 = v702 * @tint(vec3f(0.48, 0.56, 0.78), (v732 * @fall(-0.35, 0.25, v714)));
  let v741 = @fall(80.0, 150.0, wp.y);
  v713 = @tint(vec3f(0.22, 0.62, 1.6), ((v732 * @fall(-0.2, 0.45, v714)) * v741));
  v702 = v702 * v713;
  let v748 = normalize(mix(v699, v715, (v719 * 0.6)));
  let v745 = max(dot(v748, vec3f(0.9, 0.12, 0.42)), (dot(v748, vec3f(0.42, -0.1, 0.9)) * @fall(40.0, 60.0, length((wp.xz - vec2f(256.0, 186.0)))))) + (v103 * 0.3);
  v700 = v700 + ((mix((vec3f(1.7, 1.25, 1.15) * smoothstep(0.44, 0.72, v745)), vec3f(3.3, 2.3, 1.35), smoothstep(0.72, 0.98, v745)) * ((v103 * 1.1) + 1.0)) * ((v732 * v741) * smoothstep(0.0, 0.12, p.extra.z)));
  v702 = v702 * (((dot(v721, vec3f(-0.2, 0.25, -0.95)) * v732) * 0.6) + 1.0);
  let v778 = (dot(v699, vec3f(-0.8197172, 0.3397925, 0.4610909)) * 0.5) + 0.5;
  var v775 = mix(vec3f(0.34, 0.2, 0.36), vec3f(1.5, 0.76, 0.52), (v778 * v778));
  v775 = mix(vec3f(0.24, 0.17, 0.38), vec3f(2.4, 1.36, 0.74), v710);
  let v782 = smoothstep(0.0, 0.1, p.extra.z);
  let v783 = 1.0 - p.extra.z;
  let v787 = (((v782 * v783) * v783) * 5.5) * v713;
  v775 = v775 * v787;
  let v792 = (dot(v699, vec3f(0.62, -0.45, 0.64)) * 0.5) + 0.5;
  let v800 = v702 * (p.extra.z + ((v782 * 0.5) * v783));
  v700 = v700 + (((v800 + vec3f(0.01, 0.009, 0.016)) + (mix(vec3f(0.05, 0.03, 0.13), vec3f(0.12, 0.095, 0.21), (v792 * v792)) * (1.0 - v782))) * 1.8);
  v700 = v700 + v775;
  let v806 = vec3f(0.03637973, 0.01774621, 0.012866) * v713;
  v700 = v700 + v806;
  var v808 = vec3f(0.0);
  let v809 = max(dot(v699, vec3f(-0.8443419, 0.2480254, 0.4749423)), 0.0) * smoothstep(0.0, 0.03, p.extra.z);
  let v814 = v809 > 0.0;
  if (v814) {
    let v833 = (wp.xz + (vec2f(-3.404255, 1.914894) * (700.0 - wp.y))) * 0.003846154;
    v808 = (((((((vec3f(0.6, 0.7, 1.1) * mix(1.0, 0.45, smoothstep(0.5, 0.85, p.extra.z))) * (1.0 - p.sun)) * p.extra.w) + p.sun) * @tint(vec3f(0.22, 0.6, 1.5), ((@fall(0.15, 0.65, v724) * @fall(0.35, 0.7, v699.y)) * v741))) * vec3f(4.6895, 3.1295, 1.992)) * v809) * (1.0 - (mix(0.22, smoothstep(0.52, 0.68, ws_tex(m, $cloud, ((vec2f(dot(v833, vec2f(-0.8715755, 0.4902612)), dot(v833, vec2f(-0.4902612, -0.8715755))) * vec2f(0.42, 0.6)) + vec2f((p.time * 0.006), 0.31)), vec2f(0.0), vec2f(0.0)).x), @fall(150.0, 240.0, v717)) * 0.5));
  }
  let v848 = v197.xyz;
  let v849 = v700 * v94.x;
  let v851 = (v849 + p.col.rgb) + v808;
  return v848 * v851;
}` },
};
