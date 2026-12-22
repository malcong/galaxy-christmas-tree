// 远景缓存使用 sRGB，光带与树的反射先在 HDR 空间合成。
export const COMPOSITE_FS = /* glsl */ `
uniform sampler2D u_scene;
uniform sampler2D u_bloom;
uniform sampler2D u_scenery;
uniform sampler2D u_nebula;
uniform vec4 u_crescent; // 中心 UV、每屏高的半径数、单像素对应的半径比例
uniform float u_moonVisibility;
uniform float u_skyTime;
uniform float u_bloomStrength;
uniform float u_exposure;
uniform float u_aspect;
uniform vec3 u_skyBase;
uniform vec3 u_skyGlow;
uniform vec3 u_floorHaze;
uniform vec3 u_light;
uniform float u_time;
uniform float u_waterLevel;
uniform float u_starY;
uniform float u_starVisibility;
uniform float u_treeVisibility;
uniform float u_scatter;
uniform float u_intro;
varying vec2 vUv;

// 直接在输出像素上求两圆之差，避开 WebKit 对 Canvas 叠加光晕的差异。
vec3 moonlight(vec3 sky) {
  vec2 p = (vUv - u_crescent.xy) * vec2(u_aspect, 1.0) * u_crescent.z;
  if (u_moonVisibility <= 0.0 || dot(p, p) >= 6.25) return sky;
  float r = length(p);
  float d = max(r - 1.0, 1.055 - length(p - vec2(0.39, 0.31)));
  float aa = 0.72 * u_crescent.w;
  float mask = 1.0 - smoothstep(-aa, aa, d);
  float halo = (0.19 * exp(-9.0 * abs(d)) + 0.095 * exp(-1.9 * abs(d)))
             * (1.0 - smoothstep(1.5, 2.5, r))
             * (1.0 - smoothstep(0.12, 0.66, dot(p, vec2(0.78, 0.62))));
  vec3 ivory = mix(vec3(1.0, 0.81, 0.51), vec3(1.0, 0.97, 0.82), smoothstep(-1.0, 0.45, p.y));
  vec3 lit = mix(sky + vec3(1.0, 0.69, 0.38) * halo, ivory, mask);
  return mix(sky, lit, u_moonVisibility);
}

vec3 landscape(vec2 uv) {
  vec3 night = texture2D(u_scenery, vUv).rgb;
  float f = vUv.x;
  float y = vUv.y;
  float side = smoothstep(0.12, 0.46, abs(uv.x));
  float mist = 1.0 - smoothstep(0.0, 0.36, abs(y - 0.38));
  float t = u_skyTime;
  if (y > 0.315) {
    // 两条极光褶皱的相位分别演进。高光沿星屑流动，左侧给寄语留出暗部。
    float curtain = 0.54 + f * f * 0.43 + 0.064 * sin(f * 10.0 + t * 0.16)
                  + 0.023 * sin(f * 18.0 - t * 0.11);
    float d = y - curtain;
    float veil = exp(-abs(d) * (d < 0.0 ? 45.0 : 9.0));
    float ray = sin(f * 136.0 + y * 12.0 + t * 0.45 + sin(f * 52.0 - t * 0.38) * 6.0);
    night += mix(vec3(0.045, 0.105, 0.26), vec3(0.024, 0.34, 0.29), f)
      * veil * (0.55 + 0.12 * ray) * (0.45 + 0.55 * side);
    night += vec3(0.065, 0.055, 0.175) * exp(-abs(d + 0.05 + 0.021 * sin(25.0 * f + t * 0.22)) * 26.0);
    night *= 1.0 + smoothstep(0.38, 0.9, night.b) * 0.18 * sin(f * 113.0 + y * 31.0 + t * 1.7);
  } else if (y < 0.291) {
    night *= 0.80 + 0.19 * sin(y * 527.0 + 1.9 * sin(f * 37.0 + t) + t * 1.25);
  }
  vec3 sky = u_skyBase + u_skyGlow * (1.0 - smoothstep(0.0, 0.93, length(uv)));
  sky += u_floorHaze * mist;
  // 冷暖随主题渐变，金色的灯火和月光保留本色。
  vec3 tint = vec3(0.70, 0.77, 0.88) + u_light * vec3(0.28, 0.38, 0.38);
  night *= mix(tint, vec3(1.0), smoothstep(0.07, 0.4, night.r));
  night *= (0.49 + 0.51 * side) * (1.0 - 0.34 * smoothstep(0.83, 1.0, y));
  vec3 landscapeColor = moonlight(night) + sky * 0.24;
  if (u_scatter <= 0.0) return landscapeColor;
  vec2 field = uv / vec2(max(2.0, u_aspect), max(1.0, u_aspect * 0.5));
  field *= 0.95 + 0.012 * sin(t * 0.18);
  vec3 dust = texture2D(u_nebula, field + 0.5).rgb;
  return mix(landscapeColor, dust + sky * 0.82, u_scatter);
}

vec3 reflection(float depth) {
  // 同一帧的树和光晕在水面倒映。短波打碎高光，长波使倒影缓慢起伏。
  float row = vUv.y * 960.0;
  float wave = sin(row * 0.59 + u_time * 1.9) + sin(row * 0.23 - u_time * 1.4);
  float ripple = sin(row * 2.3 + 1.7 * wave + vUv.x * 19.0);
  vec2 st = vec2(vUv.x, u_waterLevel + depth * 1.19);
  st.x += (wave + ripple) * (0.003 + depth * 0.085) / u_aspect;
  st.y += ripple * 0.009;
  vec3 blurred = texture2D(u_bloom, st).rgb;
  vec3 glint = texture2D(u_scene, st).rgb;
  float broken = 0.6 + 0.4 * ripple;
  return (blurred * 0.86 + min(glint, vec3(2.5)) * 0.27) * broken
    * smoothstep(0.0, 0.024, depth) * exp(-depth * 7.5);
}

void main() {
  vec2 uv = (vUv - 0.5) * vec2(u_aspect, 1.0);
  vec3 sky = landscape(uv);
  // 松枝在夜景中遮挡一部分天光。以投影后的树高作软遮罩。
  float height = max(0.1, u_starY - u_waterLevel);
  float level = (vUv.y - u_waterLevel) / height;
  float shade = 1.0 - smoothstep(0.18, 0.46, abs(uv.x) / height + level * 0.4);
  float crown = smoothstep(0.0, 0.13, level) * (1.0 - smoothstep(0.78, 1.0, level));
  float growth = smoothstep(0.025, 0.745, u_intro);
  shade *= smoothstep(level - 0.12, level + 0.15, growth);
  sky *= 1.0 - shade * crown * 0.92 * u_treeVisibility;
  vec3 hdr = texture2D(u_scene, vUv).rgb
           + texture2D(u_bloom, vUv).rgb * u_bloomStrength;
  float depth = u_waterLevel - vUv.y;
  if (depth > 0.0 && u_treeVisibility > 0.001) {
    hdr += reflection(depth) * u_treeVisibility;
  }
  vec2 pool = vec2(uv.x, depth * 6.0);
  hdr += u_light * 0.14 * exp(-dot(pool, pool) * 14.0) * u_treeVisibility;

  // 随相机投影的树顶星芒，点亮时向两侧拉开，然后沉静下来。
  vec2 p = vec2(uv.x, vUv.y - u_starY);
  float flash = 1.0 - smoothstep(0.79, 1.0, u_intro);
  float flare = exp(-abs(p.y) * 900.0 - abs(p.x) * (20.0 - flash * 11.0));
  float halo = exp(-length(p) * 17.0);
  hdr += u_light * (halo * 0.46 + flare * (1.0 + 0.12 * sin(u_time * 2.1)))
        * u_starVisibility * (1.0 + 2.2 * flash);

  vec3 color = 1.0 - exp(-max(hdr, vec3(0.0)) * u_exposure);
  float vig = 1.0 - 0.22 * smoothstep(0.42, 1.38, length((vUv - 0.5) * 2.0));
  vec3 finalCol = (sky + color * (1.0 - sky)) * vig;
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  gl_FragColor = vec4(finalCol + (grain - 0.5) / 255.0, 1.0);
}
`;
