/**
 * Things that never move or change: ground, plants, lakes, rock. Before it
 * draws a thing, three goes over all its numbers to see which are new, and for
 * a hundred still things that was half of our work in a frame. three has a
 * mark for them (`static`), but heeds it only for materials without nodes, and
 * all of ours have some. So for things marked with `still()` this answers in
 * its place: "nothing new", unless their shape, its places or a texture is.
 *
 * It rests on parts of three that are not public. Should they change, nothing
 * is replaced and three does all of its checks again.
 */
import type { Object3D, WebGPURenderer } from 'three/webgpu';

/** three's own answers (RenderObjectRefreshType). */
const NONE = 0;
const SHARED = 1;
const FULL = 2;
/** Even so each is gone over once in this many frames. */
const ANYWAY = 90;

interface Tex {
  isSampledTexture?: boolean;
  texture: { version: number } | null;
  textureNode?: { value: { version: number } | null };
}
interface RenderObject {
  object: Object3D;
  getAttributes(): readonly { version: number; data?: { version: number } }[];
  getBindings(): readonly { bindings: readonly Tex[] }[];
  getMonitor(): { renderId: number };
  /** Counts the buffers thrown away: one could have been shared with this. */
  _geometries: { attributes: { disposeVersion: number } };
}
interface Nodes {
  needsRefresh(o: RenderObject): number;
  getNodeFrameForRender(o: RenderObject): { renderId: number };
}
interface Known {
  shape: number;
  textures: Tex[];
  seen: ({ version: number } | null)[];
  versions: number[];
  left: number;
}

/** Marks a thing that stays where it is and whose material has nothing of its own for it. */
export function still<T extends Object3D>(o: T): T {
  o.static = true;
  return o;
}

const shapeOf = (o: RenderObject) => {
  let v = o._geometries.attributes.disposeVersion;
  for (const a of o.getAttributes()) v += a.data ? a.data.version : a.version;
  return v;
};

function learn(o: RenderObject, left: number): Known {
  const textures = o.getBindings().flatMap(g => g.bindings.filter(b => b.isSampledTexture && b.textureNode));
  const seen = textures.map(t => t.textureNode!.value);
  return { shape: shapeOf(o), textures, seen, versions: seen.map(t => t?.version ?? 0), left };
}

function changed(o: RenderObject, k: Known): boolean {
  if (--k.left <= 0 || shapeOf(o) !== k.shape) return true;
  for (let i = 0; i < k.textures.length; i++) {
    const now = k.textures[i]!.textureNode!.value;
    if (now !== k.seen[i] || (now && now.version !== k.versions[i])) return true;
  }
  return false;
}

/** Makes the renderer heed `still()`. Call once, after it has started. */
export function heedStill(renderer: WebGPURenderer): void {
  const nodes = (renderer as unknown as { _nodes?: Partial<Nodes> })._nodes;
  if (!nodes?.needsRefresh || !nodes.getNodeFrameForRender) return;
  const usual = nodes.needsRefresh.bind(nodes) as Nodes['needsRefresh'];
  const known = new WeakMap<RenderObject, Known>();
  let spread = 0;
  nodes.needsRefresh = o => {
    if (o.object.static !== true) return usual(o);
    const monitor = o.getMonitor();
    const { renderId } = nodes.getNodeFrameForRender!(o);
    const k = known.get(o);
    if (!k || changed(o, k)) {
      // Not all in the same frame the next time.
      known.set(o, learn(o, k ? ANYWAY : 1 + (spread++ % ANYWAY)));
      monitor.renderId = renderId;
      return FULL;
    }
    // What a material's things have in common (camera, light, fog) is sent with the first of them.
    if (monitor.renderId === renderId) return NONE;
    monitor.renderId = renderId;
    return SHARED;
  };
}
