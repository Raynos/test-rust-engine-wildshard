import { replaceChunk } from '../air.ts';

/** A growth coordinate belongs to the valve, even when it hinges into the light.
 * The relief is already modelled. Here the thin growth rings split and pick up
 * fine red sand in the lee. Keep the smooth wet finish on the mouth and gills. */
export function calcite(shader: {vertexShader:string;fragmentShader:string}) {
  shader.vertexShader='attribute vec3 valve; varying vec3 vValve;\n'+
    replaceChunk(shader.vertexShader,'#include <begin_vertex>', '#include <begin_vertex>\nvValve=valve;');
  shader.fragmentShader='varying vec3 vValve;\n'+shader.fragmentShader;
  const apply=(chunk:string,code:string)=>{
    const anchor='#include <'+chunk+'>';
    shader.fragmentShader=replaceChunk(shader.fragmentShader,anchor,anchor+'\n'+code);
  };
  apply('roughnessmap_fragment',/*glsl*/ `
    float mantle=step(.5, vValve.z);
    vec2 shell=vValve.xy;
    float reach=length(shell+vec2(.005));
    float wave=(reach+shell.y*.119+bnA.g*.153+bnB.b*.05+bnC.a*.016);
    float phase=wave*22.;
    float grow=1.-smoothstep(.08,.22,abs(fract(phase)-.5));
    float lod=1.-smoothstep(.175,.6, fwidth(phase));
    float column=atan(shell.y+.00001,shell.x+.00001)*3.024 + bnB.a*.69 + vValve.z*.267;
    float vein=sin(column*6.28318);
    float shade=sin(4.*phase*.38+.18*vein)*.5+.5;
    float rust=smoothstep(.445,.76,bnA.a*.5+bnB.r*.32+bnC.b*.18+.13*vein);
    float edge=smoothstep(.82,.973,reach);
    float chalk=mantle*(1.-vGlow);
    float damage=smoothstep(.49,.54,bnC.b*.82+bgA.r*.18) * rust;
    float pores=smoothstep(.595,.75,bgA.b*.31+bnC.g*.69);
    vec3 worn=mix(vec3(.947,.953,.94),vec3(.63,.34,.19),rust);
    worn*= (1.+.072*vein+.091*shade + .177*(bnC.a-.55)) * (1.-.36*damage);
    worn*= 1.-.27*grow*lod-.41*pores*bgK;
    worn=mix(worn,vec3(1.05,.989,.882),edge*.6);

    // Pigment and sediment grow outwards with the valve. They follow
    // its own coordinates even when the shoulder is torn free.
    float band=reach+.023*(bnB.b-.5)+.011*vein+.013*(bnC.r-.5);
    float wet=mantle*(1.-smoothstep(.027,.094,abs(band-.841)));
    float lip=mantle*smoothstep(.924,.991,band);
    float fan=sin(column*2.98+4.77*band+1.28*sin(phase*.57));
    float ray=smoothstep(.22,.84,fan+.29*vein+.19*bnB.r)*smoothstep(.09,.79,band);
    float grooves=1.-smoothstep(.005,.023,abs(band-.719));
    float kelp=smoothstep(.32,.73,.29*bnA.g+.27*bnB.b+.44*ray);
    worn*=mix(vec3(.91,.96,1.),vec3(.19,.105,.115),kelp*.89*(1.-lip));
    worn*=1.-.47*grooves*(.45+.55*rust);
    diffuseColor.rgb*=mix(vec3(1.),worn,chalk);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.014,.054,.066)*(.5+.8*bnC.r),wet*.82);
    diffuseColor.rgb += (1.-mantle)*vec3(.013,.009,.006);
    float eyeAA=min(.42,1.16*fwidth(reach));
    // Preserve the slit as the iris falls below a pixel. The wet highlight
    // follows the cornea, so the eye reads through a turn of the face.
    if (vValve.z<-.5) {
      float r=length(shell);
      float aperture=length((shell+vec2(.045,.086))*vec2(4.1+1.38*uTele,1.38));
      float aa=eyeAA;
      float pupil=smoothstep(.87-aa,1.+aa,aperture);
      float iris=1.-smoothstep(.769-aa,1.01+aa,r);
      float spoke=sin(atan(shell.y+.0001,shell.x+.0001)*33.+9.2*bnC.g+2.3*r);
      float lid=1.-smoothstep(.24,.92,shell.y+.34*abs(shell.x));
      float hot=1.-smoothstep(.14,.89,r);
      vec3 amber=mix(vec3(.67,.099,.014),vec3(1.,.44,.044),hot);
      amber*= (.93+.24*spoke*bgK+.62*(bgA.a-.5))*(.21+.77*lid);
      float scar=step(vValve.z,-1.5)*smoothstep(.08,.55,bnB.a+bnC.a*.24);
      amber=mix(amber,vec3(.026,.045,.047),scar);
      diffuseColor.rgb=mix(diffuseColor.rgb,amber*pupil+vec3(.002,.002,.004),iris);
      diffuseColor.rgb+=scar*iris*vec3(.096,.173,.149)*bnC.b;
      totalEmissiveRadiance+=amber*iris*pupil*(.51+uTele*.92);
    }
    float micro = chalk * (.004*grow*lod + .0075*damage + .003*pores*bgK + .014*rust + .007*vein);
  `);
  apply('lights_physical_fragment',/*glsl*/ `
    material.roughness=mix(material.roughness,.62+.20*rust-.22*edge,mantle);
    material.roughness=mix(material.roughness,.224,clamp(vGlow+wet+lip*.27,0.,1.));
    // The laminae at the hinge return a blue-green glint head on, with
    // copper at a grazing angle. This stays in the direct specular lobe.
    float angle=clamp(dot(normal,normalize(vViewPosition)),0.,1.);
    vec3 nacre=mix(vec3(.29,.106,.038),vec3(.043,.218,.226),smoothstep(.19,.72,angle+.1*vein));
    material.specularColor=mix(material.specularColor,nacre,wet*.89);
    if (vValve.z<-.5) {
      float lens=1.-smoothstep(.9,1.12,reach);
      material.roughness=mix(material.roughness,.131,lens);
      material.specularColor=mix(material.specularColor,vec3(.135,.107,.076),lens);
    }
    material.roughness=max(.12, material.roughness);
  `);
  apply('normal_fragment_maps',/*glsl*/ `
    // Screen derivatives of the material's own height. The skinned position supplies
    // the tangent plane, so the sun still travels across the teeth when the arm turns.
    vec3 dpU=dFdx(-vViewPosition), dpV=dFdy(-vViewPosition);
    vec3 crossU=cross(dpV,normal), crossV=cross(normal,dpU);
    float dv=dot(dpU,crossU);
    vec3 grad=dFdx(micro)*crossU+dFdy(micro)*crossV;
    normal=normalize(normal - sign(dv)*grad / max(abs(dv),1e-7)*.26);
  `);
}
