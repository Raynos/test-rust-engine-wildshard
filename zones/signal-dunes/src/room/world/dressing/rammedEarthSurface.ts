/** Caliche and limewash on Lastwater's walls. The builder supplies the
 * breaks, repairs, lift edges and stone colour in the mesh. */
export const rammedEarthSurface = /* glsl */ `
  vec2 rub = vec2(wp.x * .43 + wp.z * .67 + wp.y * .17,
                  wp.y * 1.29 + wp.z * .31 - wp.x * .19);
  vec3 grit = texture2D(uNoiseTex, rub * 3.27 + nB.ba * .19).rgb;
  float scuff = smoothstep(.36, .69, .68 * nA.r + .32 * nB.b);
  float salt = smoothstep(.46, .78, .66 * nA.a + .34 * nB.g);
  float pore = smoothstep(.72, .89, grit.g) * smoothstep(.40, .65, nB.r);
  c *= .875 + .147 * scuff + .080 * (grit.r - .5) - .121 * pore;
  c = mix(c, c * vec3(1.04, 1.025, .984) + vec3(.022, .014, .008), .37 * salt);
  dustK = .87;
`;
