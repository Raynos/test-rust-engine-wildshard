// The wheel runs around u, up from the foot to v=1, then down inside
// the mouth. Integral repeats on u keep the whole firing on the wheel
// seam. Even the jug carried in a hand keeps its pores when it turns.
export const ceramicSurface = /* glsl */ `
    const float tau = 6.28318530718;
    float glazeKind = floor(vPUv.x * .5);
    float u = vPUv.x - glazeKind * 2.;
    float h = 1. - abs(1. - vPUv.y);
    float outside = 1.-smoothstep(1.,1.021,vPUv.y);
    float depth = max(0.,vPUv.y-1.);
    vec2 q = vec2(u,vPUv.y);
    vec4 slip = texture2D(uNoiseTex,q * vec2(2.,.76) + vec2(.027,.382)*glazeKind);
    vec4 fire = texture2D(uNoiseTex,q * vec2(5.,2.25) + .23 * slip.rb);
    vec4 grit = texture2D(uNoiseTex,q * vec2(29.,13.2) + .29 * fire.ba);
    vec4 grog = texture2D(uNoiseTex,q * vec2(71.,39.8) + .27 * grit.gb);
    float closeK = 1. - smoothstep(.012,.041,max(fwidth(q.x),fwidth(q.y)*.51));
    float oxide = .57 * slip.r + .26 * fire.g + .17 * grit.a;
    c *= .713 + .69 * oxide + .51 * (grit.r - .51) + .49 * (grog.a - .52);
    c = mix(c, c * vec3(.69,.5,.48), .84 * smoothstep(.44,.77,slip.b*.51+fire.r*.54));
    float wheel = h * 26. + (slip.r - .5) * .45 + .18*(fire.b-.5);
    float turns = cos(tau * wheel) * clamp(1. - 1.6 * fwidth(wheel), 0., 1.);
    c *= 1. + turns * (.044+.09*(slip.a-.53));
    float salt = smoothstep(.631,.792,.48 * grit.b + .21 * fire.a + .38 * grog.r) * closeK;
    float pore = smoothstep(.631,.809,grit.g*.53+grog.b*.62)*closeK;
    float rim = smoothstep(.921,.976,h + .034 * (grit.g - .5));
    float chip = smoothstep(.515,.74,.73*grog.g+.37*fire.b)*rim*closeK;
    float wet = .08 + .21 * smoothstep(.42,.69,slip.a);
    if (glazeKind > 1.5) {
      // Slowly varying lengths of coloured slip around the mouth.
      float drip = pow(.5 + .5 * cos(tau * (11. * u + .39 * fire.a)), 2.2);
      float edge = .83 + .13 * (slip.g-.5) - drip * (.028 + .16 * fire.g) + .036 * (grit.r - .5);
      float glazed = smoothstep(edge - .014,edge + .009,h) * (1. - .51 * salt);
      vec3 slipDye = mix(vec3(.014,.046,.047),vec3(.081,.244,.203),oxide*fire.g*1.85);
      c = mix(c, slipDye, glazed * .91);
      c += rim * .037 * vec3(.97,.77,.54);
      wet += glazed * .59;
    } else if (glazeKind > .5) {
      // Two hairlines around indigo diamonds, lost in patches on the shoulder.
      float stroke = h + (slip.g - .5) * .016;
      float band = abs(stroke - .722);
      float rhombus = abs(fract(17.*u + .5) - .5) * 1.69 + band * 10.4;
      float line = 1. - smoothstep(.046,.125,abs(rhombus - .68));
      float rails = 1. - smoothstep(.006,.018,abs(band - .068));
      float pale = 1. - smoothstep(.042,.079,band);
      float brush = outside*(1. - .67 * salt)*smoothstep(.22,.51,.41*fire.a+.72*grit.r);
      c = mix(c, vec3(.485,.319,.169), pale * (.53 + .31 * oxide)*brush);
      c = mix(c, vec3(.027,.062,.073), max(line,rails)*brush*.91);
      wet += (line * .17 + rails * .28 + pale * .08) * brush;
    }
    c *= 1. - .4*pore - .14*rim;
    c = mix(c, vec3(.569,.358,.19)*(.65+grit.r), min(.76,chip*.77 + salt*.49));
    float cavity = .317 + .683 * (1.-smoothstep(.025,.446,depth));
    c *= cavity;
    // The clay opposite the opening catches diffuse light from the rim.
    totalEmissiveRadiance += uAmbSky*vec3(.126,.049,.024)*smoothstep(.017,.29,depth);
    float relief = (.0015*fire.r+.0024*grit.g+.0014*grog.b+.00038*turns-.0016*pore-.003*chip)
      * closeK * (1.-.63*wet);
    normal=wornNormal(normal,-vViewPosition,relief,.32,.193);
    vec3 N=normalize((vec4(normal,0.)*viewMatrix).xyz);
    float shine = pow(max(0.,dot(N,normalize(Vw+uSunDir))), mix(19.,111.,wet));
    float grazing = pow(1. - abs(dot(N,Vw)), 3.);
    totalEmissiveRadiance += cavity*(uSunColor * shine * (.063 + .33 * wet) * (1. - .73 * salt)
      * objectShadow(wp,wN) + uSkyHorizon * (.024 + .082 * wet) * grazing);
    dustK = .114*outside;
`;
