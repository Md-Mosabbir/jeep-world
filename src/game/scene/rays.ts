/**
 * An experiment: rays of light. Sunbeams through trees and over hills, and in a
 * storm the light of the funnel breaking out through its dust.
 *
 * The well known way (GPU Gems 3, chapter 13): keep only what gives light (the
 * open sky near the sun, or the bright streaks of the storm), then smear it
 * away from the light on the screen. Three passes of six looks, each a sixth of
 * the step before, look like 216. The sun's light is smeared twice, with and
 * without what stands in its way: where they differ there is a ray, and an open
 * sky has none. All at a quarter of the size, and nothing at
 * all runs while there is no light to see.
 */
import { HalfFloatType, LinearFilter, MeshBasicNodeMaterial, QuadMesh, RenderTarget, Vector2, Vector3, type Camera, type Node, type Texture, type WebGPURenderer } from 'three/webgpu';
import { Fn, Loop, luminance, mix, renderGroup, screenUV, step, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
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
  const strength = uniform(0).setGroup(renderGroup);
  const tint = uniform(new Vector3(1, 1, 1)).setGroup(renderGroup);

  const px = uniform(new Vector2()).setGroup(renderGroup);
  const pick = new MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
  pick.colorNode = Fn(() => {
    const s = texture(scene, screenUV);
    const off = screenUV.sub(centre).mul(vec2(aspect, 1)).length();
    const al = (x: number, y: number) => texture(scene, screenUV.add(px.mul(vec2(x, y)))).a;
    const solid = al(-1, -1).add(al(1, -1)).add(al(-1, 1)).add(al(1, 1)).mul(0.25).clamp(0, 1);
    // Red: the light that gets through. Green: the same light with nothing in its way.
    const halo = smoothstep(0.75, 0, off).pow(1.5);
    const sun = vec3(halo.mul(solid.oneMinus()), halo, 0);
    const glow = s.rgb.mul(smoothstep(0.55, 1.1, luminance(s.rgb))).min(vec3(3)).mul(smoothstep(0.55, 0.05, off));
    return vec4(mix(sun, glow, storm), 1);
  })();
  const smear = (from: Texture, size: number) => {
    const m = new MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
    m.colorNode = Fn(() => {
      const way = centre.sub(screenUV).mul(REACH * size);
      const sum = vec3(0).toVar();
      Loop({ start: 0, end: LOOKS }, ({ i }) => {
        const k = i.toFloat().div(LOOKS);
        const p = screenUV.add(way.mul(k));
        // Nothing is known past the edge of the picture.
        const inside = step(0, p.x).mul(step(p.x, 1)).mul(step(0, p.y)).mul(step(p.y, 1));
        sum.addAssign(texture(from, p.clamp(0, 1)).rgb.mul(inside).mul(k.mul(size * 0.8).oneMinus()));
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
    tint: tint as unknown as Node<'vec3'>,
    storm: storm as unknown as Node<'float'>,
    /** `?norays` in the address turns them off, to compare. */
    on: !new URLSearchParams(globalThis.location?.search ?? '').has('norays'),
    /**
     * Points it at the stronger of the two lights. `sun`: which way it stands and
     * how strong; `funnel`: where the storm glows and how strong.
     */
    aim(camera: Camera, sun: RayLight, sunny: number, colour: { x: number; y: number; z: number }, funnel: RayLight | null, stormy: number): void {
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
      const most = useStorm ? 0.6 * (stormy - 0.15) : 1.15 * sunny * Math.max(0, 1 - stormy / 0.15);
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
      px.value.set(1 / width, 1 / height);
    },
    dispose() {
      a.dispose();
      b.dispose();
      for (const [q] of passes) (q.material as MeshBasicNodeMaterial).dispose();
    },
  };
}
