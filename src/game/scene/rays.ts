/**
 * An experiment: rays of light. Sunbeams through trees and over hills, and in a
 * storm the light of the funnel breaking out through its dust.
 *
 * The well known way (GPU Gems 3, chapter 13): keep only what gives light (the
 * open sky near the sun, or the bright streaks of the storm), then smear it
 * away from the light on the screen. Three passes of six looks, each a sixth of
 * the step before, look like 216. All at a quarter of the size, and nothing at
 * all runs while there is no light to see.
 */
import { HalfFloatType, LinearFilter, MeshBasicNodeMaterial, QuadMesh, RenderTarget, Vector2, Vector3, type Camera, type Node, type Texture, type WebGPURenderer } from 'three/webgpu';
import { Fn, Loop, atan, luminance, mix, renderGroup, screenUV, sin, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { renderPass } from './stage';

const LOOKS = 6;
/** How far a ray reaches, as a share of the way to the light. */
const REACH = 0.62;

const target = () => new RenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
const _at = new Vector3();
const _ahead = new Vector3();

export interface RayLight {
  /** Where it is, or for the sun which way. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** `scene`: its alpha is 0 where the sky is open. */
export function createRays(scene: Texture) {
  const [a, b] = [target(), target()];
  const centre = uniform(new Vector2(0.5, 0.5)).setGroup(renderGroup);
  const aspect = uniform(1).setGroup(renderGroup);
  /** 0 the sun, 1 the storm. */
  const storm = uniform(0).setGroup(renderGroup);
  const clock = uniform(0).setGroup(renderGroup);
  const strength = uniform(0).setGroup(renderGroup);
  const tint = uniform(new Vector3(1, 1, 1)).setGroup(renderGroup);

  const pick = new MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
  pick.colorNode = Fn(() => {
    const s = texture(scene, screenUV);
    const from = screenUV.sub(centre).mul(vec2(aspect, 1));
    const off = from.length();
    // Shafts, that slowly turn into each other: broad ones with finer ones in them.
    const a = atan(from.y, from.x);
    const shafts = sin(a.mul(11).add(clock.mul(0.13))).mul(sin(a.mul(7).sub(clock.mul(0.09)))).mul(0.6).add(sin(a.mul(29).sub(clock.mul(0.17))).mul(0.25)).add(0.42).clamp(0.06, 1);
    const open = s.a.oneMinus().clamp(0, 1);
    const sun = tint.mul(open).mul(smoothstep(0.6, 0, off).pow(1.5)).mul(shafts);
    const glow = s.rgb.mul(smoothstep(0.55, 1.1, luminance(s.rgb))).min(vec3(3)).mul(smoothstep(0.55, 0.05, off)).mul(shafts.mul(0.7).add(0.3));
    return vec4(mix(sun, glow, storm), 1);
  })();
  const smear = (from: Texture, step: number) => {
    const m = new MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
    m.colorNode = Fn(() => {
      const way = centre.sub(screenUV).mul(REACH * step);
      const sum = vec3(0).toVar();
      Loop({ start: 0, end: LOOKS }, ({ i }) => {
        const k = i.toFloat().div(LOOKS);
        sum.addAssign(texture(from, screenUV.add(way.mul(k))).rgb.mul(k.mul(step * 0.8).oneMinus()));
      });
      return vec4(sum.div(LOOKS), 1);
    })();
    return m;
  };
  const passes: [QuadMesh, RenderTarget][] = [
    [new QuadMesh(pick), a],
    [new QuadMesh(smear(a.texture, 1)), b],
    [new QuadMesh(smear(b.texture, 1 / LOOKS)), a],
    [new QuadMesh(smear(a.texture, 1 / LOOKS ** 2)), b],
  ];

  return {
    texture: b.texture,
    strength: strength as unknown as Node<'float'>,
    /** `?norays` in the address turns them off, to compare. */
    on: !new URLSearchParams(globalThis.location?.search ?? '').has('norays'),
    /**
     * Points it at the stronger of the two lights. `sun`: which way it stands and
     * how strong; `funnel`: where the storm glows and how strong.
     */
    aim(camera: Camera, sun: RayLight, sunny: number, colour: { x: number; y: number; z: number }, funnel: RayLight | null, stormy: number): void {
      clock.value = (performance.now() / 1000) % 10000;
      const useStorm = !!funnel && stormy > 0.15;
      camera.getWorldDirection(_ahead);
      if (useStorm) _at.set(funnel.x, funnel.y, funnel.z).sub(camera.position);
      else _at.set(sun.x, sun.y, sun.z).multiplyScalar(500);
      const facing = _at.dot(_ahead) / Math.max(1e-3, _at.length());
      _at.add(camera.position).project(camera);
      const [x, y] = [_at.x * 0.5 + 0.5, 0.5 - _at.y * 0.5];
      // Gone well before the light is so far off the picture that the rays run side by side.
      const off = Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5));
      const seen = facing <= 0.05 ? 0 : Math.max(0, Math.min(1, (1.5 - off) / 0.7));
      centre.value.set(x, y);
      storm.value = useStorm ? 1 : 0;
      tint.value.set(colour.x, colour.y, colour.z);
      const most = useStorm ? 1.7 * (stormy - 0.15) : 1.15 * sunny * Math.max(0, 1 - stormy / 0.15);
      strength.value = this.on ? seen * most : 0;
    },
    render(renderer: WebGPURenderer) {
      if (strength.value < 0.005) return;
      for (const [q, t] of passes) renderPass(renderer, q, q.camera, t);
    },
    async compile(renderer: WebGPURenderer) {
      const prev = renderer.getRenderTarget();
      try {
        for (const [q, t] of passes) {
          renderer.setRenderTarget(t);
          await renderer.compileAsync(q, q.camera);
        }
      } finally {
        renderer.setRenderTarget(prev);
      }
    },
    resize(width: number, height: number) {
      const [w, h] = [Math.max(1, Math.round(width / 4)), Math.max(1, Math.round(height / 4))];
      a.setSize(w, h);
      b.setSize(w, h);
      aspect.value = width / height;
    },
    dispose() {
      a.dispose();
      b.dispose();
      for (const [q] of passes) (q.material as MeshBasicNodeMaterial).dispose();
    },
  };
}
