/**
 * The sky. The "sky" job paints a panorama (equirectangular, 512 x 256 at
 * pressure 1) with the blue-to-cream gradient, the sun and drifting clouds
 * from fractal noise; a dome around the camera shows it. When the job is
 * starved the clouds simply stop drifting.
 */
import {
  BackSide,
  HalfFloatType,
  LinearFilter,
  Mesh,
  MeshBasicNodeMaterial,
  QuadMesh,
  RenderTarget,
  SphereGeometry,
  Vector4,
  type Node,
  type Texture,
} from 'three/webgpu';
import {
  Fn,
  atan,
  log,
  dot,
  equirectDirection,
  floor,
  fract,
  sin,
  equirectUV,
  max,
  mix,
  mx_fractal_noise_float,
  normalize,
  positionWorldDirection,
  pow,
  smoothstep,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
  renderGroup,
} from 'three/tsl';
import { PALETTE, linear } from './palette';
import { cut } from '../effects/tornado-smoke';
import type { DayCycle } from './daycycle';

const c3 = (hex: number) => vec3(...linear(hex));

export function createSky(cycle: DayCycle, haze: Node<'vec3'>, perlin: Texture) {
  const target = new RenderTarget(512, 256, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
  // renderGroup: refreshed on every render() call (see index.ts).
  const clock = uniform(0).setGroup(renderGroup);
  const sun = cycle.lightDir;

  // Panorama painter: one full-screen pass, uv = equirect coordinates.
  const paint = new MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
  {
    const u = uv();
    const dir = equirectDirection(vec2(u.x, u.y));
    const up = dir.y;
    // Top and horizon colours come from the day cycle.
    let col = mix(cycle.horizon, cycle.skyTop, pow(smoothstep(-0.03, 0.45, up), 0.6));
    // Warm haze towards the sun, and the sun itself; at night a pale moon in its place.
    const s = max(dot(normalize(dir), sun), 0);
    col = col.add(c3(PALETTE.sun).mul(pow(s, 6).mul(0.28).add(pow(s, 64).mul(0.5))).mul(cycle.sunDisc));
    col = col.add(vec3(2.2, 1.9, 1.5).mul(smoothstep(0.9993, 0.99965, s)).mul(cycle.sunDisc));
    col = col.add(vec3(1.3, 1.35, 1.5).mul(smoothstep(0.9996, 0.99975, s)).mul(cycle.night.mul(cycle.sunDisc.oneMinus())));
    // Stars: a hashed grid of tiny points, only at night and above the horizon.
    const g = vec2(u.x.mul(900), u.y.mul(450));
    const cell = floor(g);
    const rnd = fract(sin(dot(cell, vec2(12.9898, 78.233))).mul(43758.5453));
    const spot = smoothstep(0.3, 0.0, fract(g).sub(0.5).length());
    const star = smoothstep(0.985, 1.0, rnd).mul(spot).mul(smoothstep(0.08, 0.3, up));
    col = col.add(vec3(1, 1, 1).mul(star).mul(cycle.night.pow(2)).mul(1.6));
    // Clouds: fractal noise on a plane above, drifting with the clock.
    const h = max(up, 0.035);
    const p = vec2(dir.x, dir.z).div(h).mul(0.9).add(vec2(clock.mul(0.012), clock.mul(0.004)));
    const n = mx_fractal_noise_float(vec3(p.x, p.y, clock.mul(0.01)), 5, 2.0, 0.5);
    // Painted: a crisp edge, and inside it flat patches laid over each other.
    const body = n.mul(0.5).add(0.12);
    const cover = smoothstep(0.3, 0.345, body).mul(0.62).add(smoothstep(0.4, 0.44, body).mul(0.38)).mul(smoothstep(0.02, 0.14, up));
    // Bright where the cloud gets thinner towards the sun.
    const nearer = mx_fractal_noise_float(vec3(p.x.add(sun.x.mul(0.16)), p.y.add(sun.z.mul(0.16)), clock.mul(0.01)), 3, 2.0, 0.5);
    const rim = smoothstep(0.05, 0.12, n.sub(nearer)).mul(cycle.sunDisc);
    // Clouds take the light's colour, so they turn pink at dusk and blue at night.
    const tint = mix(vec3(1, 1, 1), cycle.light.div(1.2).clamp(0, 1.2), 0.55);
    const shade = mix(vec3(1.0, 0.98, 0.95), vec3(0.82, 0.84, 0.9), smoothstep(0.62, 0.68, n)).mul(tint).mul(rim.mul(0.28).add(1));
    col = mix(col, shade.add(c3(PALETTE.sun).mul(pow(s, 4).mul(0.25)).mul(cycle.sunDisc)), cover.mul(mix(0.85, 0.45, cycle.night)));
    // Alpha: how much cloud is in the way of the sun, for the rays (rays.ts).
    paint.outputNode = vec4(col, cover) as unknown as Node<'vec4'>;
  }
  const quad = new QuadMesh(paint);

  const domeMat = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false });
  domeMat.fog = false;
  // Down to the horizon the sky turns into the fog, so distant ground melts into it.
  const clear = smoothstep(0, 0.3, positionWorldDirection.y);
  // Over a tornado: heavy cloud in three dark, flat tones, winding round its top and moving
  // as you drive. Laid over the panorama here, where its edges stay sharp.
  const over = uniform(new Vector4()).setGroup(renderGroup);
  const storm = Fn(() => {
    const seen = texture(target.texture, equirectUV(positionWorldDirection)).rgb.toVar();
    const d = positionWorldDirection;
    const t = over.w;
    const q = over.xz.add(d.xz.mul(over.y).div(max(d.y, 0.03)));
    const l = log(q.length().add(20).div(40));
    const a = atan(q.y, q.x).div(Math.PI * 2);
    const at = (x: Node<'float'>, y: Node<'float'>) => texture(perlin, vec2(x, y)).r;
    const b = at(a.sub(l.mul(0.35)).add(t.mul(0.004)) as unknown as Node<'float'>, l.mul(0.3).add(0.3).add(t.mul(0.004)) as unknown as Node<'float'>).mul(0.65)
      .add(at(a.mul(3).sub(l).add(t.mul(0.012)) as unknown as Node<'float'>, l.mul(0.75).add(t.mul(0.01)) as unknown as Node<'float'>).mul(0.35)).toVar() as unknown as Node<'float'>;
    const heavy = mix(mix(c3(0x46357f), c3(0x32245f), cut(0.462, b)), c3(0x211745), cut(0.557, b));
    const gaps = mix(seen, c3(0x54419a), cycle.stormy.mul(0.85).mul(smoothstep(0.02, 0.16, d.y)));
    return mix(gaps, heavy, cut(0.367, b).mul(smoothstep(0.02, 0.12, d.y)).mul(cycle.stormy));
  })();
  // Alpha 0: open sky, more where there is cloud, 1: solid. The rays of light are cut out by it (rays.ts).
  const cloud = texture(target.texture, equirectUV(positionWorldDirection)).a;
  domeMat.outputNode = vec4(mix(haze, storm, clear.max(cycle.stormy.mul(smoothstep(0.03, 0.16, positionWorldDirection.y)))), cloud.mul(0.85).mul(clear).max(cycle.stormy.mul(0.9))) as unknown as Node<'vec4'>;
  const dome = new Mesh(new SphereGeometry(900, 32, 16), domeMat);
  dome.frustumCulled = false;
  dome.renderOrder = -1;
  dome.layers.set(1);

  return {
    quad,
    target,
    dome,
    clock,
    /** Where the tornado's top is, for the clouds winding round it. */
    over,
    dispose() {
      target.dispose();
      paint.dispose();
      domeMat.dispose();
      dome.geometry.dispose();
    },
  };
}
