import * as THREE from 'three';
import { helixPoint, ribbonWidth } from './TreeParticles.js';

const RIBBON_VS = /* glsl */ `
attribute float aEdge;
attribute float aProgress;

out float v_edge;
out float v_progress;
out float v_facing;

void main() {
  vec3 p = position;
  vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
  vec4 clip = projectionMatrix * mvPos;
  gl_Position = clip;

  vec4 axisClip = projectionMatrix * vec4(modelViewMatrix[3].xyz + modelViewMatrix[1].xyz * p.y, 1.0);
  v_facing = clamp((axisClip.w - clip.w) / max(length(p.xz), 0.05), -1.0, 1.0);
  v_edge = aEdge;
  v_progress = aProgress;
}
`;

const RIBBON_FS = /* glsl */ `
uniform float u_time;
uniform float u_scatter;
uniform float u_intro;
uniform vec3 u_ribbonColor;

in float v_edge;
in float v_progress;
in float v_facing;

out vec4 fragColor;

void main() {
  float fadeScatter = 1.0 - smoothstep(0.0, 0.48, u_scatter);
  if (fadeScatter <= 0.001) discard;

  float ribbonFront = smoothstep(0.025, 0.745, u_intro);
  float reveal = 1.0 - smoothstep(ribbonFront - 0.06, ribbonFront + 0.01, v_progress);
  if (reveal <= 0.001) discard;

  float center = pow(max(0.0, 1.0 - abs(v_edge)), 0.80);
  float shimmer = 0.84 + 0.16 * sin(v_progress * 200.0 - u_time * 1.6);
  float envelope = smoothstep(0.0, 0.018, v_progress) * (1.0 - smoothstep(0.97, 1.0, v_progress));
  float depth = 0.035 + 0.965 * smoothstep(-0.34, 0.55, v_facing);

  float leadGlow = exp(-pow(abs(v_progress - ribbonFront) * 18.0, 2.0))
    * (1.0 - smoothstep(0.71, 0.78, u_intro));
  depth = mix(depth, 1.0, leadGlow * 0.7);

  float c1 = fract(u_time * 0.155);
  float c2 = fract(u_time * 0.155 + 0.5);
  float d1 = v_progress - c1;
  if (d1 > 0.5) d1 -= 1.0; else if (d1 < -0.5) d1 += 1.0;
  float comet1 = exp(-pow(abs(d1) * (d1 > 0.0 ? 34.0 : 11.5), 2.0));

  float d2 = v_progress - c2;
  if (d2 > 0.5) d2 -= 1.0; else if (d2 < -0.5) d2 += 1.0;
  float comet2 = exp(-pow(abs(d2) * (d2 > 0.0 ? 34.0 : 11.5), 2.0)) * 0.72;

  float comet = (comet1 + comet2) * smoothstep(0.85, 1.0, u_intro) * fadeScatter * envelope;

  // 三股细金线以略有差异的波长交缠。用屏幕导数保持远处的亮边柔和。
  float wave = v_progress * 71.0 - u_time * 0.74;
  float strand = v_edge - 0.28 * sin(wave);
  float lace = v_edge + 0.52 * sin(wave * 0.72 + 0.93);
  float thread = v_edge - 0.78 * cos(wave * 0.54 + 1.28);
  float aa = max(0.035, fwidth(v_edge) * 0.8);
  float filaments = 1.0 - smoothstep(0.0, aa + 0.07, abs(strand))
    + (1.0 - smoothstep(0.0, aa + 0.035, abs(lace))) * 0.65
    + (1.0 - smoothstep(0.0, aa, abs(thread))) * 0.60;
  float shine = 0.42 + 0.90 * comet + leadGlow;
  float intensity = (0.070 * center * shimmer + filaments * 0.055 / aa) * shine;
  intensity += (leadGlow * 0.50 + comet * 0.17) * center;
  vec3 col = u_ribbonColor * depth * intensity * envelope * fadeScatter * reveal;
  fragColor = vec4(col, 1.0);
}
`;

export class RibbonMesh {
  constructor(initialTheme) {
    this.geometry = this._buildGeometry();
    this.uniforms = {
      u_time: { value: 0 },
      u_scatter: { value: 0 },
      u_intro: { value: 0 },
      u_ribbonColor: { value: new THREE.Vector3(...initialTheme.ribbonColor) },
    };

    this.material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: this.uniforms,
      vertexShader: RIBBON_VS,
      fragmentShader: RIBBON_FS,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      blending: THREE.AdditiveBlending,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
  }

  _buildGeometry() {
    const samples = 900;
    const positions = [];
    const edges = [];
    const progresses = [];
    const indices = [];

    for (let i = 0; i < samples; i++) {
      const t = i / (samples - 1);
      const [r0, a0, y0] = helixPoint(t);
      const w = ribbonWidth(t) * 1.08;
      const cosA = Math.cos(a0);
      const sinA = Math.sin(a0);

      for (const side of [-1, 1]) {
        const r = r0 - side * w * 0.36;
        const y = y0 + side * w;
        positions.push(r * cosA, y, r * sinA);
        edges.push(side);
        progresses.push(t);
      }
    }
    for (let i = 0; i < samples - 1; i++) {
      const b = i * 2;
      indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setAttribute('aEdge', new THREE.Float32BufferAttribute(edges, 1));
    geom.setAttribute('aProgress', new THREE.Float32BufferAttribute(progresses, 1));
    geom.setIndex(indices);
    return geom;
  }

  update(elapsed, scatterFactor, ribbonColor, introProgress = 1) {
    this.uniforms.u_time.value = elapsed;
    this.uniforms.u_scatter.value = scatterFactor;
    this.uniforms.u_intro.value = introProgress;
    this.uniforms.u_ribbonColor.value.copy(ribbonColor);
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
